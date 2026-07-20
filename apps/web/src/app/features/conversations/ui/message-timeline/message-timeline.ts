import {
  AfterViewChecked,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  Output,
  ViewChild,
} from '@angular/core';

import { MessagesFeatureError } from '../../data-access/conversation-messages.facade';
import { normalizeConversationId } from '../../models/conversation-id';
import { ConversationMessage } from '../../models/message.models';
import { RealtimeConnectionState } from '../../realtime/chat-realtime.service';
import { MessageImage } from '../message-image/message-image';

@Component({
  selector: 'app-message-timeline',
  imports: [MessageImage],
  templateUrl: './message-timeline.html',
  styleUrl: './message-timeline.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageTimeline implements AfterViewChecked {
  @ViewChild('scrollContainer') private scrollContainer?: ElementRef<HTMLDivElement>;

  @Input() activeConversationId: string | null = null;
  @Input() messages: readonly ConversationMessage[] = [];
  @Input() currentUserId: string | null = null;
  @Input() loading = false;
  @Input() loadingOlder = false;
  @Input() hasMore = false;
  @Input() error: MessagesFeatureError | null = null;
  @Input() connectionState: RealtimeConnectionState = 'disconnected';
  @Input() integrated = false;
  @Input() editingMessage: ConversationMessage | null = null;
  @Input() editDraft = '';
  @Input() editLoading = false;
  @Input() editError: MessagesFeatureError | null = null;
  @Input() deleteTarget: ConversationMessage | null = null;
  @Input() deleteLoading = false;
  @Input() deleteError: MessagesFeatureError | null = null;

  @Output() readonly retry = new EventEmitter<void>();
  @Output() readonly loadOlder = new EventEmitter<void>();
  @Output() readonly retryConnection = new EventEmitter<void>();
  @Output() readonly replyRequested = new EventEmitter<ConversationMessage>();
  @Output() readonly editRequested = new EventEmitter<ConversationMessage>();
  @Output() readonly editDraftChanged = new EventEmitter<string>();
  @Output() readonly editSubmitted = new EventEmitter<void>();
  @Output() readonly editCancelled = new EventEmitter<void>();
  @Output() readonly deleteRequested = new EventEmitter<ConversationMessage>();
  @Output() readonly deleteConfirmed = new EventEmitter<void>();
  @Output() readonly deleteCancelled = new EventEmitter<void>();

  private renderedConversationId: string | null = null;
  private renderedNewestMessageId: string | null = null;

  ngAfterViewChecked(): void {
    const newestMessageId = this.messages.at(-1)?.id ?? null;
    const conversationChanged = this.activeConversationId !== this.renderedConversationId;
    const newestMessageChanged = newestMessageId !== this.renderedNewestMessageId;

    this.renderedConversationId = this.activeConversationId;
    this.renderedNewestMessageId = newestMessageId;

    if (
      this.activeConversationId !== null &&
      newestMessageId !== null &&
      (conversationChanged || newestMessageChanged)
    ) {
      this.scrollToNewestMessage();
    }
  }

  isOwnMessage(message: ConversationMessage): boolean {
    const senderId = normalizeConversationId(message.sender.userId);
    const currentUserId = this.currentUserId ? normalizeConversationId(this.currentUserId) : null;
    return senderId !== null && senderId === currentUserId;
  }

  senderLabel(message: ConversationMessage): string {
    if (this.isOwnMessage(message)) {
      return 'You';
    }
    return message.sender.username.trim() || message.sender.email.trim() || 'Unknown sender';
  }

  isAiAssistantMessage(message: ConversationMessage): boolean {
    return message.sender.isAiAssistant === true;
  }

  messageText(message: ConversationMessage): string {
    if (message.isDeleted) {
      return 'Message deleted';
    }
    if (message.type !== 'Text') {
      return 'Unsupported message type';
    }
    return message.text ?? '';
  }

  canEdit(message: ConversationMessage): boolean {
    return this.isOwnMessage(message) && message.type === 'Text' && !message.isDeleted;
  }

  canDelete(message: ConversationMessage): boolean {
    return this.isOwnMessage(message) &&
      (message.type === 'Text' || message.type === 'Image') &&
      !message.isDeleted;
  }

  isEditing(message: ConversationMessage): boolean {
    return normalizeConversationId(this.editingMessage?.id ?? '') === normalizeConversationId(message.id);
  }

  receiptLabel(message: ConversationMessage): string {
    const { recipientCount, deliveredCount, readCount } = message.receiptSummary;
    if (readCount > 0) return recipientCount <= 1 ? 'Read' : `Read by ${readCount} of ${recipientCount}`;
    if (deliveredCount > 0) {
      return recipientCount <= 1 ? 'Delivered' : `Delivered to ${deliveredCount} of ${recipientCount}`;
    }
    return 'Sent';
  }

  replyPreviewLabel(message: ConversationMessage): string {
    const reply = message.replyTo;
    if (!reply) return '';
    if (reply.isDeleted) return `${reply.senderUsername}: Message deleted`;
    if (reply.type === 'Image') return `${reply.senderUsername}: Photo${reply.text ? ` — ${reply.text}` : ''}`;
    return `${reply.senderUsername}: ${reply.text ?? 'Message'}`;
  }

  onEditInput(event: Event): void {
    this.editDraftChanged.emit((event.target as HTMLTextAreaElement).value);
  }

  onEditKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) {
      return;
    }

    event.preventDefault();
    if (!this.editLoading && this.editDraft.trim()) {
      this.editSubmitted.emit();
    }
  }

  timestampLabel(value: string): string {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? 'Unknown time'
      : new Intl.DateTimeFormat(undefined, {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(date);
  }

  private scrollToNewestMessage(): void {
    const container = this.scrollContainer?.nativeElement;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }
}
