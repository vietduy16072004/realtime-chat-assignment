import { DestroyRef, inject, Injectable, InjectionToken, signal } from '@angular/core';
import { HubConnection, HubConnectionBuilder } from '@microsoft/signalr';
import { Subject } from 'rxjs';

import { AccessTokenStore } from '../../../core/auth/access-token.store';
import { APP_CONFIG } from '../../../core/config/app-config';
import { normalizeConversationId } from '../models/conversation-id';

export type RealtimeConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting';

export type ChatRealtimeEventName =
  | 'message.created'
  | 'message.updated'
  | 'message.deleted'
  | 'message.receipt-updated'
  | 'conversation.created'
  | 'conversation.updated'
  | 'conversation.removed'
  | 'presence.changed';

export type UserPresenceStatus = 'unknown' | 'online' | 'offline';

export interface UserPresenceState {
  readonly status: Exclude<UserPresenceStatus, 'unknown'>;
  readonly occurredAt: string;
}

export interface ChatRealtimeNotification {
  readonly sessionUserId: string;
  readonly eventName: ChatRealtimeEventName;
  readonly conversationId: string;
  readonly messageId: string | null;
  readonly senderUserId: string | null;
}

export type RealtimePayloadHandler = (payload: unknown) => void;

export interface ChatHubConnection {
  start(): Promise<void>;
  stop(): Promise<void>;
  on(eventName: string, handler: RealtimePayloadHandler): void;
  off(eventName: string, handler: RealtimePayloadHandler): void;
  onreconnecting(handler: () => void): void;
  onreconnected(handler: () => void): void;
  onclose(handler: () => void): void;
}

export type ChatHubConnectionFactory = (
  hubUrl: string,
  accessTokenFactory: () => string,
) => ChatHubConnection;

export const CHAT_HUB_CONNECTION_FACTORY = new InjectionToken<ChatHubConnectionFactory>(
  'CHAT_HUB_CONNECTION_FACTORY',
  {
    providedIn: 'root',
    factory: () => (hubUrl, accessTokenFactory) =>
      new SignalRChatHubConnection(hubUrl, accessTokenFactory),
  },
);

const realtimeEventNames: readonly ChatRealtimeEventName[] = [
  'message.created',
  'message.updated',
  'message.deleted',
  'message.receipt-updated',
  'conversation.created',
  'conversation.updated',
  'conversation.removed',
  'presence.changed',
];

@Injectable({ providedIn: 'root' })
export class ChatRealtimeService {
  private readonly config = inject(APP_CONFIG);
  private readonly accessTokens = inject(AccessTokenStore);
  private readonly connectionFactory = inject(CHAT_HUB_CONNECTION_FACTORY);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notificationsSubject = new Subject<ChatRealtimeNotification>();
  private readonly reconnectedSubject = new Subject<string>();
  private readonly state = signal<RealtimeConnectionState>('disconnected');
  private readonly presenceState = signal<Readonly<Record<string, UserPresenceState>>>({});

  private sessionUserId: string | null = null;
  private connection: ChatHubConnection | null = null;
  private registeredHandlers = new Map<ChatRealtimeEventName, RealtimePayloadHandler>();
  private generation = 0;
  private transition: Promise<void> = Promise.resolve();

  readonly connectionState = this.state.asReadonly();
  readonly presenceByUserId = this.presenceState.asReadonly();
  readonly notifications = this.notificationsSubject.asObservable();
  readonly reconnected = this.reconnectedSubject.asObservable();

  constructor() {
    this.destroyRef.onDestroy(() => {
      void this.setSession(null);
      this.notificationsSubject.complete();
      this.reconnectedSubject.complete();
    });
  }

  setSession(userId: string | null): Promise<void> {
    const normalizedUserId = userId === null ? null : normalizeConversationId(userId);
    if (userId !== null && normalizedUserId === null) {
      return Promise.reject(new RangeError('A valid authenticated user id is required.'));
    }

    if (normalizedUserId === this.sessionUserId && (normalizedUserId === null || this.connection)) {
      return this.transition;
    }

    this.clearPresence();
    this.sessionUserId = normalizedUserId;
    const generation = ++this.generation;
    this.transition = this.replaceConnection(generation, normalizedUserId);
    return this.transition;
  }

  retryConnection(): Promise<void> {
    if (this.sessionUserId === null || this.state() !== 'disconnected') {
      return this.transition;
    }

    const generation = ++this.generation;
    this.transition = this.replaceConnection(generation, this.sessionUserId);
    return this.transition;
  }

  private async replaceConnection(generation: number, userId: string | null): Promise<void> {
    const previousConnection = this.connection;
    this.detachHandlers(previousConnection);
    this.connection = null;
    this.state.set('disconnected');

    if (previousConnection) {
      try {
        await previousConnection.stop();
      } catch {
        // Local teardown remains complete even if the transport has already closed.
      }
    }

    if (generation !== this.generation || userId === null || userId !== this.sessionUserId) {
      return;
    }

    const connection = this.connectionFactory(
      this.config.signalRHubUrl,
      () => this.accessTokens.readAccessToken() ?? '',
    );
    this.connection = connection;
    this.attachHandlers(connection, userId, generation);
    this.state.set('connecting');

    try {
      await connection.start();
      if (this.isCurrent(connection, userId, generation)) {
        this.state.set('connected');
      } else {
        await connection.stop();
      }
    } catch {
      if (this.isCurrent(connection, userId, generation)) {
        this.detachHandlers(connection);
        this.connection = null;
        this.state.set('disconnected');
      }
    }
  }

