import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';

import { ConversationsFeatureError } from '../../data-access/conversations.facade';
import { ConversationSummary } from '../../models/conversation.models';
import { ConversationListItem } from '../conversation-list-item/conversation-list-item';

@Component({
  selector: 'app-conversation-list',
  imports: [ConversationListItem],
  templateUrl: './conversation-list.html',
  styleUrl: './conversation-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConversationList {
  @Input({ required: true }) conversations: readonly ConversationSummary[] = [];
  @Input({ required: true }) currentUserId: string | null = null;
  @Input() selectedConversationId: string | null = null;
  @Input() loading = false;
  @Input() error: ConversationsFeatureError | null = null;
  @Output() readonly newChat = new EventEmitter<void>();
  @Output() readonly newGroup = new EventEmitter<void>();
  @Output() readonly retry = new EventEmitter<void>();
  @Output() readonly selectedConversation = new EventEmitter<string>();
}
