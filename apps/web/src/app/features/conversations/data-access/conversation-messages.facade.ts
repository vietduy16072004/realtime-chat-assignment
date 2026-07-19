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
import { ChatRealtimeNotification, ChatRealtimeService } from '../realtime/chat-realtime.service';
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
  readonly replyToMessageId: string | null;
  readonly clientMessageId: string;
  readonly sessionUserId: string;
  readonly token: object;
  readonly result: Promise<ConversationMessage>;
}

interface PendingTextRetry {
  readonly conversationId: string;
  readonly normalizedText: string;
  readonly replyToMessageId: string | null;
  readonly clientMessageId: string;
  readonly sessionUserId: string;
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
  readonly replyToMessageId: string | null;
  readonly sessionUserId: string;
  readonly token: object;
  readonly result: Promise<ConversationMessage>;
}

interface ActiveMessageMutation {
  readonly type: 'edit' | 'delete';
  readonly conversationId: string;
  readonly messageId: string;
  readonly sessionUserId: string;
  readonly token: object;
  readonly result: Promise<ConversationMessage | void>;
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
  private readonly replyTargetState = signal<ConversationMessage | null>(null);
  private readonly editingMessageState = signal<ConversationMessage | null>(null);
  private readonly editDraftState = signal('');
  private readonly editLoadingState = signal(false);
  private readonly editErrorState = signal<MessagesFeatureError | null>(null);
  private readonly deleteTargetState = signal<ConversationMessage | null>(null);
  private readonly deleteLoadingState = signal(false);
  private readonly deleteErrorState = signal<MessagesFeatureError | null>(null);
  private readonly cleanupWarningState = signal<MessagesFeatureError | null>(null);
  private readonly textRetryAvailableState = signal(false);

  private readonly operationCancellation = new Subject<void>();
  private readonly receiptCancellation = new Subject<void>();
  private readonly selectedResyncCommands = new Subject<void>();
  private readonly listResyncCommands = new Subject<void>();
  private readonly conversationRemovedSubject = new Subject<string>();
  private initialLoadSubscription: Subscription | null = null;
  private olderLoadSubscription: Subscription | null = null;
  private activeInitialLoadToken: object | null = null;
  private activeOlderLoadToken: object | null = null;
  private activeSend: ActiveSendOperation | null = null;
  private activeImageValidationToken: object | null = null;
  private activeImageSend: ActiveImageSendOperation | null = null;
  private pendingTextRetry: PendingTextRetry | null = null;
  private activeMessageMutation: ActiveMessageMutation | null = null;
  private readonly cleanupOperations = new Set<string>();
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
  readonly replyTarget = this.replyTargetState.asReadonly();
  readonly editingMessage = this.editingMessageState.asReadonly();
  readonly editDraft = this.editDraftState.asReadonly();
  readonly editLoading = this.editLoadingState.asReadonly();
  readonly editError = this.editErrorState.asReadonly();
  readonly deleteTarget = this.deleteTargetState.asReadonly();
  readonly deleteLoading = this.deleteLoadingState.asReadonly();
  readonly deleteError = this.deleteErrorState.asReadonly();
  readonly cleanupWarning = this.cleanupWarningState.asReadonly();
  readonly textRetryAvailable = this.textRetryAvailableState.asReadonly();
  readonly connectionState = this.realtime.connectionState;
  readonly presenceByUserId = this.realtime.presenceByUserId;
  readonly conversationRemoved = this.conversationRemovedSubject.asObservable();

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
      this.conversationRemovedSubject.complete();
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

  startReply(message: ConversationMessage): void {
    if (!this.isMessageInActiveConversation(message)) {
      return;
    }
    this.replyTargetState.set(message);
    if (this.pendingTextRetry?.replyToMessageId !== normalizeConversationId(message.id)) {
      this.pendingTextRetry = null;
      this.textRetryAvailableState.set(false);
    }
    const selection = this.selectedImageState();
    if (selection?.clientMessageId) {
      this.selectedImageState.set({ ...selection, clientMessageId: null });
    }
  }

