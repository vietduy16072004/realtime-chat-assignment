import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, signal } from '@angular/core';

import { ConversationsFeatureError } from '../../data-access/conversations.facade';
import {
  ConversationMember,
  ConversationSummary,
} from '../../models/conversation.models';
import {
  conversationDisplayTitle,
  getConversationMemberCount,
  getConversationMemberRoleLabel,
  getCurrentUserConversationRole,
  getDisplayedConversationMembers,
} from '../../presentation/conversation-display';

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

  readonly informationOpen = signal(false);

  toggleInformation(): void {
    this.informationOpen.update((open) => !open);
  }

  closeInformation(): void {
    this.informationOpen.set(false);
  }

  title(): string {
    return this.conversation
      ? conversationDisplayTitle(this.conversation, this.currentUserId)
      : 'Conversation';
  }

  memberCountLabel(): string {
    const count = this.conversation ? getConversationMemberCount(this.conversation) : 0;
    return `${count} ${count === 1 ? 'member' : 'members'}`;
  }

  currentUserRoleLabel(): string | null {
    return this.conversation
      ? getCurrentUserConversationRole(this.conversation, this.currentUserId)
      : null;
  }

  displayedMembers(): readonly ConversationMember[] {
    if (this.conversation === null) {
      return [];
    }

    return this.conversation.type === 'Group'
      ? getDisplayedConversationMembers(this.conversation, this.currentUserId)
      : this.conversation.activeMembers;
  }

  memberRoleLabel(member: ConversationMember): string {
    return getConversationMemberRoleLabel(member.role);
  }
}
