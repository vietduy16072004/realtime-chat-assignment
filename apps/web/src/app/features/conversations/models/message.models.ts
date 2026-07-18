export type KnownMessageType = 'Text' | 'Image' | 'System';

export interface MessageSender {
  readonly userId: string;
  readonly username: string;
  readonly email: string;
}

export interface MessageReceiptSummary {
  readonly recipientCount: number;
  readonly deliveredCount: number;
  readonly readCount: number;
}

export interface ReplyMessagePreview {
  readonly id: string;
  readonly senderId: string;
  readonly senderUsername: string;
  readonly text: string | null;
  readonly isDeleted: boolean;
  readonly type: string;
}

export interface MessageMedia {
  readonly id: string;
  readonly originalFileName: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly width: number;
  readonly height: number;
  readonly contentUrl: string;
}

export interface ConversationMessage {
  readonly id: string;
  readonly conversationId: string;
  readonly clientMessageId: string;
  readonly type: string;
  readonly sender: MessageSender;
  readonly text: string | null;
  readonly replyTo: ReplyMessagePreview | null;
  readonly createdAt: string;
  readonly editedAt: string | null;
  readonly deletedAt: string | null;
  readonly isDeleted: boolean;
  readonly receiptSummary: MessageReceiptSummary;
  readonly media: MessageMedia | null;
}

export interface MessagePage {
  readonly items: readonly ConversationMessage[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

export interface SendTextMessageRequest {
  readonly clientMessageId: string;
  readonly text: string;
  readonly replyToMessageId: string | null;
}

export function isKnownMessageType(value: string): value is KnownMessageType {
  return value === 'Text' || value === 'Image' || value === 'System';
}
