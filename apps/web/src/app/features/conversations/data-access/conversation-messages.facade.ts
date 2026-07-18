import {
  DestroyRef,
  effect,
  inject,
  Injectable,
  InjectionToken,
  signal,
  untracked,
} from '@angular/core';
import {
  debounceTime,
  defaultIfEmpty,
  finalize,
  firstValueFrom,
  Subject,
  Subscription,
  takeUntil,
} from 'rxjs';

import { ApiError, ApiErrorCategory } from '../../../core/http/api-error';
import { AuthFacade } from '../../auth/data-access/auth.facade';
import { normalizeConversationId } from '../models/conversation-id';
import { validateImageFile } from '../models/image-file-validation';
import { ConversationMessage, MediaAssetResponse } from '../models/message.models';
import { BROWSER_OBJECT_URLS } from '../presentation/browser-object-urls';
import {
  ChatRealtimeNotification,
  ChatRealtimeService,
} from '../realtime/chat-realtime.service';
import { ConversationsFacade } from './conversations.facade';
import { MessagesApi } from './messages-api.service';

const realtimeCoalesceMilliseconds = 75;
const messageOperationCancelled = Symbol('message-operation-cancelled');
const receiptOperationCancelled = Symbol('receipt-operation-cancelled');

type ReceiptTarget = 'delivered' | 'read';

interface ReceiptOperation {
  readonly conversationId: string;
  readonly messageId: string;
  readonly sessionUserId: string;
  desired: ReceiptTarget;
  completed: ReceiptTarget | null;
  inFlight: boolean;
}

export type ClientMessageIdFactory = () => string;

export const CLIENT_MESSAGE_ID_FACTORY = new InjectionToken<ClientMessageIdFactory>(
  'CLIENT_MESSAGE_ID_FACTORY',
  { providedIn: 'root', factory: () => () => globalThis.crypto.randomUUID() },
);

export interface MessagesFeatureError {
  readonly message: string;
  readonly category: ApiErrorCategory;
  readonly status: number | null;
}

export class MessageOperationCancelledError extends Error {
  override readonly name = 'MessageOperationCancelledError';
  readonly code = 'operation-cancelled';

  constructor() {
    super('The message operation was cancelled.');
  }
}

interface ActiveSendOperation {
  readonly conversationId: string;
  readonly normalizedText: string;
  readonly sessionUserId: string;
  readonly token: object;
  readonly result: Promise<ConversationMessage>;
}

export interface SelectedImageAttachment {
  readonly file: File;
  readonly previewUrl: string;
  readonly uploadedAsset: MediaAssetResponse | null;
  readonly clientMessageId: string | null;
}

interface ActiveImageSendOperation {
  readonly conversationId: string;
  readonly normalizedCaption: string;
  readonly sessionUserId: string;
  readonly token: object;
  readonly result: Promise<ConversationMessage>;
}

@Injectable({ providedIn: 'root' })
export class ConversationMessagesFacade {
  private readonly messagesApi = inject(MessagesApi);
  private readonly conversations = inject(ConversationsFacade);
  private readonly auth = inject(AuthFacade);
  private readonly realtime = inject(ChatRealtimeService);
  private readonly clientMessageIdFactory = inject(CLIENT_MESSAGE_ID_FACTORY);
  private readonly objectUrls = inject(BROWSER_OBJECT_URLS);
  private readonly destroyRef = inject(DestroyRef);

  private readonly activeConversationIdState = signal<string | null>(null);
  private readonly messagesState = signal<readonly ConversationMessage[]>([]);
  private readonly loadingState = signal(false);
  private readonly loadingOlderState = signal(false);
  private readonly sendingState = signal(false);
  private readonly loadErrorState = signal<MessagesFeatureError | null>(null);
  private readonly sendErrorState = signal<MessagesFeatureError | null>(null);
  private readonly selectedImageState = signal<SelectedImageAttachment | null>(null);
  private readonly imageValidatingState = signal(false);
  private readonly imageUploadingState = signal(false);
  private readonly imageSendingState = signal(false);
  private readonly imageErrorState = signal<MessagesFeatureError | null>(null);
  private readonly nextCursorState = signal<string | null>(null);
  private readonly hasMoreState = signal(false);

