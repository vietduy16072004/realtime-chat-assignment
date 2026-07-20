export type KnownMessageType = 'Text' | 'Image' | 'System';

export interface MessageSender {
  readonly userId: string;
  readonly username: string;
  readonly email: string;
  readonly isAiAssistant?: boolean;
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
  readonly mediaOrigin?: 'UserUpload' | 'AiGenerated' | string;
  readonly isAiGenerated?: boolean;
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

export interface MediaAssetResponse {
  readonly id: string;
  readonly originalFileName: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly width: number;
  readonly height: number;
  readonly createdAt: string;
  readonly contentUrl: string;
  readonly isAttached: boolean;
  readonly mediaOrigin?: 'UserUpload' | 'AiGenerated' | string;
  readonly isAiGenerated?: boolean;
}

export interface GenerateAiImageRequest {
  readonly prompt: string;
}

export type AiImageConnectionStatus =
  | 'disabled'
  | 'notConfigured'
  | 'connected'
  | 'invalidCredential'
  | 'rateLimited'
  | 'providerUnavailable';

export type AiImageModelStatus = 'unknown' | 'available' | 'unavailable';

export type AiImageGenerationStatus =
  | 'notVerified'
  | 'available'
  | 'quotaUnavailable'
  | 'verificationRequired'
  | 'rateLimited'
  | 'providerUnavailable';

export interface AiImageStatusResponse {
  readonly enabled: boolean;
  readonly configured: boolean;
  readonly provider: string;
  readonly configuredModel: string;
  readonly connectionStatus: AiImageConnectionStatus;
  readonly modelStatus: AiImageModelStatus;
  readonly generationStatus: AiImageGenerationStatus;
  readonly message: string;
}

export interface SendImageMessageRequest {
  readonly clientMessageId: string;
  readonly mediaAssetId: string;
  readonly caption: string | null;
  readonly replyToMessageId: string | null;
}

export interface EditTextMessageRequest {
  readonly text: string;
}

export function isKnownMessageType(value: string): value is KnownMessageType {
  return value === 'Text' || value === 'Image' || value === 'System';
}
