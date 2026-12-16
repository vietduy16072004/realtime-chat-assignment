import {
  ConversationLastMessage,
  ConversationMemberRole,
  ConversationSummary,
} from '../models/conversation.models';
import {
  conversationDisplayTitle,
  conversationLastMessagePreview,
  formatConversationTimestamp,
  getConversationMemberCount,
  getConversationMemberRoleLabel,
  getCurrentUserConversationRole,
  getDisplayedConversationMembers,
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

  it('recognizes the current user despite GUID casing and whitespace', () => {
    const id = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    const direct = {
      ...conversation,
      activeMembers: [
        { ...conversation.activeMembers[0], userId: id },
        conversation.activeMembers[1],
      ],
    };
    expect(conversationDisplayTitle(direct, ' ' + id.toUpperCase() + ' ')).toBe('peer-user');
  });

  it('uses a persisted group title and a safe group fallback', () => {
    expect(conversationDisplayTitle({ ...conversation, type: 'Group', title: '  Team  ' }, currentUserId)).toBe(
      'Team',
    );
    expect(conversationDisplayTitle({ ...conversation, type: 'Group', title: null }, currentUserId)).toBe(
      'Group conversation',
    );
    expect(conversationDisplayTitle({ ...conversation, type: 'Group', title: '   ' }, currentUserId)).toBe(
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

  it('counts only members present in the active-members transport collection', () => {
    expect(getConversationMemberCount(conversation)).toBe(2);
    expect(getConversationMemberCount({ activeMembers: [] })).toBe(0);
  });

  it('maps supported roles and fails unknown runtime roles closed to Member', () => {
    expect(getConversationMemberRoleLabel('Owner')).toBe('Owner');
    expect(getConversationMemberRoleLabel('Member')).toBe('Member');
    expect(getConversationMemberRoleLabel('Administrator')).toBe('Member');
    expect(getConversationMemberRoleLabel(null)).toBe('Member');
  });

  it('finds the current-user role by canonical GUID identity and handles absence safely', () => {
    const uppercaseCurrentUserId = currentUserId.toUpperCase();
    expect(getCurrentUserConversationRole(conversation, uppercaseCurrentUserId)).toBe('Member');
    expect(getCurrentUserConversationRole(conversation, peerUserId)).toBe('Member');
    expect(
      getCurrentUserConversationRole(
        {
          activeMembers: [
            {
              ...conversation.activeMembers[0],
              role: 'Unexpected' as ConversationMemberRole,
            },
          ],
        },
        currentUserId,
      ),
    ).toBe('Member');
    expect(
      getCurrentUserConversationRole(
        conversation,
        '00000000-0000-0000-0000-000000000099',
      ),
    ).toBeNull();
    expect(getCurrentUserConversationRole(conversation, null)).toBeNull();
  });

  it('orders a copied member collection as Owner, current user, then stable server order', () => {
    const owner = {
      ...conversation.activeMembers[1],
      userId: '00000000-0000-0000-0000-000000000010',
      username: 'owner',
      role: 'Owner' as const,
    };
    const otherMember = {
      ...conversation.activeMembers[1],
      userId: '00000000-0000-0000-0000-000000000011',
      username: 'other-member',
    };
    const transportMembers = [otherMember, conversation.activeMembers[0], owner, conversation.activeMembers[1]];
    const originalOrder = [...transportMembers];

    const displayed = getDisplayedConversationMembers(
      { activeMembers: transportMembers },
      currentUserId.toUpperCase(),
    );

    expect(displayed.map((member) => member.username)).toEqual([
      'owner',
      'current-user',
      'other-member',
      'peer-user',
    ]);
    expect(transportMembers).toEqual(originalOrder);
    expect(displayed).not.toBe(transportMembers);
  });
});