  private readonly operationCancellation = new Subject<void>();
  private readonly receiptCancellation = new Subject<void>();
  private readonly selectedResyncCommands = new Subject<void>();
  private readonly listResyncCommands = new Subject<void>();
  private initialLoadSubscription: Subscription | null = null;
  private olderLoadSubscription: Subscription | null = null;
  private activeInitialLoadToken: object | null = null;
  private activeOlderLoadToken: object | null = null;
  private activeSend: ActiveSendOperation | null = null;
  private activeImageValidationToken: object | null = null;
  private activeImageSend: ActiveImageSendOperation | null = null;
  private readonly receiptOperations = new Map<string, ReceiptOperation>();
  private sessionUserId: string | null = null;

  readonly activeConversationId = this.activeConversationIdState.asReadonly();
  readonly messages = this.messagesState.asReadonly();
  readonly loading = this.loadingState.asReadonly();
  readonly loadingOlder = this.loadingOlderState.asReadonly();
  readonly sending = this.sendingState.asReadonly();
  readonly loadError = this.loadErrorState.asReadonly();
  readonly sendError = this.sendErrorState.asReadonly();
  readonly selectedImage = this.selectedImageState.asReadonly();
  readonly imageValidating = this.imageValidatingState.asReadonly();
  readonly imageUploading = this.imageUploadingState.asReadonly();
  readonly imageSending = this.imageSendingState.asReadonly();
  readonly imageError = this.imageErrorState.asReadonly();
  readonly nextCursor = this.nextCursorState.asReadonly();
  readonly hasMore = this.hasMoreState.asReadonly();
  readonly connectionState = this.realtime.connectionState;

  constructor() {
    this.selectedResyncCommands
      .pipe(debounceTime(realtimeCoalesceMilliseconds))
      .subscribe(() => this.resynchronizeSelectedConversation());
    this.listResyncCommands
      .pipe(debounceTime(realtimeCoalesceMilliseconds))
      .subscribe(() => this.conversations.reloadConversations());
    this.realtime.notifications.subscribe((notification) =>
      this.handleRealtimeNotification(notification),
    );
    this.realtime.reconnected.subscribe((sessionUserId) => {
      if (sessionUserId === this.sessionUserId) {
        this.listResyncCommands.next();
        if (this.activeConversationIdState()) {
          this.selectedResyncCommands.next();
        }
      }
    });

    effect(() => {
      const userId = this.auth.currentUser()?.id ?? null;
      untracked(() => this.synchronizeSession(userId));
    });

    effect(() => {
      const currentUserId = this.auth.currentUser()?.id ?? null;
      const selectedConversation = this.conversations.selectedConversation();
      const activeConversationId = this.activeConversationIdState();
      const visibleMessages = this.messagesState();
      untracked(() => {
        const normalizedCurrentUserId = currentUserId
          ? normalizeConversationId(currentUserId)
          : null;
        if (
          !normalizedCurrentUserId ||
          !activeConversationId ||
          normalizeConversationId(selectedConversation?.id ?? '') !== activeConversationId ||
          !selectedConversation?.unreadCount
        ) {
          return;
        }

        const unreadVisibleMessages = visibleMessages
          .filter(
            (message) =>
              !message.isDeleted &&
              normalizeConversationId(message.sender.userId) !== normalizedCurrentUserId,
          )
          .slice(-selectedConversation.unreadCount);
        for (const message of unreadVisibleMessages) {
          this.requestReceipt(activeConversationId, message.id, normalizedCurrentUserId, 'read');
        }
      });
    });

    this.destroyRef.onDestroy(() => {
      this.sessionUserId = null;
      this.receiptOperations.clear();
      this.receiptCancellation.next();
      this.cancelOperations();
      void this.realtime.setSession(null);
      this.selectedResyncCommands.complete();
      this.listResyncCommands.complete();
      this.operationCancellation.complete();
      this.receiptCancellation.complete();
    });
  }