  clearReply(): void {
    this.replyTargetState.set(null);
    if (this.pendingTextRetry?.replyToMessageId !== null) {
      this.pendingTextRetry = null;
      this.textRetryAvailableState.set(false);
    }
    const selection = this.selectedImageState();
    if (selection?.clientMessageId) {
      this.selectedImageState.set({ ...selection, clientMessageId: null });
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
    const replyToMessageId = normalizeConversationId(this.replyTargetState()?.id ?? '') ?? null;
    if (this.activeSend) {
      return this.activeSend.conversationId === conversationId &&
        this.activeSend.normalizedText === normalizedText &&
        this.activeSend.replyToMessageId === replyToMessageId
        ? this.activeSend.result
        : Promise.reject(new RangeError('Another message is already being sent.'));
    }

    const reusable = this.pendingTextRetry;
    const clientMessageId =
      reusable?.conversationId === conversationId &&
      reusable.sessionUserId === sessionUserId &&
      reusable.normalizedText === normalizedText &&
      reusable.replyToMessageId === replyToMessageId
        ? reusable.clientMessageId
        : normalizeConversationId(this.clientMessageIdFactory());
    if (!clientMessageId) {
      return this.rejectSendValidation('A valid client message id could not be generated.');
    }

    const retry: PendingTextRetry = {
      conversationId,
      normalizedText,
      replyToMessageId,
      clientMessageId,
      sessionUserId,
    };
    this.pendingTextRetry = retry;
    this.textRetryAvailableState.set(false);

    const token = {};
    this.sendingState.set(true);
    this.sendErrorState.set(null);
    const result = firstValueFrom(
      this.messagesApi
        .sendTextMessage(conversationId, clientMessageId, normalizedText, replyToMessageId)
        .pipe(takeUntil(this.operationCancellation), defaultIfEmpty(messageOperationCancelled)),
    )
      .then((outcome) => {
        if (outcome === messageOperationCancelled) {
          throw new MessageOperationCancelledError();
        }
        if (this.isSendCurrent(token, conversationId, sessionUserId)) {
          this.pendingTextRetry = null;
          this.textRetryAvailableState.set(false);
          this.replyTargetState.set(null);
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
          if (!isAmbiguousSendError(error)) {
            this.pendingTextRetry = null;
          }
          this.textRetryAvailableState.set(this.pendingTextRetry !== null);
          this.sendErrorState.set(toSendFeatureError(error));
        }
        throw error;
      })
      .finally(() => {
        if (this.isSendCurrent(token, conversationId, sessionUserId)) {
          this.activeSend = null;
          this.sendingState.set(false);
        }
      });

    this.activeSend = {
      conversationId,
      normalizedText,
      replyToMessageId,
      clientMessageId,
      sessionUserId,
      token,
      result,
    };
    return result;
  }

  retryText(): Promise<ConversationMessage> {
    const retry = this.pendingTextRetry;
    if (
      !retry ||
      retry.conversationId !== this.activeConversationIdState() ||
      retry.sessionUserId !== this.sessionUserId
    ) {
      return this.rejectSendValidation('There is no message waiting to be retried.');
    }
    const currentReplyId = normalizeConversationId(this.replyTargetState()?.id ?? '') ?? null;
    if (currentReplyId !== retry.replyToMessageId) {
      return this.rejectSendValidation('The reply target changed. Send this as a new message.');
    }
    return this.sendText(retry.normalizedText);
  }

  beginEdit(message: ConversationMessage): void {
    if (!this.canMutateMessage(message, true)) {
      return;
    }
    this.deleteTargetState.set(null);
    this.deleteErrorState.set(null);
    this.editingMessageState.set(message);
    this.editDraftState.set(message.text ?? '');
    this.editErrorState.set(null);
  }

  setEditDraft(value: string): void {
    if (!this.editLoadingState()) {
      this.editDraftState.set(value);
      this.editErrorState.set(null);
    }
  }

  cancelEdit(): void {
    if (this.editLoadingState()) {
      return;
    }
    this.clearEditState();
  }

  saveEdit(): Promise<ConversationMessage> {
    const target = this.editingMessageState();
    const conversationId = this.activeConversationIdState();
    const sessionUserId = this.sessionUserId;
    if (!target || !conversationId || !sessionUserId || !this.canMutateMessage(target, true)) {
      return this.rejectEditValidation('This message is no longer available to edit.');
    }
    const messageId = normalizeConversationId(target.id);
    const normalizedText = this.editDraftState().trim();
    if (!messageId || !normalizedText || normalizedText.length > 4_000) {
      return this.rejectEditValidation('Edited text must contain between 1 and 4000 characters.');
    }
    if (normalizedText === target.text) {
      return this.rejectEditValidation('Change the message before saving.');
    }
    if (this.activeMessageMutation) {
      return this.activeMessageMutation.type === 'edit' &&
        this.activeMessageMutation.messageId === messageId
        ? (this.activeMessageMutation.result as Promise<ConversationMessage>)
        : Promise.reject(new RangeError('Another message action is in progress.'));
    }

    const token = {};
    this.editLoadingState.set(true);
    this.editErrorState.set(null);
    const result = firstValueFrom(
      this.messagesApi
        .editTextMessage(conversationId, messageId, normalizedText)
        .pipe(takeUntil(this.operationCancellation), defaultIfEmpty(messageOperationCancelled)),
    )
      .then((outcome) => {
        if (outcome === messageOperationCancelled) throw new MessageOperationCancelledError();
        if (this.isMessageMutationCurrent(token, conversationId, sessionUserId)) {
          this.messagesState.set(mergeMessages(this.messagesState(), [outcome]));
          this.conversations.reloadConversations();
          this.clearEditState();
        }
        return outcome;
      })
      .catch((error: unknown) => {
        if (
          !(error instanceof MessageOperationCancelledError) &&
          this.isMessageMutationCurrent(token, conversationId, sessionUserId)
        ) {
          this.editErrorState.set(toMessageActionError(error, 'The message could not be edited.'));
          this.handleMutationAccessError(error, conversationId);
        }
        throw error;
      })
      .finally(() => {
        if (this.isMessageMutationCurrent(token, conversationId, sessionUserId)) {
          this.activeMessageMutation = null;
          this.editLoadingState.set(false);
        }
      });

    this.activeMessageMutation = {
      type: 'edit',
      conversationId,
      messageId,
      sessionUserId,
      token,
      result,
    };
    return result;
  }

  requestDelete(message: ConversationMessage): void {
    if (!this.canMutateMessage(message, false)) {
      return;
    }
    this.clearEditState();
    this.deleteTargetState.set(message);
    this.deleteErrorState.set(null);
  }

  cancelDelete(): void {
    if (!this.deleteLoadingState()) {
      this.clearDeleteState();
    }
  }

  confirmDelete(): Promise<void> {
    const target = this.deleteTargetState();
    const conversationId = this.activeConversationIdState();
    const sessionUserId = this.sessionUserId;
    if (!target || !conversationId || !sessionUserId || !this.canMutateMessage(target, false)) {
      return this.rejectDeleteValidation('This message is no longer available to delete.');
    }
    const messageId = normalizeConversationId(target.id);
    if (!messageId) {
      return this.rejectDeleteValidation('A valid message id is required.');
    }
    if (this.activeMessageMutation) {
      return this.activeMessageMutation.type === 'delete' &&
        this.activeMessageMutation.messageId === messageId
        ? (this.activeMessageMutation.result as Promise<void>)
        : Promise.reject(new RangeError('Another message action is in progress.'));
    }

    const token = {};
    this.deleteLoadingState.set(true);
    this.deleteErrorState.set(null);
    const result = firstValueFrom(
      this.messagesApi
        .deleteMessage(conversationId, messageId)
        .pipe(takeUntil(this.operationCancellation), defaultIfEmpty(messageOperationCancelled)),
    )
      .then((outcome) => {
        if (outcome === messageOperationCancelled) throw new MessageOperationCancelledError();
        if (this.isMessageMutationCurrent(token, conversationId, sessionUserId)) {
          this.clearDeleteState();
          this.startInitialLoad(true);
          this.conversations.reloadConversations();
        }
      })
      .catch((error: unknown) => {
        if (
          !(error instanceof MessageOperationCancelledError) &&
          this.isMessageMutationCurrent(token, conversationId, sessionUserId)
        ) {
          this.deleteErrorState.set(
            toMessageActionError(error, 'The message could not be deleted.'),
          );
          this.handleMutationAccessError(error, conversationId);
        }
        throw error;
      })
      .finally(() => {
        if (this.isMessageMutationCurrent(token, conversationId, sessionUserId)) {
          this.activeMessageMutation = null;
          this.deleteLoadingState.set(false);
        }
      });

    this.activeMessageMutation = {
      type: 'delete',
      conversationId,
      messageId,
      sessionUserId,
      token,
      result,
    };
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
        if (previous.uploadedAsset) {
          this.cleanupUploadedAsset(previous.uploadedAsset.id);
        }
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
    this.releaseSelectedImage(true);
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
    const replyToMessageId = normalizeConversationId(this.replyTargetState()?.id ?? '') ?? null;
    if (normalizedCaption.length > 4_000) {
      return this.rejectImageSend('Image captions cannot exceed 4000 characters.');
    }
    if (this.activeSend) {
      return this.rejectImageSend('Wait for the text message to finish sending.');
    }
    if (this.activeImageSend) {
      return this.activeImageSend.conversationId === conversationId &&
        this.activeImageSend.normalizedCaption === normalizedCaption &&
        this.activeImageSend.replyToMessageId === replyToMessageId
        ? this.activeImageSend.result
        : Promise.reject(new RangeError('Another image message is already being sent.'));
    }

    const clientMessageId =
      selection.clientMessageId ?? normalizeConversationId(this.clientMessageIdFactory());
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
        } else {
          this.cleanupUploadedAsset(asset.id);
        }
      }

