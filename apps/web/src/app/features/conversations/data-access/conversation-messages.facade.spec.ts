import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, of, Subject, throwError } from 'rxjs';

import { ApiError } from '../../../core/http/api-error';
import { AuthFacade } from '../../auth/data-access/auth.facade';
import { UserResponse } from '../../auth/models/auth.models';
import { ConversationSummary } from '../models/conversation.models';
import {
  ConversationMessage,
  MediaAssetResponse,
  MessagePage,
} from '../models/message.models';
import { BROWSER_OBJECT_URLS } from '../presentation/browser-object-urls';
import {
  ChatRealtimeNotification,
  ChatRealtimeService,
  RealtimeConnectionState,
} from '../realtime/chat-realtime.service';
import {
  CLIENT_MESSAGE_ID_FACTORY,
  ConversationMessagesFacade,
  mergeMessages,
  MessageOperationCancelledError,
} from './conversation-messages.facade';
import { ConversationsFacade } from './conversations.facade';
import { MessagesApi } from './messages-api.service';

const userAId = '00000000-0000-0000-0000-000000000401';
const userBId = '00000000-0000-0000-0000-000000000402';
const directConversationId = '00000000-0000-0000-0000-000000000403';
const groupConversationId = '00000000-0000-0000-0000-000000000404';
const clientMessageId = '00000000-0000-0000-0000-000000000405';
const mediaAssetId = '00000000-0000-0000-0000-000000000406';

function user(id: string): UserResponse {
  return {
    id,
    email: `${id}@example.test`,
    username: `user-${id.slice(-3)}`,
    status: 'Active',
    createdAt: '2026-07-18T00:00:00Z',
  };
}

function message(
  id: string,
  conversationId = directConversationId,
  createdAt = '2026-07-18T10:00:00Z',
  text = 'Hello',
): ConversationMessage {
  return {
    id,
    conversationId,
    clientMessageId,
    type: 'Text',
    sender: { userId: userAId, username: 'user-a', email: 'a@example.test' },
    text,
    replyTo: null,
    createdAt,
    editedAt: null,
    deletedAt: null,
    isDeleted: false,
    receiptSummary: { recipientCount: 1, deliveredCount: 0, readCount: 0 },
    media: null,
  };
}

function imageMessage(id: string): ConversationMessage {
  return {
    ...message(id),
    type: 'Image',
    text: 'caption',
    media: {
      id: mediaAssetId,
      originalFileName: 'photo.png',
      contentType: 'image/png',
      sizeBytes: 9,
      width: 1,
      height: 1,
      contentUrl: `/api/media/images/${mediaAssetId}/content`,
    },
  };
}

function pngFile(name = 'photo.png'): File {
  return new File(
    [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])],
    name,
    { type: 'image/png' },
  );
}

function conversationSummary(id: string, unreadCount: number): ConversationSummary {
  return {
    id,
    type: 'Group',
    title: 'Runtime group',
    createdAt: '2026-07-18T00:00:00Z',
    lastMessageAt: '2026-07-18T10:00:00Z',
    currentUserRole: 'Member',
    activeMembers: [],
    lastMessage: null,
    unreadCount,
  };
}

const emptyPage: MessagePage = { items: [], nextCursor: null, hasMore: false };
const mediaAsset: MediaAssetResponse = {
  id: mediaAssetId,
  originalFileName: 'photo.png',
  contentType: 'image/png',
  sizeBytes: 9,
  width: 1,
  height: 1,
  createdAt: '2026-07-18T10:00:00Z',
  contentUrl: `/api/media/images/${mediaAssetId}/content`,
  isAttached: false,
};