  setActiveConversationId(conversationId: string | null): void {
    const normalizedId = conversationId === null ? null : normalizeConversationId(conversationId);
    if (normalizedId === this.activeConversationIdState()) {
      return;
    }

    this.cancelOperations();
    this.activeConversationIdState.set(normalizedId);
    this.clearTimelineState();
    if (normalizedId && this.sessionUserId) {
      this.startInitialLoad(false);
    }
  }

  retryInitialLoad(): void {
    if (this.activeConversationIdState() && this.sessionUserId) {
      this.startInitialLoad(false);
    }
  }

  loadOlderMessages(): void {
    const conversationId = this.activeConversationIdState();
    const sessionUserId = this.sessionUserId;
    const cursor = this.nextCursorState();
    if (
      !conversationId ||
      !sessionUserId ||
      !cursor ||
      !this.hasMoreState() ||
      this.activeOlderLoadToken
    ) {
      return;
    }

    const token = {};
    this.activeOlderLoadToken = token;
    this.loadingOlderState.set(true);
    this.loadErrorState.set(null);
    const subscription = this.messagesApi
      .loadMessages(conversationId, cursor)
      .pipe(
        takeUntil(this.operationCancellation),
        finalize(() => {
          if (this.isOlderLoadCurrent(token, conversationId, sessionUserId)) {
            this.activeOlderLoadToken = null;
            this.olderLoadSubscription = null;
            this.loadingOlderState.set(false);
          }
        }),
      )
      .subscribe({
        next: (page) => {
          if (this.isOlderLoadCurrent(token, conversationId, sessionUserId)) {
            this.messagesState.set(mergeMessages(this.messagesState(), page.items));
            this.nextCursorState.set(page.nextCursor);
            this.hasMoreState.set(page.hasMore);
          }
        },
        error: (error: unknown) => {
          if (this.isOlderLoadCurrent(token, conversationId, sessionUserId)) {
            this.loadErrorState.set(toFeatureError(error, 'Older messages could not be loaded.'));
          }
        },
      });
    if (this.activeOlderLoadToken === token && !subscription.closed) {
      this.olderLoadSubscription = subscription;
    }
  }

  sendText(text: string): Promise<ConversationMessage> {
    const conversationId = this.activeConversationIdState();
    const sessionUserId = this.sessionUserId;
    if (!conversationId || !sessionUserId) {
      return Promise.reject(new RangeError('Select a conversation before sending a message.'));
    }

    const normalizedText = text.trim();
    if (!normalizedText) {
      return this.rejectSendValidation('Text messages require content.');
    }
    if (normalizedText.length > 4_000) {
      return this.rejectSendValidation('Message text cannot exceed 4000 characters.');
    }

    if (this.activeImageSend) {
      return this.rejectSendValidation('Wait for the image message to finish sending.');
    }
    if (this.activeSend) {
      return this.activeSend.conversationId === conversationId &&
        this.activeSend.normalizedText === normalizedText
        ? this.activeSend.result
        : Promise.reject(new RangeError('Another message is already being sent.'));
    }

    const clientMessageId = normalizeConversationId(this.clientMessageIdFactory());
    if (!clientMessageId) {
      return this.rejectSendValidation('A valid client message id could not be generated.');
    }

    const token = {};
    this.sendingState.set(true);
    this.sendErrorState.set(null);
    const result = firstValueFrom(
      this.messagesApi
        .sendTextMessage(conversationId, clientMessageId, normalizedText)
        .pipe(takeUntil(this.operationCancellation), defaultIfEmpty(messageOperationCancelled)),
    )
      .then((outcome) => {
        if (outcome === messageOperationCancelled) {
          throw new MessageOperationCancelledError();
        }
        if (this.isSendCurrent(token, conversationId, sessionUserId)) {
          this.messagesState.set(mergeMessages(this.messagesState(), [outcome]));
          this.conversations.reloadConversations();
        }
        return outcome;
      })
      .catch((error: unknown) => {
        if (
          !(error instanceof MessageOperationCancelledError) &&
          this.isSendCurrent(token, conversationId, sessionUserId)
        ) {
          this.sendErrorState.set(toFeatureError(error, 'The message could not be sent.'));
        }
        throw error;
      })
      .finally(() => {
        if (this.isSendCurrent(token, conversationId, sessionUserId)) {
          this.activeSend = null;
          this.sendingState.set(false);
        }
      });

    this.activeSend = { conversationId, normalizedText, sessionUserId, token, result };
    return result;
  }

