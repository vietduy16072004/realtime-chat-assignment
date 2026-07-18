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

  @Output() readonly retry = new EventEmitter<void>();
  @Output() readonly loadOlder = new EventEmitter<void>();
  @Output() readonly retryConnection = new EventEmitter<void>();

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

  messageText(message: ConversationMessage): string {
    if (message.isDeleted) {
      return 'Message deleted';
    }
    if (message.type !== 'Text') {
      return 'Unsupported message type';
    }
    return message.text ?? '';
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
