import { TestBed } from '@angular/core/testing';

import { AccessTokenStore } from '../../../core/auth/access-token.store';
import { provideAppConfig } from '../../../core/config/app-config';
import {
  CHAT_HUB_CONNECTION_FACTORY,
  ChatHubConnection,
  ChatHubConnectionFactory,
  ChatRealtimeNotification,
  ChatRealtimeService,
  RealtimePayloadHandler,
} from './chat-realtime.service';

const userA = '00000000-0000-0000-0000-000000000301';
const userB = '00000000-0000-0000-0000-000000000302';
const conversationId = '00000000-0000-0000-0000-000000000303';
const messageId = '00000000-0000-0000-0000-000000000304';

class FakeHubConnection implements ChatHubConnection {
  readonly handlers = new Map<string, RealtimePayloadHandler>();
  startCount = 0;
  stopCount = 0;
  reconnectingHandler: (() => void) | null = null;
  reconnectedHandler: (() => void) | null = null;
  closeHandler: (() => void) | null = null;

  async start(): Promise<void> {
    this.startCount += 1;
  }

  async stop(): Promise<void> {
    this.stopCount += 1;
  }

  on(eventName: string, handler: RealtimePayloadHandler): void {
    this.handlers.set(eventName, handler);
  }

  off(eventName: string, handler: RealtimePayloadHandler): void {
    if (this.handlers.get(eventName) === handler) {
      this.handlers.delete(eventName);
    }
  }

  onreconnecting(handler: () => void): void {
    this.reconnectingHandler = handler;
  }

  onreconnected(handler: () => void): void {
    this.reconnectedHandler = handler;
  }

  onclose(handler: () => void): void {
    this.closeHandler = handler;
  }

  emit(eventName: string, payload: unknown): void {
    this.handlers.get(eventName)?.(payload);
  }
}

describe('ChatRealtimeService', () => {
  const connections: FakeHubConnection[] = [];
  const factoryCalls: Array<{
    readonly url: string;
    readonly accessTokenFactory: () => string;
  }> = [];
  const factory: ChatHubConnectionFactory = (url, accessTokenFactory) => {
    factoryCalls.push({ url, accessTokenFactory });
    const connection = new FakeHubConnection();
    connections.push(connection);
    return connection;
  };

  let service: ChatRealtimeService;
  let accessTokens: AccessTokenStore;

  beforeEach(() => {
    connections.length = 0;
    factoryCalls.length = 0;
    TestBed.configureTestingModule({
      providers: [
        provideAppConfig({
          production: false,
          apiBaseUrl: 'http://localhost:5157/api',
          signalRHubUrl: 'http://localhost:5157/hubs/chat',
        }),
        { provide: CHAT_HUB_CONNECTION_FACTORY, useValue: factory },
      ],
    });
    service = TestBed.inject(ChatRealtimeService);
    accessTokens = TestBed.inject(AccessTokenStore);
  });

  it('starts one connection per session with the exact hub URL and live token factory', async () => {
    accessTokens.setAccessToken('token-a');
    await service.setSession(userA.toUpperCase());
    await service.setSession(userA);

    expect(connections).toHaveLength(1);
    expect(connections[0].startCount).toBe(1);
    expect(factoryCalls[0].url).toBe('http://localhost:5157/hubs/chat');
    expect(factoryCalls[0].accessTokenFactory()).toBe('token-a');
    accessTokens.setAccessToken('token-refreshed');
    expect(factoryCalls[0].accessTokenFactory()).toBe('token-refreshed');
    expect(service.connectionState()).toBe('connected');
  });

  it('stops and removes event handlers on logout and before a user switch', async () => {
    await service.setSession(userA);
    const first = connections[0];
    expect(first.handlers.size).toBe(8);

    await service.setSession(userB);
    expect(first.stopCount).toBe(1);
    expect(first.handlers.size).toBe(0);
    expect(connections).toHaveLength(2);

    await service.setSession(null);
    expect(connections[1].stopCount).toBe(1);
    expect(connections[1].handlers.size).toBe(0);
    expect(service.connectionState()).toBe('disconnected');
  });

  it('emits only canonical typed notifications for the current session', async () => {
    const notifications: ChatRealtimeNotification[] = [];
    service.notifications.subscribe((value) => notifications.push(value));
    await service.setSession(userA);
    const connection = connections[0];

    connection.emit('message.created', {
      conversationId: conversationId.toUpperCase(),
      message: { id: messageId.toUpperCase(), sender: { userId: userB.toUpperCase() } },
    });
    connection.emit('message.created', { conversationId, message: { id: 'invalid' } });
    connection.emit('conversation.updated', { conversationId });

    expect(notifications).toEqual([
      { sessionUserId: userA, eventName: 'message.created', conversationId, messageId, senderUserId: userB },
      { sessionUserId: userA, eventName: 'conversation.updated', conversationId, messageId: null, senderUserId: null },
    ]);
  });

  it('accepts an image message-created payload as the same REST-resync notification', async () => {
    const notifications: ChatRealtimeNotification[] = [];
    service.notifications.subscribe((value) => notifications.push(value));
    await service.setSession(userA);

    connections[0].emit('message.created', {
      conversationId,
      message: {
        id: messageId,
        type: 'Image',
        sender: { userId: userB },
        media: { id: '00000000-0000-0000-0000-000000000305' },
      },
    });

    expect(notifications).toEqual([
      { sessionUserId: userA, eventName: 'message.created', conversationId, messageId, senderUserId: userB },
    ]);
  });

  it('exposes reconnect lifecycle and emits one resync signal after reconnect', async () => {
    const reconnected: string[] = [];
    service.reconnected.subscribe((value) => reconnected.push(value));
    await service.setSession(userA);
    const connection = connections[0];

    connection.reconnectingHandler?.();
    expect(service.connectionState()).toBe('reconnecting');
    connection.reconnectedHandler?.();
    expect(service.connectionState()).toBe('connected');
    expect(reconnected).toEqual([userA]);
    connection.closeHandler?.();
    expect(service.connectionState()).toBe('disconnected');
  });

  it('tracks only valid newest presence transitions and clears them on reconnect', async () => {
    await service.setSession(userA);
    const connection = connections[0];
    connection.emit('presence.changed', {
      userId: userB.toUpperCase(), isOnline: true, occurredAt: '2026-07-18T10:00:00Z',
    });
    connection.emit('presence.changed', {
      userId: userB, isOnline: false, occurredAt: '2026-07-18T09:59:59Z',
    });
    connection.emit('presence.changed', { userId: 'invalid', isOnline: false, occurredAt: 'invalid' });

    expect(service.presenceByUserId()[userB]).toEqual({
      status: 'online', occurredAt: '2026-07-18T10:00:00Z',
    });
    connection.reconnectingHandler?.();
    expect(service.presenceByUserId()).toEqual({});
  });

  it('ignores events from an old session after switching users', async () => {
    const notifications: ChatRealtimeNotification[] = [];
    service.notifications.subscribe((value) => notifications.push(value));
    await service.setSession(userA);
    const oldHandler = connections[0].handlers.get('message.created');
    await service.setSession(userB);

    oldHandler?.({ conversationId, message: { id: messageId } });
    connections[1].emit('message.created', { conversationId, message: { id: messageId } });

    expect(notifications).toEqual([
      { sessionUserId: userB, eventName: 'message.created', conversationId, messageId, senderUserId: null },
    ]);
  });

  it('rejects an invalid session identity without creating a connection', async () => {
    await expect(service.setSession('not-a-guid')).rejects.toBeInstanceOf(RangeError);
    expect(connections).toHaveLength(0);
  });
});