  async selectImage(file: File): Promise<void> {
    if (!this.activeConversationIdState() || !this.sessionUserId) {
      return this.rejectImageValidation('Select a conversation before choosing an image.');
    }
    if (this.activeSend || this.activeImageSend) {
      return this.rejectImageValidation('Wait for the active message to finish sending.');
    }

    const token = {};
    this.activeImageValidationToken = token;
    this.imageValidatingState.set(true);
    this.imageErrorState.set(null);
    try {
      const result = await validateImageFile(file);
      if (this.activeImageValidationToken !== token) {
        return;
      }
      if (!result.valid) {
        this.imageErrorState.set({
          message: result.message,
          category: 'validation',
          status: null,
        });
        return;
      }

      const previewUrl = this.objectUrls.create(file);
      const previous = this.selectedImageState();
      this.selectedImageState.set({
        file,
        previewUrl,
        uploadedAsset: null,
        clientMessageId: null,
      });
      if (previous) {
        this.objectUrls.revoke(previous.previewUrl);
      }
    } catch {
      if (this.activeImageValidationToken === token) {
        this.imageErrorState.set({
          message: 'The selected image could not be validated.',
          category: 'unexpected',
          status: null,
        });
      }
    } finally {
      if (this.activeImageValidationToken === token) {
        this.activeImageValidationToken = null;
        this.imageValidatingState.set(false);
      }
    }
  }

  removeSelectedImage(): void {
    if (this.activeImageSend) {
      return;
    }
    this.releaseSelectedImage();
    this.imageErrorState.set(null);
  }

  sendImage(caption: string): Promise<ConversationMessage> {
    const conversationId = this.activeConversationIdState();
    const sessionUserId = this.sessionUserId;
    const selection = this.selectedImageState();
    if (!conversationId || !sessionUserId) {
      return this.rejectImageSend('Select a conversation before sending an image.');
    }
    if (!selection) {
      return this.rejectImageSend('Choose an image before sending.');
    }

    const normalizedCaption = caption.trim();
    if (normalizedCaption.length > 4_000) {
      return this.rejectImageSend('Image captions cannot exceed 4000 characters.');
    }
    if (this.activeSend) {
      return this.rejectImageSend('Wait for the text message to finish sending.');
    }
    if (this.activeImageSend) {
      return this.activeImageSend.conversationId === conversationId &&
        this.activeImageSend.normalizedCaption === normalizedCaption
        ? this.activeImageSend.result
        : Promise.reject(new RangeError('Another image message is already being sent.'));
    }

    const clientMessageId = selection.clientMessageId ?? normalizeConversationId(this.clientMessageIdFactory());
    if (!clientMessageId) {
      return this.rejectImageSend('A valid client message id could not be generated.');
    }

    const preparedSelection = { ...selection, clientMessageId };
    this.selectedImageState.set(preparedSelection);
    const token = {};
    let stage: 'upload' | 'send' = preparedSelection.uploadedAsset ? 'send' : 'upload';
    this.imageUploadingState.set(!preparedSelection.uploadedAsset);
    this.imageSendingState.set(false);
    this.imageErrorState.set(null);

    const result = (async () => {
      let asset = preparedSelection.uploadedAsset;
      if (!asset) {
        const upload = await firstValueFrom(
          this.messagesApi
            .uploadImage(preparedSelection.file)
            .pipe(takeUntil(this.operationCancellation), defaultIfEmpty(messageOperationCancelled)),
        );
        if (upload === messageOperationCancelled) {
          throw new MessageOperationCancelledError();
        }
        asset = upload;
        if (this.isImageSendCurrent(token, conversationId, sessionUserId)) {
          const currentSelection = this.selectedImageState();
          if (currentSelection?.previewUrl === preparedSelection.previewUrl) {
            this.selectedImageState.set({ ...currentSelection, uploadedAsset: asset });
          }
        }
      }

      stage = 'send';
      if (this.isImageSendCurrent(token, conversationId, sessionUserId)) {
        this.imageUploadingState.set(false);
        this.imageSendingState.set(true);
      }
      const outcome = await firstValueFrom(
        this.messagesApi
          .sendImageMessage(conversationId, clientMessageId, asset.id, normalizedCaption)
          .pipe(takeUntil(this.operationCancellation), defaultIfEmpty(messageOperationCancelled)),
      );
      if (outcome === messageOperationCancelled) {
        throw new MessageOperationCancelledError();
      }
      if (this.isImageSendCurrent(token, conversationId, sessionUserId)) {
        this.messagesState.set(mergeMessages(this.messagesState(), [outcome]));
        this.conversations.reloadConversations();
        this.releaseSelectedImage();
      }
      return outcome;
    })()
      .catch((error: unknown) => {
        if (
          !(error instanceof MessageOperationCancelledError) &&
          this.isImageSendCurrent(token, conversationId, sessionUserId)
        ) {
          this.imageErrorState.set(
            toFeatureError(
              error,
              stage === 'upload' ? 'The image could not be uploaded.' : 'The image message could not be sent.',
            ),
          );
        }
        throw error;
      })
      .finally(() => {
        if (this.isImageSendCurrent(token, conversationId, sessionUserId)) {
          this.activeImageSend = null;
          this.imageUploadingState.set(false);
          this.imageSendingState.set(false);
        }
      });

    this.activeImageSend = { conversationId, normalizedCaption, sessionUserId, token, result };
    return result;
  }

