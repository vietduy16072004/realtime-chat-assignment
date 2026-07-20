import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';

import { ConversationSummary } from '../../models/conversation.models';
import {
  conversationDisplayTitle,
  conversationLastMessagePreview,
  formatConversationTimestamp,
  shouldShowUnreadBadge,
} from '../../presentation/conversation-display';

@Component({
  selector: 'app-conversation-list-item',
  templateUrl: './conversation-list-item.html',
  styleUrl: './conversation-list-item.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConversationListItem {
  @Input({ required: true }) conversation!: ConversationSummary;
  @Input({ required: true }) currentUserId!: string | null;
  @Input() selected = false;
  @Output() readonly selectedConversation = new EventEmitter<string>();

  title(): string {
    return conversationDisplayTitle(this.conversation, this.currentUserId);
  }

  preview(): string {
    return conversationLastMessagePreview(this.conversation.lastMessage);
  }

  timestamp(): string {
    return formatConversationTimestamp(this.conversation.lastMessageAt ?? this.conversation.createdAt);
  }

  showUnreadBadge(): boolean {
    return shouldShowUnreadBadge(this.conversation.unreadCount);
  }

  hasAiAssistant(): boolean {
    return this.conversation.type === 'Group' &&
      this.conversation.activeMembers.some((member) => member.isAiAssistant === true);
  }
}