      stage = 'send';
      if (this.isImageSendCurrent(token, conversationId, sessionUserId)) {
        this.imageUploadingState.set(false);
        this.imageSendingState.set(true);
      }
      const outcome = await firstValueFrom(
        this.messagesApi
          .sendImageMessage(
            conversationId,
            clientMessageId,
            asset.id,
            normalizedCaption,
            replyToMessageId,
          )
          .pipe(takeUntil(this.operationCancellation), defaultIfEmpty(messageOperationCancelled)),
      );
      if (outcome === messageOperationCancelled) {
        throw new MessageOperationCancelledError();
      }
      if (this.isImageSendCurrent(token, conversationId, sessionUserId)) {
        this.messagesState.set(mergeMessages(this.messagesState(), [outcome]));
        this.conversations.reloadConversations();
        this.replyTargetState.set(null);
        this.releaseSelectedImage(false);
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
              stage === 'upload'
                ? 'The image could not be uploaded.'
                : 'The image message could not be sent.',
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

    this.activeImageSend = {
      conversationId,
      normalizedCaption,
      replyToMessageId,
      sessionUserId,
      token,
      result,
    };
    return result;
  }

  clearSendError(): void {
    this.sendErrorState.set(null);
  }

  clearImageError(): void {
    this.imageErrorState.set(null);
  }

