import 'dart:typed_data';

enum ConversationType { direct, group }

enum ConversationRole { owner, member }

enum MessageType { text, image, system, unknown }

enum AiImageConnectionStatus {
  disabled,
  notConfigured,
  connected,
  invalidCredential,
  rateLimited,
  providerUnavailable,
}

enum AiImageModelStatus { unknown, available, unavailable }

enum AiImageGenerationStatus {
  notVerified,
  available,
  quotaUnavailable,
  verificationRequired,
  rateLimited,
  providerUnavailable,
}

final class AiImageStatus {
  const AiImageStatus({
    required this.enabled,
    required this.configured,
    required this.provider,
    required this.configuredModel,
    required this.connectionStatus,
    required this.modelStatus,
    required this.generationStatus,
  });

  final bool enabled;
  final bool configured;
  final String provider;
  final String configuredModel;
  final AiImageConnectionStatus connectionStatus;
  final AiImageModelStatus modelStatus;
  final AiImageGenerationStatus generationStatus;

  AiImageStatus copyWith({AiImageGenerationStatus? generationStatus}) =>
      AiImageStatus(
        enabled: enabled,
        configured: configured,
        provider: provider,
        configuredModel: configuredModel,
        connectionStatus: connectionStatus,
        modelStatus: modelStatus,
        generationStatus: generationStatus ?? this.generationStatus,
      );
}

final class UserSearchResult {
  const UserSearchResult({
    required this.id,
    required this.username,
    required this.email,
  });
  final String id;
  final String username;
  final String email;
}

final class ConversationMember {
  const ConversationMember({
    required this.userId,
    required this.username,
    required this.email,
    required this.role,
    required this.joinedAt,
    this.isAiAssistant = false,
  });
  final String userId;
  final String username;
  final String email;
  final ConversationRole role;
  final DateTime joinedAt;
  final bool isAiAssistant;
}

final class ConversationLastMessage {
  const ConversationLastMessage({
    required this.id,
    required this.senderId,
    required this.senderUsername,
    required this.type,
    required this.text,
    required this.createdAt,
    required this.isDeleted,
  });
  final String id;
  final String senderId;
  final String senderUsername;
  final MessageType type;
  final String? text;
  final DateTime createdAt;
  final bool isDeleted;
}

final class ConversationSummary {
  const ConversationSummary({
    required this.id,
    required this.type,
    required this.title,
    required this.createdAt,
    required this.lastMessageAt,
    required this.currentUserRole,
    required this.activeMembers,
    required this.lastMessage,
    required this.unreadCount,
  });
  final String id;
  final ConversationType type;
  final String? title;
  final DateTime createdAt;
  final DateTime? lastMessageAt;
  final ConversationRole currentUserRole;
  final List<ConversationMember> activeMembers;
  final ConversationLastMessage? lastMessage;
  final int unreadCount;

  bool get hasAiAssistant =>
      type == ConversationType.group &&
      activeMembers.any((member) => member.isAiAssistant);

  ConversationSummary copyWith({
    String? title,
    DateTime? lastMessageAt,
    ConversationRole? currentUserRole,
    List<ConversationMember>? activeMembers,
    ConversationLastMessage? lastMessage,
    int? unreadCount,
    bool clearLastMessage = false,
  }) => ConversationSummary(
    id: id,
    type: type,
    title: title ?? this.title,
    createdAt: createdAt,
    lastMessageAt: lastMessageAt ?? this.lastMessageAt,
    currentUserRole: currentUserRole ?? this.currentUserRole,
    activeMembers: activeMembers ?? this.activeMembers,
    lastMessage: clearLastMessage ? null : lastMessage ?? this.lastMessage,
    unreadCount: unreadCount ?? this.unreadCount,
  );

  String displayTitle(String currentUserId) {
    if (type == ConversationType.group) return title ?? 'Untitled group';
    return activeMembers
            .where((member) => member.userId != currentUserId)
            .map((member) => member.username)
            .firstOrNull ??
        'Direct conversation';
  }
}

final class ConversationDetail {
  const ConversationDetail({
    required this.id,
    required this.type,
    required this.title,
    required this.createdAt,
    required this.lastMessageAt,
    required this.currentUserRole,
    required this.activeMembers,
  });
  final String id;
  final ConversationType type;
  final String? title;
  final DateTime createdAt;
  final DateTime? lastMessageAt;
  final ConversationRole currentUserRole;
  final List<ConversationMember> activeMembers;

