import { ConversationLastMessage, ConversationSummary } from '../models/conversation.models';
import {
  conversationDisplayTitle,
  conversationLastMessagePreview,
  formatConversationTimestamp,
  shouldShowUnreadBadge,
} from './conversation-display';

const currentUserId = '00000000-0000-0000-0000-000000000001';
const peerUserId = '00000000-0000-0000-0000-000000000002';

const conversation: ConversationSummary = {
  id: '00000000-0000-0000-0000-000000000003',
  type: 'Direct',
  title: null,
  createdAt: '2026-07-18T00:00:00Z',
  lastMessageAt: null,
  currentUserRole: 'Member',
  activeMembers: [
    {
      userId: currentUserId,
      username: 'current-user',
      email: 'current@example.test',
      role: 'Member',
      joinedAt: '2026-07-18T00:00:00Z',
    },
    {
      userId: peerUserId,
      username: 'peer-user',
      email: 'peer@example.test',
      role: 'Member',
      joinedAt: '2026-07-18T00:00:00Z',
    },
  ],
  lastMessage: null,
  unreadCount: 0,
};

const message: ConversationLastMessage = {
  id: '00000000-0000-0000-0000-000000000004',
  senderId: peerUserId,
  senderUsername: 'peer-user',
  type: 'Text',
  text: 'Hello',
  createdAt: '2026-07-18T01:00:00Z',
  isDeleted: false,
};

describe('conversation display helpers', () => {
  it('uses the direct peer username as the title', () => {
    expect(conversationDisplayTitle(conversation, currentUserId)).toBe('peer-user');
  });

  it('uses a persisted group title and a safe group fallback', () => {
    expect(conversationDisplayTitle({ ...conversation, type: 'Group', title: 'Team' }, currentUserId)).toBe(
      'Team',
    );
    expect(conversationDisplayTitle({ ...conversation, type: 'Group', title: null }, currentUserId)).toBe(
      'Group conversation',
    );
  });

  it('uses a safe direct fallback when no peer is available', () => {
    expect(
      conversationDisplayTitle({ ...conversation, activeMembers: conversation.activeMembers.slice(0, 1) }, currentUserId),
    ).toBe('Direct conversation');
  });

  it('formats empty, deleted, image, text, and system previews', () => {
    expect(conversationLastMessagePreview(null)).toBe('No messages yet');
    expect(conversationLastMessagePreview({ ...message, isDeleted: true })).toBe('Message deleted');
    expect(conversationLastMessagePreview({ ...message, type: 'Image' })).toBe('Photo');
    expect(conversationLastMessagePreview(message)).toBe('Hello');
    expect(conversationLastMessagePreview({ ...message, text: null })).toBe('Message');
    expect(conversationLastMessagePreview({ ...message, type: 'System', text: 'Member joined' })).toBe(
      'Member joined',
    );
    expect(conversationLastMessagePreview({ ...message, type: 'System', text: null })).toBe(
      'System message',
    );
  });

  it('formats valid timestamps and safely ignores null or invalid values', () => {
    expect(formatConversationTimestamp('2026-07-18T01:00:00Z')).not.toBe('');
    expect(formatConversationTimestamp(null)).toBe('');
    expect(formatConversationTimestamp('not-a-date')).toBe('');
  });

  it('shows unread badges only for positive counts', () => {
    expect(shouldShowUnreadBadge(2)).toBe(true);
    expect(shouldShowUnreadBadge(0)).toBe(false);
    expect(shouldShowUnreadBadge(-1)).toBe(false);
  });
});