  acceptSentImage(message: ConversationMessage): void {
    if (normalizeConversationId(message.conversationId) !== this.activeConversationIdState())
      return;
    this.messagesState.set(mergeMessages(this.messagesState(), [message]));
    this.conversations.reloadConversations();
    this.replyTargetState.set(null);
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
            preserveExisting
              ? mergeMessages(this.messagesState(), page.items)
              : mergeMessages([], page.items),
          );
          this.reconcileActionTargets();
          if (!preserveExisting || this.nextCursorState() === null) {
            this.nextCursorState.set(page.nextCursor);
            this.hasMoreState.set(page.hasMore);
          }
        },
        error: (error: unknown) => {
          if (this.isInitialLoadCurrent(token, conversationId, sessionUserId)) {
            if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
              this.clearConversationAccess(conversationId);
              return;
            }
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

    if (notification.eventName === 'conversation.removed') {
      this.clearConversationAccess(notification.conversationId);
      return;
    }

    if (notification.eventName === 'message.deleted' && notification.messageId) {
      const deletedMessageId = normalizeConversationId(notification.messageId);
      if (
        deletedMessageId &&
        normalizeConversationId(this.editingMessageState()?.id ?? '') === deletedMessageId
      ) {
        this.clearEditState();
      }
      if (
        deletedMessageId &&
        normalizeConversationId(this.deleteTargetState()?.id ?? '') === deletedMessageId
      ) {
        this.clearDeleteState();
      }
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

  private clearConversationAccess(conversationId: string): void {
    this.listResyncCommands.next();
    if (conversationId !== this.activeConversationIdState()) return;
    this.setActiveConversationId(null);
    this.conversations.setSelectedConversationId(null);
    this.conversationRemovedSubject.next(conversationId);
  }

  private async processReceipt(operation: ReceiptOperation): Promise<void> {
    try {
      while (
        this.receiptOperations.get(operation.messageId) === operation &&
        this.isSessionCurrent(operation.sessionUserId)
      ) {
        const target = operation.desired;
        const request =
          target === 'read'
            ? this.messagesApi.markMessageRead(operation.conversationId, operation.messageId)
            : this.messagesApi.markMessageDelivered(operation.conversationId, operation.messageId);
        const outcome = await firstValueFrom(
          request.pipe(
            takeUntil(this.receiptCancellation),
            defaultIfEmpty(receiptOperationCancelled),
          ),
        );
        if (
          outcome === receiptOperationCancelled ||
          !this.isSessionCurrent(operation.sessionUserId)
        ) {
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

  private isMessageMutationCurrent(
    token: object,
    conversationId: string,
    sessionUserId: string,
  ): boolean {
    return (
      this.activeMessageMutation?.token === token &&
      this.activeConversationIdState() === conversationId &&
      this.isSessionCurrent(sessionUserId)
    );
  }

  private isMessageInActiveConversation(message: ConversationMessage): boolean {
    return normalizeConversationId(message.conversationId) === this.activeConversationIdState();
  }

  private canMutateMessage(message: ConversationMessage, editOnly: boolean): boolean {
    const senderId = normalizeConversationId(message.sender.userId);
    const typeAllowed = editOnly
      ? message.type === 'Text'
      : message.type === 'Text' || message.type === 'Image';
    return (
      this.isMessageInActiveConversation(message) &&
      senderId !== null &&
      senderId === this.sessionUserId &&
      !message.isDeleted &&
      typeAllowed
    );
  }

  private reconcileActionTargets(): void {
    const byId = new Map(
      this.messagesState().map(
        (message) => [normalizeConversationId(message.id), message] as const,
      ),
    );
    const replyId = normalizeConversationId(this.replyTargetState()?.id ?? '');
    if (replyId) {
      this.replyTargetState.set(byId.get(replyId) ?? null);
    }
    const editId = normalizeConversationId(this.editingMessageState()?.id ?? '');
    if (editId) {
      const current = byId.get(editId);
      if (!current || !this.canMutateMessage(current, true)) this.clearEditState();
      else this.editingMessageState.set(current);
    }
    const deleteId = normalizeConversationId(this.deleteTargetState()?.id ?? '');
    if (deleteId) {
      const current = byId.get(deleteId);
      if (!current || !this.canMutateMessage(current, false)) this.clearDeleteState();
      else this.deleteTargetState.set(current);
    }
  }

  private clearEditState(): void {
    this.editingMessageState.set(null);
    this.editDraftState.set('');
    this.editErrorState.set(null);
  }

  private clearDeleteState(): void {
    this.deleteTargetState.set(null);
    this.deleteErrorState.set(null);
  }

  private rejectEditValidation(message: string): Promise<never> {
    const error = new RangeError(message);
    this.editErrorState.set(toFeatureError(error, message));
    return Promise.reject(error);
  }

  private rejectDeleteValidation(message: string): Promise<never> {
    const error = new RangeError(message);
    this.deleteErrorState.set(toFeatureError(error, message));
    return Promise.reject(error);
  }

  private handleMutationAccessError(error: unknown, conversationId: string): void {
    if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
      this.clearConversationAccess(conversationId);
    }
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
    this.pendingTextRetry = null;
    this.textRetryAvailableState.set(false);
    this.sendingState.set(false);
    this.activeImageValidationToken = null;
    this.imageValidatingState.set(false);
    this.activeImageSend = null;
    this.activeMessageMutation = null;
    this.editLoadingState.set(false);
    this.deleteLoadingState.set(false);
    this.imageUploadingState.set(false);
    this.imageSendingState.set(false);
    this.releaseSelectedImage(true);
  }

  private clearTimelineState(): void {
    this.messagesState.set([]);
    this.loadingState.set(false);
    this.loadingOlderState.set(false);
    this.sendingState.set(false);
    this.loadErrorState.set(null);
    this.sendErrorState.set(null);
    this.imageErrorState.set(null);
    this.replyTargetState.set(null);
    this.clearEditState();
    this.clearDeleteState();
    this.cleanupWarningState.set(null);
    this.nextCursorState.set(null);
    this.hasMoreState.set(false);
  }

  private releaseSelectedImage(cleanup: boolean): void {
    const selection = this.selectedImageState();
    this.selectedImageState.set(null);
    if (selection) {
      if (cleanup && selection.uploadedAsset) {
        this.cleanupUploadedAsset(selection.uploadedAsset.id);
      }
      this.objectUrls.revoke(selection.previewUrl);
    }
  }

  private cleanupUploadedAsset(assetId: string): void {
    const normalizedAssetId = normalizeConversationId(assetId);
    if (!normalizedAssetId || this.cleanupOperations.has(normalizedAssetId)) return;
    this.cleanupOperations.add(normalizedAssetId);
    void firstValueFrom(this.messagesApi.deleteUnattachedImage(normalizedAssetId))
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 404) return;
        if (error instanceof ApiError && error.status === 409) {
          this.listResyncCommands.next();
          if (this.activeConversationIdState()) this.selectedResyncCommands.next();
          return;
        }
        this.cleanupWarningState.set(
          toFeatureError(error, 'The unused image could not be cleaned up automatically.'),
        );
      })
      .finally(() => this.cleanupOperations.delete(normalizedAssetId));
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

function isAmbiguousSendError(error: unknown): boolean {
  return (
    !(error instanceof ApiError) ||
    error.category === 'network' ||
    error.category === 'unavailable' ||
    error.category === 'server' ||
    (error.status !== null && error.status >= 500)
  );
}

function toSendFeatureError(error: unknown): MessagesFeatureError {
  if (error instanceof ApiError && error.status === 409) {
    return {
      message:
        'This retry identity conflicts with another message. Review the draft before sending again.',
      category: 'conflict',
      status: 409,
    };
  }
  return toFeatureError(error, 'The message could not be sent.');
}

function toMessageActionError(error: unknown, fallbackMessage: string): MessagesFeatureError {
  if (error instanceof ApiError && error.status === 409) {
    return {
      message: 'The message changed before this action completed. Refresh and try again.',
      category: 'conflict',
      status: 409,
    };
  }
  return toFeatureError(error, fallbackMessage);
}