  bool get isOwner => currentUserRole == ConversationRole.owner;
  bool get hasAiAssistant =>
      type == ConversationType.group &&
      activeMembers.any((member) => member.isAiAssistant);

  String displayTitle(String currentUserId) {
    if (type == ConversationType.group) return title ?? 'Untitled group';
    return activeMembers
            .where((member) => member.userId != currentUserId)
            .map((member) => member.username)
            .firstOrNull ??
        'Direct conversation';
  }
}

final class MessageSender {
  const MessageSender({
    required this.userId,
    required this.username,
    required this.email,
    this.isAiAssistant = false,
  });
  final String userId;
  final String username;
  final String email;
  final bool isAiAssistant;
}

final class MessageReceiptSummary {
  const MessageReceiptSummary({
    required this.recipientCount,
    required this.deliveredCount,
    required this.readCount,
  });
  final int recipientCount;
  final int deliveredCount;
  final int readCount;
}

final class ReplyMessagePreview {
  const ReplyMessagePreview({
    required this.id,
    required this.senderId,
    required this.senderUsername,
    required this.text,
    required this.isDeleted,
    required this.type,
  });
  final String id;
  final String senderId;
  final String senderUsername;
  final String? text;
  final bool isDeleted;
  final MessageType type;
}

final class MessageMedia {
  const MessageMedia({
    required this.id,
    required this.originalFileName,
    required this.contentType,
    required this.sizeBytes,
    required this.width,
    required this.height,
    required this.contentUrl,
    this.mediaOrigin = 'UserUpload',
    this.isAiGenerated = false,
  });
  final String id;
  final String originalFileName;
  final String contentType;
  final int sizeBytes;
  final int width;
  final int height;
  final String contentUrl;
  final String mediaOrigin;
  final bool isAiGenerated;
}

final class ChatMessage {
  const ChatMessage({
    required this.id,
    required this.conversationId,
    required this.clientMessageId,
    required this.type,
    required this.sender,
    required this.text,
    required this.replyTo,
    required this.createdAt,
    required this.editedAt,
    required this.deletedAt,
    required this.isDeleted,
    required this.receiptSummary,
    required this.media,
  });
  final String id;
  final String conversationId;
  final String clientMessageId;
  final MessageType type;
  final MessageSender sender;
  final String? text;
  final ReplyMessagePreview? replyTo;
  final DateTime createdAt;
  final DateTime? editedAt;
  final DateTime? deletedAt;
  final bool isDeleted;
  final MessageReceiptSummary receiptSummary;
  final MessageMedia? media;

  ConversationLastMessage toLastMessage() => ConversationLastMessage(
    id: id,
    senderId: sender.userId,
    senderUsername: sender.username,
    type: type,
    text: text,
    createdAt: createdAt,
    isDeleted: isDeleted,
  );
}

final class MessagePage {
  const MessagePage({
    required this.items,
    required this.nextCursor,
    required this.hasMore,
  });
  final List<ChatMessage> items;
  final String? nextCursor;
  final bool hasMore;
}

final class MediaAsset {
  const MediaAsset({
    required this.id,
    required this.originalFileName,
    required this.contentType,
    required this.sizeBytes,
    required this.width,
    required this.height,
    required this.createdAt,
    required this.contentUrl,
    required this.isAttached,
    this.mediaOrigin = 'UserUpload',
    this.isAiGenerated = false,
  });
  final String id;
  final String originalFileName;
  final String contentType;
  final int sizeBytes;
  final int width;
  final int height;
  final DateTime createdAt;
  final String contentUrl;
  final bool isAttached;
  final String mediaOrigin;
  final bool isAiGenerated;
}

final class SelectedImage {
  const SelectedImage({
    required this.name,
    required this.contentType,
    required this.bytes,
  });
  final String name;
  final String contentType;
  final Uint8List bytes;
}

final class FailedTextSend {
  const FailedTextSend({
    required this.conversationId,
    required this.clientMessageId,
    required this.text,
    required this.replyToMessageId,
  });
  final String conversationId;
  final String clientMessageId;
  final String text;
  final String? replyToMessageId;
}