  private attachHandlers(
    connection: ChatHubConnection,
    userId: string,
    generation: number,
  ): void {
    this.registeredHandlers = new Map();
    for (const eventName of realtimeEventNames) {
      const handler: RealtimePayloadHandler = (payload) => {
        if (!this.isCurrent(connection, userId, generation)) {
          return;
        }

        if (eventName === 'presence.changed') {
          const presence = readPresence(payload);
          if (presence) {
            this.applyPresence(presence);
          }
          return;
        }

        const notification = readNotification(userId, eventName, payload);
        if (notification) {
          this.notificationsSubject.next(notification);
        }
      };
      this.registeredHandlers.set(eventName, handler);
      connection.on(eventName, handler);
    }

    connection.onreconnecting(() => {
      if (this.isCurrent(connection, userId, generation)) {
        this.clearPresence();
        this.state.set('reconnecting');
      }
    });
    connection.onreconnected(() => {
      if (this.isCurrent(connection, userId, generation)) {
        this.state.set('connected');
        this.reconnectedSubject.next(userId);
      }
    });
    connection.onclose(() => {
      if (this.isCurrent(connection, userId, generation)) {
        this.clearPresence();
        this.state.set('disconnected');
      }
    });
  }

  private detachHandlers(connection: ChatHubConnection | null): void {
    if (connection) {
      for (const [eventName, handler] of this.registeredHandlers) {
        connection.off(eventName, handler);
      }
    }
    this.registeredHandlers.clear();
  }

  private isCurrent(
    connection: ChatHubConnection,
    userId: string,
    generation: number,
  ): boolean {
    return (
      connection === this.connection &&
      userId === this.sessionUserId &&
      generation === this.generation
    );
  }

  private applyPresence(change: { readonly userId: string; readonly isOnline: boolean; readonly occurredAt: string }): void {
    const current = this.presenceState()[change.userId];
    if (current && Date.parse(change.occurredAt) <= Date.parse(current.occurredAt)) {
      return;
    }
    this.presenceState.update((states) => ({
      ...states,
      [change.userId]: {
        status: change.isOnline ? 'online' : 'offline',
        occurredAt: change.occurredAt,
      },
    }));
  }

  private clearPresence(): void {
    this.presenceState.set({});
  }
}

class SignalRChatHubConnection implements ChatHubConnection {
  private readonly connection: HubConnection;

  constructor(hubUrl: string, accessTokenFactory: () => string) {
    this.connection = new HubConnectionBuilder()
      .withUrl(hubUrl, { accessTokenFactory })
      .withAutomaticReconnect([0, 2_000, 5_000, 10_000])
      .build();
  }

  start(): Promise<void> {
    return this.connection.start();
  }

  stop(): Promise<void> {
    return this.connection.stop();
  }

  on(eventName: string, handler: RealtimePayloadHandler): void {
    this.connection.on(eventName, handler);
  }

  off(eventName: string, handler: RealtimePayloadHandler): void {
    this.connection.off(eventName, handler);
  }

  onreconnecting(handler: () => void): void {
    this.connection.onreconnecting(handler);
  }

  onreconnected(handler: () => void): void {
    this.connection.onreconnected(handler);
  }

  onclose(handler: () => void): void {
    this.connection.onclose(handler);
  }
}

function readNotification(
  sessionUserId: string,
  eventName: Exclude<ChatRealtimeEventName, 'presence.changed'>,
  payload: unknown,
): ChatRealtimeNotification | null {
  if (!isRecord(payload)) {
    return null;
  }

  const conversationId = readId(payload['conversationId']);
  if (!conversationId) {
    return null;
  }

  let messageId: string | null = null;
  let senderUserId: string | null = null;
  if (eventName === 'message.created' || eventName === 'message.updated') {
    const message = payload['message'];
    if (!isRecord(message)) {
      return null;
    }
    messageId = readId(message['id']);
    if (!messageId) {
      return null;
    }
    const sender = message['sender'];
    senderUserId = isRecord(sender) ? readId(sender['userId']) : null;
  } else if (eventName === 'message.deleted' || eventName === 'message.receipt-updated') {
    messageId = readId(payload['messageId']);
    if (!messageId) {
      return null;
    }
  }

  return { sessionUserId, eventName, conversationId, messageId, senderUserId };
}

function readPresence(
  payload: unknown,
): { readonly userId: string; readonly isOnline: boolean; readonly occurredAt: string } | null {
  if (!isRecord(payload)) {
    return null;
  }
  const userId = readId(payload['userId']);
  const isOnline = payload['isOnline'];
  const occurredAt = payload['occurredAt'];
  if (
    !userId ||
    typeof isOnline !== 'boolean' ||
    typeof occurredAt !== 'string' ||
    !Number.isFinite(Date.parse(occurredAt))
  ) {
    return null;
  }
  return { userId, isOnline, occurredAt };
}

function readId(value: unknown): string | null {
  return typeof value === 'string' ? normalizeConversationId(value) : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
