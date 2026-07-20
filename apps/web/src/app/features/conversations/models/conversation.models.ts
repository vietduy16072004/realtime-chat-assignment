export type ConversationType = 'Direct' | 'Group';

export type ConversationMemberRole = 'Owner' | 'Member';

export type MessageType = 'Text' | 'Image' | 'System';

export interface ConversationMember {
  readonly userId: string;
  readonly username: string;
  readonly email: string;
  readonly role: ConversationMemberRole;
  readonly joinedAt: string;
  readonly isAiAssistant?: boolean;
}

export interface ConversationLastMessage {
  readonly id: string;
  readonly senderId: string;
  readonly senderUsername: string;
  readonly type: MessageType;
  readonly text: string | null;
  readonly createdAt: string;
  readonly isDeleted: boolean;
  readonly isAiAssistant?: boolean;
}

export interface ConversationSummary {
  readonly id: string;
  readonly type: ConversationType;
  readonly title: string | null;
  readonly createdAt: string;
  readonly lastMessageAt: string | null;
  readonly currentUserRole: ConversationMemberRole;
  readonly activeMembers: readonly ConversationMember[];
  readonly lastMessage: ConversationLastMessage | null;
  readonly unreadCount: number;
}

export interface ConversationDetail {
  readonly id: string;
  readonly type: ConversationType;
  readonly title: string | null;
  readonly createdAt: string;
  readonly lastMessageAt: string | null;
  readonly currentUserRole: ConversationMemberRole;
  readonly activeMembers: readonly ConversationMember[];
}

export interface CreateDirectConversationRequest {
  readonly otherUserId: string;
}

export interface CreateGroupConversationRequest {
  readonly title: string;
  readonly memberUserIds: readonly string[];
}

export interface UpdateGroupTitleRequest {
  readonly title: string;
}

export interface AddGroupMemberRequest {
  readonly userId: string;
}

export interface TransferGroupOwnershipRequest {
  readonly newOwnerUserId: string;
}