  clearSendError(): void {
    this.sendErrorState.set(null);
  }

  clearImageError(): void {
    this.imageErrorState.set(null);
  }

  retryConnection(): Promise<void> {
    return this.realtime.retryConnection();
  }

  private synchronizeSession(userId: string | null): void {
    const normalizedUserId = userId === null ? null : normalizeConversationId(userId);
    if (normalizedUserId === this.sessionUserId) {
      return;
    }

    this.sessionUserId = normalizedUserId;
    this.receiptCancellation.next();
    this.receiptOperations.clear();
    this.cancelOperations();
    this.clearTimelineState();
    void this.realtime.setSession(normalizedUserId);
    if (normalizedUserId && this.activeConversationIdState()) {
      this.startInitialLoad(false);
    }
  }

  private startInitialLoad(preserveExisting: boolean): void {
    const conversationId = this.activeConversationIdState();
    const sessionUserId = this.sessionUserId;
    if (!conversationId || !sessionUserId) {
      return;
    }

    this.cancelInitialLoad();
    const token = {};
    this.activeInitialLoadToken = token;
    this.loadingState.set(true);
    this.loadErrorState.set(null);
    if (!preserveExisting) {
      this.messagesState.set([]);
      this.nextCursorState.set(null);
      this.hasMoreState.set(false);
    }

    const subscription = this.messagesApi
      .loadMessages(conversationId)
      .pipe(
        takeUntil(this.operationCancellation),
        finalize(() => {
          if (this.isInitialLoadCurrent(token, conversationId, sessionUserId)) {
            this.activeInitialLoadToken = null;
            this.initialLoadSubscription = null;
            this.loadingState.set(false);
          }
        }),
      )
      .subscribe({
        next: (page) => {
          if (!this.isInitialLoadCurrent(token, conversationId, sessionUserId)) {
            return;
          }
          this.messagesState.set(
            preserveExisting ? mergeMessages(this.messagesState(), page.items) : mergeMessages([], page.items),
          );
          if (!preserveExisting || this.nextCursorState() === null) {
            this.nextCursorState.set(page.nextCursor);
            this.hasMoreState.set(page.hasMore);
          }
        },
        error: (error: unknown) => {
          if (this.isInitialLoadCurrent(token, conversationId, sessionUserId)) {
            this.loadErrorState.set(toFeatureError(error, 'Messages could not be loaded.'));
          }
        },
      });
    if (this.activeInitialLoadToken === token && !subscription.closed) {
      this.initialLoadSubscription = subscription;
    }
  }

