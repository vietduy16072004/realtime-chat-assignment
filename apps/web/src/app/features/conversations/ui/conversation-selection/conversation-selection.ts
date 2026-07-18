import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';

import { ConversationsFeatureError } from '../../data-access/conversations.facade';
import { ConversationSummary } from '../../models/conversation.models';
import { conversationDisplayTitle } from '../../presentation/conversation-display';

@Component({
  selector: 'app-conversation-selection',
  templateUrl: './conversation-selection.html',
  styleUrl: './conversation-selection.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConversationSelection {
  @Input() selectedConversationId: string | null = null;
  @Input() conversation: ConversationSummary | null = null;
  @Input() currentUserId: string | null = null;
  @Input() loading = false;
  @Input() error: ConversationsFeatureError | null = null;
  @Output() readonly retry = new EventEmitter<void>();
  @Output() readonly newChat = new EventEmitter<void>();

  title(): string {
    return this.conversation
      ? conversationDisplayTitle(this.conversation, this.currentUserId)
      : 'Conversation';
  }
}
