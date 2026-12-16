import {
  ConversationMember,
  ConversationMemberRole,
  ConversationLastMessage,
  ConversationSummary,
} from '../models/conversation.models';
import { normalizeConversationId } from '../models/conversation-id';

type ConversationDisplaySource = Pick<
  ConversationSummary,
  'type' | 'title' | 'activeMembers'
>;

type ConversationMembersSource = Pick<ConversationSummary, 'activeMembers'>;

export type ConversationMemberRoleLabel = 'Owner' | 'Member';

export function conversationDisplayTitle(
  conversation: ConversationDisplaySource,
  currentUserId: string | null,
): string {
  if (conversation.type === 'Group') {
    return conversation.title?.trim() || 'Group conversation';
  }

  const currentId = normalizeUserId(currentUserId);
  const peer = conversation.activeMembers.find((member) =>
    currentId === null ? member.userId !== currentUserId : normalizeUserId(member.userId) !== currentId,
  );
  return peer?.username.trim() || 'Direct conversation';
}

export function conversationLastMessagePreview(
  message: ConversationLastMessage | null,
): string {
  if (message === null) {
    return 'No messages yet';
  }

  if (message.isDeleted) {
    return 'Message deleted';
  }

  if (message.type === 'Image') {
    return 'Photo';
  }

  const text = message.text?.trim();
  if (message.type === 'System') {
    return text || 'System message';
  }

  return text || 'Message';
}

export function formatConversationTimestamp(
  value: string | null,
  locale = 'en-US',
): string {
  if (value === null) {
    return '';
  }

  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) {
    return '';
  }

  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(timestamp);
}

export function shouldShowUnreadBadge(unreadCount: number): boolean {
  return unreadCount > 0;
}

export function getConversationMemberCount(conversation: ConversationMembersSource): number {
  return conversation.activeMembers.length;
}

export function getConversationMemberRoleLabel(role: unknown): ConversationMemberRoleLabel {
  return role === 'Owner' ? 'Owner' : 'Member';
}

export function getCurrentUserConversationRole(
  conversation: ConversationMembersSource,
  currentUserId: string | null,
): ConversationMemberRoleLabel | null {
  const normalizedCurrentUserId = normalizeUserId(currentUserId);
  if (normalizedCurrentUserId === null) {
    return null;
  }

  const currentMember = conversation.activeMembers.find(
    (member) => normalizeUserId(member.userId) === normalizedCurrentUserId,
  );
  return currentMember === undefined
    ? null
    : getConversationMemberRoleLabel(currentMember.role);
}

export function getDisplayedConversationMembers(
  conversation: ConversationMembersSource,
  currentUserId: string | null,
): readonly ConversationMember[] {
  const normalizedCurrentUserId = normalizeUserId(currentUserId);

  return conversation.activeMembers
    .map((member, serverIndex) => ({ member, serverIndex }))
    .sort((left, right) => {
      const priorityDifference =
        memberDisplayPriority(left.member, normalizedCurrentUserId) -
        memberDisplayPriority(right.member, normalizedCurrentUserId);
      return priorityDifference || left.serverIndex - right.serverIndex;
    })
    .map(({ member }) => member);
}

function memberDisplayPriority(
  member: ConversationMember,
  normalizedCurrentUserId: string | null,
): number {
  if (getConversationMemberRoleLabel(member.role) === 'Owner') {
    return 0;
  }

  return normalizedCurrentUserId !== null &&
    normalizeUserId(member.userId) === normalizedCurrentUserId
    ? 1
    : 2;
}

function normalizeUserId(userId: string | null): string | null {
  return userId === null ? null : normalizeConversationId(userId);
}