  private resynchronizeSelectedConversation(): void {
    if (this.activeConversationIdState() && this.sessionUserId) {
      this.startInitialLoad(true);
    }
  }

  private handleRealtimeNotification(notification: ChatRealtimeNotification): void {
    if (notification.sessionUserId !== this.sessionUserId) {
      return;
    }

    if (
      notification.eventName === 'message.created' &&
      notification.messageId &&
      notification.senderUserId &&
      notification.senderUserId !== this.sessionUserId
    ) {
      this.requestReceipt(
        notification.conversationId,
        notification.messageId,
        notification.sessionUserId,
        notification.conversationId === this.activeConversationIdState() ? 'read' : 'delivered',
      );
    }

    this.listResyncCommands.next();
    if (notification.conversationId === this.activeConversationIdState()) {
      this.selectedResyncCommands.next();
    }
  }

  private requestReceipt(
    conversationId: string,
    messageId: string,
    sessionUserId: string,
    target: ReceiptTarget,
  ): void {
    if (!this.isSessionCurrent(sessionUserId)) {
      return;
    }

    const normalizedMessageId = normalizeConversationId(messageId);
    if (!normalizedMessageId) {
      return;
    }

    let operation = this.receiptOperations.get(normalizedMessageId);
    if (
      !operation ||
      operation.conversationId !== conversationId ||
      operation.sessionUserId !== sessionUserId
    ) {
      operation = {
        conversationId,
        messageId: normalizedMessageId,
        sessionUserId,
        desired: target,
        completed: null,
        inFlight: false,
      };
      this.receiptOperations.set(normalizedMessageId, operation);
    } else if (target === 'read') {
      operation.desired = 'read';
    }

    if (
      operation.inFlight ||
      operation.completed === 'read' ||
      (operation.completed === 'delivered' && operation.desired === 'delivered')
    ) {
      return;
    }

    operation.inFlight = true;
    void this.processReceipt(operation);
  }

  private async processReceipt(operation: ReceiptOperation): Promise<void> {
    try {
      while (
        this.receiptOperations.get(operation.messageId) === operation &&
        this.isSessionCurrent(operation.sessionUserId)
      ) {
        const target = operation.desired;
        const request = target === 'read'
          ? this.messagesApi.markMessageRead(operation.conversationId, operation.messageId)
          : this.messagesApi.markMessageDelivered(operation.conversationId, operation.messageId);
        const outcome = await firstValueFrom(
          request.pipe(
            takeUntil(this.receiptCancellation),
            defaultIfEmpty(receiptOperationCancelled),
          ),
        );
        if (outcome === receiptOperationCancelled || !this.isSessionCurrent(operation.sessionUserId)) {
          return;
        }

        operation.completed = target;
        if (target === 'read') {
          this.listResyncCommands.next();
        }
        if (operation.desired === target) {
          return;
        }
      }
    } catch {
      if (this.receiptOperations.get(operation.messageId) === operation) {
        this.receiptOperations.delete(operation.messageId);
      }
    } finally {
      operation.inFlight = false;
      if (
        this.receiptOperations.get(operation.messageId) === operation &&
        operation.desired !== operation.completed
      ) {
        this.requestReceipt(
          operation.conversationId,
          operation.messageId,
          operation.sessionUserId,
          operation.desired,
        );
      }
    }
  }

  private rejectSendValidation(message: string): Promise<never> {
    const error = new RangeError(message);
    this.sendErrorState.set(toFeatureError(error, message));
    return Promise.reject(error);
  }

  private rejectImageValidation(message: string): Promise<void> {
    this.imageErrorState.set({ message, category: 'validation', status: null });
    return Promise.reject(new RangeError(message));
  }

  private rejectImageSend(message: string): Promise<never> {
    const error = new RangeError(message);
    this.imageErrorState.set(toFeatureError(error, message));
    return Promise.reject(error);
  }