describe('ConversationMessagesFacade', () => {
  const currentUser = signal<UserResponse | null>(user(userAId));
  const notifications = new Subject<ChatRealtimeNotification>();
  const reconnected = new Subject<string>();
  const connectionState = signal<RealtimeConnectionState>('connected');
  const selectedConversation = signal<ConversationSummary | null>(null);
  const messagesApi = {
    loadMessages: vi.fn<(id: string, cursor?: string | null) => Observable<MessagePage>>(() =>
      of(emptyPage),
    ),
    sendTextMessage: vi.fn<
      (conversationId: string, generatedId: string, text: string, replyId?: string | null) => Observable<ConversationMessage>
    >(),
    uploadImage: vi.fn<(file: File) => Observable<MediaAssetResponse>>(),
    sendImageMessage: vi.fn<
      (
        conversationId: string,
        generatedId: string,
        assetId: string,
        caption: string,
        replyId?: string | null,
      ) => Observable<ConversationMessage>
    >(),
    editTextMessage: vi.fn<(conversationId: string, messageId: string, text: string) => Observable<ConversationMessage>>(),
    deleteMessage: vi.fn<(conversationId: string, messageId: string) => Observable<void>>(),
    deleteUnattachedImage: vi.fn<(assetId: string) => Observable<void>>(() => of(undefined)),
    markMessageDelivered: vi.fn<(conversationId: string, messageId: string) => Observable<void>>(
      () => of(undefined),
    ),
    markMessageRead: vi.fn<(conversationId: string, messageId: string) => Observable<void>>(
      () => of(undefined),
    ),
  };
  const conversations = {
    selectedConversation: selectedConversation.asReadonly(),
    reloadConversations: vi.fn(),
    setSelectedConversationId: vi.fn(),
  };
  const realtime = {
    connectionState: connectionState.asReadonly(),
    notifications: notifications.asObservable(),
    reconnected: reconnected.asObservable(),
    setSession: vi.fn(async () => undefined),
    retryConnection: vi.fn(async () => undefined),
    presenceByUserId: signal({}).asReadonly(),
  };
  const objectUrls = {
    create: vi.fn<(value: Blob) => string>(() => 'blob:preview'),
    revoke: vi.fn<(url: string) => void>(),
  };

  let facade: ConversationMessagesFacade;

  beforeEach(() => {
    currentUser.set(user(userAId));
    connectionState.set('connected');
    messagesApi.loadMessages.mockReset();
    messagesApi.loadMessages.mockReturnValue(of(emptyPage));
    messagesApi.sendTextMessage.mockReset();
    messagesApi.uploadImage.mockReset();
    messagesApi.sendImageMessage.mockReset();
    messagesApi.editTextMessage.mockReset();
    messagesApi.deleteMessage.mockReset();
    messagesApi.deleteUnattachedImage.mockReset();
    messagesApi.deleteUnattachedImage.mockReturnValue(of(undefined));
    messagesApi.markMessageDelivered.mockReset();
    messagesApi.markMessageDelivered.mockReturnValue(of(undefined));
    messagesApi.markMessageRead.mockReset();
    messagesApi.markMessageRead.mockReturnValue(of(undefined));
    selectedConversation.set(null);
    conversations.reloadConversations.mockReset();
    conversations.setSelectedConversationId.mockReset();
    realtime.setSession.mockClear();
    realtime.retryConnection.mockClear();
    objectUrls.create.mockReset();
    objectUrls.create.mockReturnValue('blob:preview');
    objectUrls.revoke.mockReset();
    TestBed.configureTestingModule({
      providers: [
        ConversationMessagesFacade,
        { provide: AuthFacade, useValue: { currentUser: currentUser.asReadonly() } },
        { provide: MessagesApi, useValue: messagesApi },
        { provide: ConversationsFacade, useValue: conversations },
        { provide: ChatRealtimeService, useValue: realtime },
        { provide: CLIENT_MESSAGE_ID_FACTORY, useValue: () => clientMessageId },
        { provide: BROWSER_OBJECT_URLS, useValue: objectUrls },
      ],
    });
    facade = TestBed.inject(ConversationMessagesFacade);
    TestBed.flushEffects();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([directConversationId, groupConversationId])(
    'uses the same initial REST loader for selected conversation %s',
    (conversationId) => {
      const loaded = message(
        '00000000-0000-0000-0000-000000000410',
        conversationId,
      );
      messagesApi.loadMessages.mockReturnValueOnce(
        of({ items: [loaded], nextCursor: 'next', hasMore: true }),
      );

      facade.setActiveConversationId(conversationId.toUpperCase());

      expect(messagesApi.loadMessages).toHaveBeenCalledWith(conversationId);
      expect(facade.messages()).toEqual([loaded]);
      expect(facade.hasMore()).toBe(true);
      expect(facade.nextCursor()).toBe('next');
    },
  );

  it('loads older pages once and merges by canonical message id in chronological order', () => {
    const newest = message(
      '00000000-0000-0000-0000-000000000413',
      directConversationId,
      '2026-07-18T12:00:00Z',
    );
    const oldest = message(
      '00000000-0000-0000-0000-000000000411',
      directConversationId,
      '2026-07-18T10:00:00Z',
    );
    const middle = message(
      '00000000-0000-0000-0000-000000000412',
      directConversationId,
      '2026-07-18T11:00:00Z',
    );
    messagesApi.loadMessages
      .mockReturnValueOnce(of({ items: [newest], nextCursor: 'page-2', hasMore: true }))
      .mockReturnValueOnce(
        of({ items: [oldest, middle, { ...newest, text: 'updated' }], nextCursor: null, hasMore: false }),
      );
    facade.setActiveConversationId(directConversationId);

    facade.loadOlderMessages();
    facade.loadOlderMessages();

    expect(messagesApi.loadMessages).toHaveBeenCalledTimes(2);
    expect(messagesApi.loadMessages).toHaveBeenLastCalledWith(directConversationId, 'page-2');
    expect(facade.messages().map((item) => item.id)).toEqual([oldest.id, middle.id, newest.id]);
    expect(facade.messages()[2].text).toBe('updated');
    expect(facade.hasMore()).toBe(false);
  });

  it('invalidates an old route load without letting its finalizer clear the new loading state', () => {
    const first = new Subject<MessagePage>();
    const second = new Subject<MessagePage>();
    messagesApi.loadMessages.mockReturnValueOnce(first).mockReturnValueOnce(second);

    facade.setActiveConversationId(directConversationId);
    expect(facade.loading()).toBe(true);
    facade.setActiveConversationId(groupConversationId);

    expect(facade.activeConversationId()).toBe(groupConversationId);
    expect(facade.loading()).toBe(true);
    first.next({ items: [message('00000000-0000-0000-0000-000000000414')], nextCursor: null, hasMore: false });
    expect(facade.messages()).toEqual([]);
    second.next(emptyPage);
    second.complete();
    expect(facade.loading()).toBe(false);
  });

  it('shares a duplicate send, merges the server message once, and reloads the sidebar', async () => {
    const send = new Subject<ConversationMessage>();
    messagesApi.sendTextMessage.mockReturnValue(send);
    facade.setActiveConversationId(directConversationId);

    const first = facade.sendText('  Hello  ');
    const duplicate = facade.sendText('Hello');

    expect(first).toBe(duplicate);
    expect(messagesApi.sendTextMessage).toHaveBeenCalledTimes(1);
    expect(messagesApi.sendTextMessage).toHaveBeenCalledWith(
      directConversationId,
      clientMessageId,
      'Hello',
      null,
    );
    const created = message('00000000-0000-0000-0000-000000000415');
    send.next(created);
    send.complete();

    await expect(first).resolves.toEqual(created);
    expect(facade.messages()).toEqual([created]);
    expect(facade.sending()).toBe(false);
    expect(conversations.reloadConversations).toHaveBeenCalledTimes(1);
  });

  it('keeps a safe send error and permits a later retry', async () => {
    const error = new ApiError('Send denied.', 403, 'authorization', 'Access denied');
    messagesApi.sendTextMessage
      .mockReturnValueOnce(throwError(() => error))
      .mockReturnValueOnce(of(message('00000000-0000-0000-0000-000000000416')));
    facade.setActiveConversationId(directConversationId);

    await expect(facade.sendText('Hello')).rejects.toBe(error);
    expect(facade.sendError()).toEqual({ message: 'Send denied.', category: 'authorization', status: 403 });
    await expect(facade.sendText('Hello')).resolves.toMatchObject({ text: 'Hello' });
    expect(messagesApi.sendTextMessage).toHaveBeenCalledTimes(2);
  });

  it('sends replies through public state and keeps the target identity canonical', async () => {
    const target = message('00000000-0000-0000-0000-000000000417');
    messagesApi.sendTextMessage.mockReturnValue(of(message('00000000-0000-0000-0000-000000000418')));
    facade.setActiveConversationId(directConversationId);
    facade.startReply(target);
    await facade.sendText('Reply');
    expect(messagesApi.sendTextMessage).toHaveBeenCalledWith(
      directConversationId, clientMessageId, 'Reply', target.id,
    );
    expect(facade.replyTarget()).toBeNull();
  });

  it('reuses the same client message id only for an ambiguous text retry', async () => {
    const network = new ApiError('Offline.', 0, 'network', 'Network error');
    messagesApi.sendTextMessage
      .mockReturnValueOnce(throwError(() => network))
      .mockReturnValueOnce(of(message('00000000-0000-0000-0000-000000000419')));
    facade.setActiveConversationId(directConversationId);
    await expect(facade.sendText('Retry me')).rejects.toBe(network);
    expect(facade.textRetryAvailable()).toBe(true);
    await facade.retryText();
    expect(messagesApi.sendTextMessage.mock.calls.map((call) => call[1])).toEqual([
      clientMessageId, clientMessageId,
    ]);
    expect(facade.textRetryAvailable()).toBe(false);
  });

  it('edits an owned text message and merges the authoritative response', async () => {
    const original = message('00000000-0000-0000-0000-000000000420');
    const edited = { ...original, text: 'Updated', editedAt: '2026-07-18T10:01:00Z' };
    messagesApi.loadMessages.mockReturnValue(of({ ...emptyPage, items: [original] }));
    messagesApi.editTextMessage.mockReturnValue(of(edited));
    facade.setActiveConversationId(directConversationId);
    facade.beginEdit(original);
    facade.setEditDraft(' Updated ');
    await expect(facade.saveEdit()).resolves.toEqual(edited);
    expect(messagesApi.editTextMessage).toHaveBeenCalledWith(directConversationId, original.id, 'Updated');
    expect(facade.messages()[0]).toEqual(edited);
    expect(facade.editingMessage()).toBeNull();
  });

  it('deletes an owned message and REST-resynchronizes afterward', async () => {
    const original = message('00000000-0000-0000-0000-000000000421');
    messagesApi.loadMessages.mockReturnValue(of({ ...emptyPage, items: [original] }));
    messagesApi.deleteMessage.mockReturnValue(of(undefined));
    facade.setActiveConversationId(directConversationId);
    facade.requestDelete(original);
    await facade.confirmDelete();
    expect(messagesApi.deleteMessage).toHaveBeenCalledWith(directConversationId, original.id);
    expect(messagesApi.loadMessages).toHaveBeenCalledTimes(2);
    expect(facade.deleteTarget()).toBeNull();
  });

  it('blocks whitespace, conflicting duplicate submissions, and sending without a selection', async () => {
    await expect(facade.sendText(' ')).rejects.toBeInstanceOf(RangeError);
    facade.setActiveConversationId(directConversationId);
    const pending = new Subject<ConversationMessage>();
    messagesApi.sendTextMessage.mockReturnValue(pending);
    const first = facade.sendText('first');
    await expect(facade.sendText('second')).rejects.toBeInstanceOf(RangeError);
    expect(messagesApi.sendTextMessage).toHaveBeenCalledTimes(1);
    facade.setActiveConversationId(null);
    await expect(first).rejects.toBeInstanceOf(MessageOperationCancelledError);
    expect(facade.messages()).toEqual([]);
  });

  it('validates image bytes, replaces previews, and revokes local URLs on removal', async () => {
    facade.setActiveConversationId(directConversationId);
    objectUrls.create.mockReturnValueOnce('blob:first').mockReturnValueOnce('blob:second');

    await facade.selectImage(pngFile('first.png'));
    expect(facade.selectedImage()?.previewUrl).toBe('blob:first');
    await facade.selectImage(pngFile('second.png'));

    expect(facade.selectedImage()?.file.name).toBe('second.png');
    expect(objectUrls.revoke).toHaveBeenCalledExactlyOnceWith('blob:first');
    facade.removeSelectedImage();
    expect(facade.selectedImage()).toBeNull();
    expect(objectUrls.revoke).toHaveBeenLastCalledWith('blob:second');
  });

  it('rejects invalid image content without preview or HTTP', async () => {
    facade.setActiveConversationId(directConversationId);
    const invalid = new File(['not an image'], 'fake.png', { type: 'image/png' });

    await facade.selectImage(invalid);

    expect(facade.selectedImage()).toBeNull();
    expect(facade.imageError()).toMatchObject({ category: 'validation' });
    expect(objectUrls.create).not.toHaveBeenCalled();
    expect(messagesApi.uploadImage).not.toHaveBeenCalled();
  });

  it('cleans an uploaded unattached asset when the user removes a failed image draft', async () => {
    const failure = new ApiError('Unavailable.', 503, 'unavailable', 'Unavailable');
    messagesApi.uploadImage.mockReturnValue(of(mediaAsset));
    messagesApi.sendImageMessage.mockReturnValue(throwError(() => failure));
    facade.setActiveConversationId(directConversationId);
    await facade.selectImage(pngFile());
    await expect(facade.sendImage('caption')).rejects.toBe(failure);
    facade.removeSelectedImage();
    await Promise.resolve();
    expect(messagesApi.deleteUnattachedImage).toHaveBeenCalledExactlyOnceWith(mediaAssetId);
    expect(facade.selectedImage()).toBeNull();
  });

  it('shares one image operation, uploads once, merges the server message, and clears preview', async () => {
    const upload = new Subject<MediaAssetResponse>();
    const send = new Subject<ConversationMessage>();
    messagesApi.uploadImage.mockReturnValue(upload);
    messagesApi.sendImageMessage.mockReturnValue(send);
    facade.setActiveConversationId(directConversationId);
    await facade.selectImage(pngFile());

    const first = facade.sendImage('  A caption  ');
    const duplicate = facade.sendImage('A caption');
    expect(first).toBe(duplicate);
    expect(messagesApi.uploadImage).toHaveBeenCalledTimes(1);
    expect(facade.imageUploading()).toBe(true);
    expect(facade.imageSending()).toBe(false);

    upload.next(mediaAsset);
    upload.complete();
    await Promise.resolve();
    expect(facade.imageUploading()).toBe(false);
    expect(facade.imageSending()).toBe(true);
    expect(messagesApi.sendImageMessage).toHaveBeenCalledWith(
      directConversationId,
      clientMessageId,
      mediaAssetId,
      'A caption',
      null,
    );
    const created = imageMessage('00000000-0000-0000-0000-000000000425');
    send.next(created);
    send.complete();

    await expect(first).resolves.toEqual(created);
    expect(facade.messages()).toEqual([created]);
    expect(facade.selectedImage()).toBeNull();
    expect(facade.imageSending()).toBe(false);
    expect(objectUrls.revoke).toHaveBeenCalledWith('blob:preview');
    expect(conversations.reloadConversations).toHaveBeenCalledTimes(1);
  });

  it('reuses the uploaded asset and client id after send failure without a second upload', async () => {
    const error = new ApiError('Image send unavailable.', 503, 'unavailable', 'Unavailable');
    messagesApi.uploadImage.mockReturnValue(of(mediaAsset));
    messagesApi.sendImageMessage
      .mockReturnValueOnce(throwError(() => error))
      .mockReturnValueOnce(of(imageMessage('00000000-0000-0000-0000-000000000426')));
    facade.setActiveConversationId(directConversationId);
    await facade.selectImage(pngFile());

    await expect(facade.sendImage('caption')).rejects.toBe(error);
    expect(facade.selectedImage()?.uploadedAsset).toEqual(mediaAsset);
    expect(facade.imageError()).toMatchObject({ status: 503, category: 'unavailable' });
    await expect(facade.sendImage('caption')).resolves.toMatchObject({ type: 'Image' });

    expect(messagesApi.uploadImage).toHaveBeenCalledTimes(1);
    expect(messagesApi.sendImageMessage).toHaveBeenCalledTimes(2);
    expect(messagesApi.sendImageMessage.mock.calls[0][1]).toBe(clientMessageId);
    expect(messagesApi.sendImageMessage.mock.calls[1][1]).toBe(clientMessageId);
  });

  it('cancels a stale image upload and revokes its preview on route switch', async () => {
    const upload = new Subject<MediaAssetResponse>();
    messagesApi.uploadImage.mockReturnValue(upload);
    facade.setActiveConversationId(directConversationId);
    await facade.selectImage(pngFile());
    const pending = facade.sendImage('');

    facade.setActiveConversationId(groupConversationId);

    await expect(pending).rejects.toBeInstanceOf(MessageOperationCancelledError);
    expect(facade.selectedImage()).toBeNull();
    expect(facade.imageSending()).toBe(false);
    expect(objectUrls.revoke).toHaveBeenCalledWith('blob:preview');
    expect(messagesApi.sendImageMessage).not.toHaveBeenCalled();
  });

  it('prevents text and image sends from running concurrently', async () => {
    const upload = new Subject<MediaAssetResponse>();
    messagesApi.uploadImage.mockReturnValue(upload);
    facade.setActiveConversationId(directConversationId);
    await facade.selectImage(pngFile());
    const imageSend = facade.sendImage('caption');

    await expect(facade.sendText('text while image uploads')).rejects.toBeInstanceOf(RangeError);
    expect(messagesApi.sendTextMessage).not.toHaveBeenCalled();
    facade.setActiveConversationId(null);
    await expect(imageSend).rejects.toBeInstanceOf(MessageOperationCancelledError);

    facade.setActiveConversationId(directConversationId);
    await facade.selectImage(pngFile('second.png'));
    const textSend = new Subject<ConversationMessage>();
    messagesApi.sendTextMessage.mockReturnValue(textSend);
    const pendingText = facade.sendText('active text');
    await expect(facade.sendImage('caption')).rejects.toBeInstanceOf(RangeError);
    expect(messagesApi.uploadImage).toHaveBeenCalledTimes(1);
    facade.setActiveConversationId(null);
    await expect(pendingText).rejects.toBeInstanceOf(MessageOperationCancelledError);
  });

  it('revokes selected image state when the authenticated user changes', async () => {
    facade.setActiveConversationId(directConversationId);
    await facade.selectImage(pngFile());
    expect(facade.selectedImage()).not.toBeNull();

    currentUser.set(user(userBId));
    TestBed.flushEffects();

    expect(facade.selectedImage()).toBeNull();
    expect(facade.imageError()).toBeNull();
    expect(objectUrls.revoke).toHaveBeenCalledWith('blob:preview');
  });

  it('clears timeline and cancels operations on logout and user switch', () => {
    const pending = new Subject<MessagePage>();
    messagesApi.loadMessages.mockReturnValue(pending);
    facade.setActiveConversationId(directConversationId);
    expect(facade.loading()).toBe(true);

    currentUser.set(null);
    TestBed.flushEffects();
    expect(facade.messages()).toEqual([]);
    expect(facade.loading()).toBe(false);
    expect(realtime.setSession).toHaveBeenLastCalledWith(null);

    currentUser.set(user(userBId));
    TestBed.flushEffects();
    expect(realtime.setSession).toHaveBeenLastCalledWith(userBId);
    expect(messagesApi.loadMessages).toHaveBeenCalledWith(directConversationId);
  });

  it('coalesces selected-conversation events into one REST resync and one list reload', async () => {
    vi.useFakeTimers();
    facade.setActiveConversationId(directConversationId);
    messagesApi.loadMessages.mockClear();
    const notification: ChatRealtimeNotification = {
      sessionUserId: userAId,
      eventName: 'message.created',
      conversationId: directConversationId,
      messageId: '00000000-0000-0000-0000-000000000417',
      senderUserId: null,
    };

    notifications.next(notification);
    notifications.next(notification);
    notifications.next(notification);
    await vi.advanceTimersByTimeAsync(80);

    expect(messagesApi.loadMessages).toHaveBeenCalledTimes(1);
    expect(messagesApi.loadMessages).toHaveBeenCalledWith(directConversationId);
    expect(conversations.reloadConversations).toHaveBeenCalledTimes(1);
  });

  it('refreshes only the list for another conversation event', async () => {
    vi.useFakeTimers();
    facade.setActiveConversationId(directConversationId);
    messagesApi.loadMessages.mockClear();
    notifications.next({
      sessionUserId: userAId,
      eventName: 'message.created',
      conversationId: groupConversationId,
      messageId: '00000000-0000-0000-0000-000000000418',
      senderUserId: null,
    });
    await vi.advanceTimersByTimeAsync(80);
    expect(messagesApi.loadMessages).not.toHaveBeenCalled();
    expect(conversations.reloadConversations).toHaveBeenCalledTimes(1);
  });

  it('reloads conversation membership from REST when an online user receives conversation.updated', async () => {
    vi.useFakeTimers();
    facade.setActiveConversationId(directConversationId);
    messagesApi.loadMessages.mockClear();

    notifications.next({
      sessionUserId: userAId,
      eventName: 'conversation.updated',
      conversationId: groupConversationId,
      messageId: null,
      senderUserId: null,
    });
    await vi.advanceTimersByTimeAsync(80);

    expect(conversations.reloadConversations).toHaveBeenCalledOnce();
    expect(messagesApi.loadMessages).not.toHaveBeenCalled();
    expect(messagesApi.markMessageDelivered).not.toHaveBeenCalled();
    expect(messagesApi.markMessageRead).not.toHaveBeenCalled();
  });

  it('clears selected timeline, image state, and selection on conversation.removed', async () => {
    const loaded = message('00000000-0000-0000-0000-000000000430', groupConversationId);
    messagesApi.loadMessages.mockReturnValue(of({ ...emptyPage, items: [loaded] }));
    facade.setActiveConversationId(groupConversationId);
    await facade.selectImage(pngFile());
    vi.useFakeTimers();
    const removed = vi.fn();
    facade.conversationRemoved.subscribe(removed);

    notifications.next({
      sessionUserId: userAId,
      eventName: 'conversation.removed',
      conversationId: groupConversationId,
      messageId: null,
      senderUserId: null,
    });

    expect(facade.activeConversationId()).toBeNull();
    expect(facade.messages()).toEqual([]);
    expect(facade.selectedImage()).toBeNull();
    expect(objectUrls.revoke).toHaveBeenCalledWith('blob:preview');
    expect(conversations.setSelectedConversationId).toHaveBeenCalledWith(null);
    expect(removed).toHaveBeenCalledWith(groupConversationId);
    await vi.advanceTimersByTimeAsync(80);
    expect(conversations.reloadConversations).toHaveBeenCalledOnce();
  });

  it('coalesces duplicate conversation.removed list refresh and does not reload the old timeline', async () => {
    vi.useFakeTimers();
    facade.setActiveConversationId(groupConversationId);
    messagesApi.loadMessages.mockClear();
    const notification: ChatRealtimeNotification = {
      sessionUserId: userAId,
      eventName: 'conversation.removed',
      conversationId: groupConversationId,
      messageId: null,
      senderUserId: null,
    };

    notifications.next(notification);
    notifications.next(notification);
    await vi.advanceTimersByTimeAsync(80);

    expect(conversations.reloadConversations).toHaveBeenCalledOnce();
    expect(messagesApi.loadMessages).not.toHaveBeenCalled();
    expect(conversations.setSelectedConversationId).toHaveBeenCalledTimes(1);
  });

  it.each([403, 404])('clears stale selected access when REST history returns HTTP %s', async (status) => {
    const removed = vi.fn();
    facade.conversationRemoved.subscribe(removed);
    messagesApi.loadMessages.mockReturnValue(
      throwError(() => new ApiError('Conversation unavailable.', status, 'authorization', 'Denied')),
    );

    facade.setActiveConversationId(groupConversationId);

    expect(facade.activeConversationId()).toBeNull();
    expect(facade.loadError()).toBeNull();
    expect(conversations.setSelectedConversationId).toHaveBeenCalledWith(null);
    expect(removed).toHaveBeenCalledWith(groupConversationId);
  });

  it('marks one incoming selected-conversation event read without duplicate receipt requests', async () => {
    const incomingMessageId = '00000000-0000-0000-0000-000000000419';
    facade.setActiveConversationId(groupConversationId);
    const notification: ChatRealtimeNotification = {
      sessionUserId: userAId,
      eventName: 'message.created',
      conversationId: groupConversationId,
      messageId: incomingMessageId,
      senderUserId: userBId,
    };

    notifications.next(notification);
    notifications.next(notification);
    await Promise.resolve();

    expect(messagesApi.markMessageRead).toHaveBeenCalledTimes(1);
    expect(messagesApi.markMessageRead).toHaveBeenCalledWith(
      groupConversationId,
      incomingMessageId,
    );
    expect(messagesApi.markMessageDelivered).not.toHaveBeenCalled();
  });

  it('marks an incoming event for another conversation delivered but not read', async () => {
    const incomingMessageId = '00000000-0000-0000-0000-000000000422';
    facade.setActiveConversationId(directConversationId);

    notifications.next({
      sessionUserId: userAId,
      eventName: 'message.created',
      conversationId: groupConversationId,
      messageId: incomingMessageId,
      senderUserId: userBId,
    });
    await Promise.resolve();

    expect(messagesApi.markMessageDelivered).toHaveBeenCalledOnce();
    expect(messagesApi.markMessageDelivered).toHaveBeenCalledWith(
      groupConversationId,
      incomingMessageId,
    );
    expect(messagesApi.markMessageRead).not.toHaveBeenCalled();
  });

  it('marks the newest visible incoming messages read after a refresh with unread state', async () => {
    const older = {
      ...message('00000000-0000-0000-0000-000000000423', groupConversationId),
      sender: { userId: userBId, username: 'user-b', email: 'b@example.test' },
    };
    const newest = {
      ...message(
        '00000000-0000-0000-0000-000000000424',
        groupConversationId,
        '2026-07-18T11:00:00Z',
      ),
      sender: { userId: userBId, username: 'user-b', email: 'b@example.test' },
    };
    messagesApi.loadMessages.mockReturnValueOnce(
      of({ items: [older, newest], nextCursor: null, hasMore: false }),
    );
    selectedConversation.set(conversationSummary(groupConversationId, 1));

    facade.setActiveConversationId(groupConversationId);
    TestBed.flushEffects();
    await Promise.resolve();

    expect(messagesApi.markMessageRead).toHaveBeenCalledTimes(1);
    expect(messagesApi.markMessageRead).toHaveBeenCalledWith(groupConversationId, newest.id);
  });

  it('resynchronizes list and selected timeline after reconnect but ignores old sessions', async () => {
    vi.useFakeTimers();
    facade.setActiveConversationId(groupConversationId);
    messagesApi.loadMessages.mockClear();
    reconnected.next(userBId);
    await vi.advanceTimersByTimeAsync(80);
    expect(messagesApi.loadMessages).not.toHaveBeenCalled();

    reconnected.next(userAId);
    await vi.advanceTimersByTimeAsync(80);
    expect(messagesApi.loadMessages).toHaveBeenCalledWith(groupConversationId);
    expect(conversations.reloadConversations).toHaveBeenCalledTimes(1);
  });

  it('retries initial load and forwards manual connection retry', async () => {
    messagesApi.loadMessages.mockReturnValueOnce(
      throwError(() => new ApiError('Offline.', 0, 'network', 'Network error')),
    );
    facade.setActiveConversationId(directConversationId);
    expect(facade.loadError()?.category).toBe('network');
    facade.retryInitialLoad();
    expect(messagesApi.loadMessages).toHaveBeenCalledTimes(2);
    await facade.retryConnection();
    expect(realtime.retryConnection).toHaveBeenCalledTimes(1);
  });
});

describe('mergeMessages', () => {
  it('does not mutate inputs and replaces a canonical duplicate with newer server data', () => {
    const first = message(
      '00000000-0000-0000-0000-000000000421',
      directConversationId,
      '2026-07-18T11:00:00Z',
      'old',
    );
    const earlier = message(
      '00000000-0000-0000-0000-000000000420',
      directConversationId,
      '2026-07-18T10:00:00Z',
    );
    const current = [first] as const;
    const incoming = [earlier, { ...first, id: first.id.toUpperCase(), text: 'new' }] as const;

    const merged = mergeMessages(current, incoming);

    expect(merged.map((item) => item.id.toLowerCase())).toEqual([earlier.id, first.id]);
    expect(merged[1].text).toBe('new');
    expect(current[0].text).toBe('old');
    expect(incoming).toHaveLength(2);
  });
});
