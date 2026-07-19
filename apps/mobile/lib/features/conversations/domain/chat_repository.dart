import 'dart:typed_data';

import 'package:realtime_chat_mobile/features/conversations/domain/chat_models.dart';

abstract interface class ChatRepository {
  Future<List<UserSearchResult>> searchUsers(String query, {int limit = 20});
  Future<List<ConversationSummary>> listConversations();
  Future<ConversationDetail> getConversation(String conversationId);
  Future<ConversationDetail> createDirect(String otherUserId);
  Future<ConversationDetail> createGroup(
    String title,
    List<String> memberUserIds,
  );
  Future<ConversationDetail> renameGroup(String conversationId, String title);
  Future<ConversationDetail> addMember(String conversationId, String userId);
  Future<void> removeMember(String conversationId, String userId);
  Future<void> transferOwnership(String conversationId, String newOwnerUserId);
  Future<void> leaveGroup(String conversationId);
  Future<MessagePage> loadMessages(
    String conversationId, {
    String? cursor,
    int limit = 50,
  });
  Future<ChatMessage> sendText(
    String conversationId,
    String clientMessageId,
    String text, {
    String? replyToMessageId,
  });
  Future<ChatMessage> sendImage(
    String conversationId,
    String clientMessageId,
    String mediaAssetId, {
    String? caption,
    String? replyToMessageId,
  });
  Future<ChatMessage> editText(
    String conversationId,
    String messageId,
    String text,
  );
  Future<void> deleteMessage(String conversationId, String messageId);
  Future<void> markDelivered(String conversationId, String messageId);
  Future<void> markRead(String conversationId, String messageId);
  Future<MediaAsset> uploadImage(SelectedImage image);
  Future<MediaAsset> generateAiImage(String prompt);
  Future<AiImageStatus> getAiImageStatus();
  Future<Uint8List> loadImage(String mediaAssetId);
  Future<void> deleteUnattachedImage(String mediaAssetId);
}

abstract interface class GalleryImagePicker {
  Future<SelectedImage?> pickImage();
}
