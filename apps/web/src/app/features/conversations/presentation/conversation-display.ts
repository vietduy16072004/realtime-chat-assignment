import {
  ConversationLastMessage,
  ConversationSummary,
} from '../models/conversation.models';

type ConversationDisplaySource = Pick<
  ConversationSummary,
  'type' | 'title' | 'activeMembers'
>;

export function conversationDisplayTitle(
  conversation: ConversationDisplaySource,
  currentUserId: string | null,
): string {
  if (conversation.type === 'Group') {
    return conversation.title?.trim() || 'Group conversation';
  }

  return (
    conversation.activeMembers.find((member) => member.userId !== currentUserId)?.username.trim() ||
    'Direct conversation'
  );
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