  private isSessionCurrent(sessionUserId: string): boolean {
    const currentUserId = this.auth.currentUser()?.id;
    return (
      this.sessionUserId === sessionUserId &&
      currentUserId !== undefined &&
      normalizeConversationId(currentUserId) === sessionUserId
    );
  }

  private isInitialLoadCurrent(
    token: object,
    conversationId: string,
    sessionUserId: string,
  ): boolean {
    return (
      this.activeInitialLoadToken === token &&
      this.activeConversationIdState() === conversationId &&
      this.isSessionCurrent(sessionUserId)
    );
  }

  private isOlderLoadCurrent(
    token: object,
    conversationId: string,
    sessionUserId: string,
  ): boolean {
    return (
      this.activeOlderLoadToken === token &&
      this.activeConversationIdState() === conversationId &&
      this.isSessionCurrent(sessionUserId)
    );
  }

  private isSendCurrent(token: object, conversationId: string, sessionUserId: string): boolean {
    return (
      this.activeSend?.token === token &&
      this.activeConversationIdState() === conversationId &&
      this.isSessionCurrent(sessionUserId)
    );
  }

  private isImageSendCurrent(
    token: object,
    conversationId: string,
    sessionUserId: string,
  ): boolean {
    return (
      this.activeImageSend?.token === token &&
      this.activeConversationIdState() === conversationId &&
      this.isSessionCurrent(sessionUserId)
    );
  }

  private cancelInitialLoad(): void {
    const subscription = this.initialLoadSubscription;
    this.activeInitialLoadToken = null;
    this.initialLoadSubscription = null;
    subscription?.unsubscribe();
    this.loadingState.set(false);
  }

  private cancelOperations(): void {
    this.operationCancellation.next();
    this.cancelInitialLoad();
    const olderSubscription = this.olderLoadSubscription;
    this.activeOlderLoadToken = null;
    this.olderLoadSubscription = null;
    olderSubscription?.unsubscribe();
    this.loadingOlderState.set(false);
    this.activeSend = null;
    this.sendingState.set(false);
    this.activeImageValidationToken = null;
    this.imageValidatingState.set(false);
    this.activeImageSend = null;
    this.imageUploadingState.set(false);
    this.imageSendingState.set(false);
    this.releaseSelectedImage();
  }

  private clearTimelineState(): void {
    this.messagesState.set([]);
    this.loadingState.set(false);
    this.loadingOlderState.set(false);
    this.sendingState.set(false);
    this.loadErrorState.set(null);
    this.sendErrorState.set(null);
    this.imageErrorState.set(null);
    this.nextCursorState.set(null);
    this.hasMoreState.set(false);
  }

  private releaseSelectedImage(): void {
    const selection = this.selectedImageState();
    this.selectedImageState.set(null);
    if (selection) {
      this.objectUrls.revoke(selection.previewUrl);
    }
  }
}

export function mergeMessages(
  current: readonly ConversationMessage[],
  incoming: readonly ConversationMessage[],
): readonly ConversationMessage[] {
  const byId = new Map<string, ConversationMessage>();
  for (const message of [...current, ...incoming]) {
    const id = normalizeConversationId(message.id);
    if (id) {
      byId.set(id, message);
    }
  }

  return [...byId.values()].sort((left, right) => {
    const timestampDifference = Date.parse(left.createdAt) - Date.parse(right.createdAt);
    if (Number.isFinite(timestampDifference) && timestampDifference !== 0) {
      return timestampDifference;
    }
    return (normalizeConversationId(left.id) ?? left.id).localeCompare(
      normalizeConversationId(right.id) ?? right.id,
    );
  });
}

function toFeatureError(error: unknown, fallbackMessage: string): MessagesFeatureError {
  if (error instanceof ApiError) {
    return { message: error.message, category: error.category, status: error.status };
  }
  if (error instanceof RangeError) {
    return { message: error.message, category: 'validation', status: null };
  }
  return { message: fallbackMessage, category: 'unexpected', status: null };
}
