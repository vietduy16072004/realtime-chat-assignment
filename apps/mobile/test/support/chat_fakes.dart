import 'dart:async';
import 'dart:typed_data';

import 'package:realtime_chat_mobile/core/realtime/chat_realtime.dart';
import 'package:realtime_chat_mobile/features/conversations/domain/chat_models.dart';
import 'package:realtime_chat_mobile/features/conversations/domain/chat_repository.dart';

const userId = '11111111-1111-4111-8111-111111111111';
const otherId = '22222222-2222-4222-8222-222222222222';
const thirdId = '77777777-7777-4777-8777-777777777777';
const conversationId = '33333333-3333-4333-8333-333333333333';
const messageId = '44444444-4444-4444-8444-444444444444';
const mediaId = '55555555-5555-4555-8555-555555555555';
const sentMessageId = '99999999-9999-4999-8999-999999999999';

final createdAt = DateTime.utc(2026, 7, 19, 12);

ConversationMember member(
  String id,
  String name, {
  ConversationRole role = ConversationRole.member,
  bool isAiAssistant = false,
}) => ConversationMember(
  userId: id,
  username: name,
  email: '$name@example.test',
  role: role,
  joinedAt: createdAt,
  isAiAssistant: isAiAssistant,
);

ConversationDetail detail({
  String id = conversationId,
  bool owner = true,
  String title = 'Team',
  List<ConversationMember>? members,
}) => ConversationDetail(
  id: id,
  type: ConversationType.group,
  title: title,
  createdAt: createdAt,
  lastMessageAt: createdAt,
  currentUserRole: owner ? ConversationRole.owner : ConversationRole.member,
  activeMembers:
      members ??
      [
        member(
          userId,
          'alice',
          role: owner ? ConversationRole.owner : ConversationRole.member,
        ),
        member(
          otherId,
          'bob',
          role: owner ? ConversationRole.member : ConversationRole.owner,
        ),
      ],
);

ConversationSummary summary({
  String id = conversationId,
  String title = 'Team',
  DateTime? lastMessageAt,
  ConversationLastMessage? lastMessage,
  int unreadCount = 0,
  List<ConversationMember>? members,
}) => ConversationSummary(
  id: id,
  type: ConversationType.group,
  title: title,
  createdAt: createdAt,
  lastMessageAt: lastMessageAt ?? createdAt,
  currentUserRole: ConversationRole.owner,
  activeMembers: members ?? detail().activeMembers,
  lastMessage: lastMessage,
  unreadCount: unreadCount,
);

ChatMessage message({
  String id = messageId,
  String senderId = otherId,
  MessageType type = MessageType.text,
  MessageMedia? media,
  String? text,
  ReplyMessagePreview? replyTo,
  bool deleted = false,
  DateTime? editedAt,
  String conversation = conversationId,
  DateTime? timestamp,
  bool isAiAssistant = false,
}) => ChatMessage(
  id: id,
  conversationId: conversation,
  clientMessageId: '66666666-6666-4666-8666-666666666666',
  type: type,
  sender: MessageSender(
    userId: senderId,
    username: senderId == userId ? 'alice' : 'bob',
    email: 'user@example.test',
    isAiAssistant: isAiAssistant,
  ),
  text: deleted
      ? null
      : text ?? (type == MessageType.image ? 'caption' : 'hello'),
  replyTo: replyTo,
  createdAt: timestamp ?? createdAt,
  editedAt: editedAt,
  deletedAt: deleted ? createdAt : null,
  isDeleted: deleted,
  receiptSummary: const MessageReceiptSummary(
    recipientCount: 1,
    deliveredCount: 0,
    readCount: 0,
  ),
  media: media,
);

final class FakeChatRepository implements ChatRepository {
  List<ConversationSummary> conversations = [summary()];
  ConversationDetail conversation = detail();
  MessagePage page = MessagePage(
    items: [message()],
    nextCursor: null,
    hasMore: false,
  );
  List<UserSearchResult> users = const [
    UserSearchResult(id: otherId, username: 'bob', email: 'bob@example.test'),
  ];
  Object? sendTextError;
  Object? sendImageError;
  Object? generateAiError;
  Object? renameError;
  Object? addMemberError;
  Object? editError;
  Object? deleteError;
  String? lastClientMessageId;
  String? lastReplyId;
  int listCalls = 0;
  int detailCalls = 0;
  int messageCalls = 0;
  int readCalls = 0;
  int cleanupCalls = 0;
  int aiGenerationCalls = 0;
  int aiStatusCalls = 0;
  AiImageStatus aiStatus = const AiImageStatus(
    enabled: true,
    configured: true,
    provider: 'OpenAI',
    configuredModel: 'gpt-image-2',
    connectionStatus: AiImageConnectionStatus.connected,
    modelStatus: AiImageModelStatus.available,
    generationStatus: AiImageGenerationStatus.notVerified,
  );
  Future<AiImageStatus>? aiStatusFuture;
  final List<String> commands = [];

  @override
  Future<List<UserSearchResult>> searchUsers(
    String query, {
    int limit = 20,
  }) async => users;
  @override
  Future<List<ConversationSummary>> listConversations() async {
    listCalls++;
    return conversations;
  }

  @override
  Future<ConversationDetail> getConversation(String id) async {
    detailCalls++;
    return conversation;
  }

  @override
  Future<ConversationDetail> createDirect(String id) async {
    commands.add('direct:$id');
    return conversation;
  }

  @override
  Future<ConversationDetail> createGroup(String title, List<String> ids) async {
    commands.add('group:$title:${ids.join(',')}');
    return conversation;
  }

  @override
  Future<ConversationDetail> renameGroup(String id, String title) async {
    if (renameError != null) throw renameError!;
    commands.add('rename:$title');
    conversation = detail(
      title: title,
      owner: conversation.isOwner,
      members: conversation.activeMembers,
    );
    conversations = [summary(title: title)];
    return conversation;
  }

  @override
  Future<ConversationDetail> addMember(String id, String memberId) async {
    if (addMemberError != null) throw addMemberError!;
    commands.add('add:$memberId');
    final added = member(memberId, memberId == thirdId ? 'carol' : 'bob');
    conversation = detail(
      title: conversation.title ?? 'Team',
      owner: conversation.isOwner,
      members: [...conversation.activeMembers, added],
    );
    conversations = [
      ConversationSummary(
        id: conversation.id,
        type: conversation.type,
        title: conversation.title,
        createdAt: conversation.createdAt,
        lastMessageAt: conversation.lastMessageAt,
        currentUserRole: conversation.currentUserRole,
        activeMembers: conversation.activeMembers,
        lastMessage: null,
        unreadCount: 0,
      ),
    ];
    return conversation;
  }

  @override
  Future<void> removeMember(String id, String memberId) async {
    commands.add('remove:$memberId');
  }

  @override
  Future<void> transferOwnership(String id, String memberId) async {
    commands.add('transfer:$memberId');
  }

  @override
  Future<void> leaveGroup(String id) async {
    commands.add('leave');
  }

  @override
  Future<MessagePage> loadMessages(
    String id, {
    String? cursor,
    int limit = 50,
  }) async {
    messageCalls++;
    return page;
  }

  @override
  Future<ChatMessage> sendText(
    String id,
    String clientMessageId,
    String text, {
    String? replyToMessageId,
  }) async {
    lastClientMessageId = clientMessageId;
    lastReplyId = replyToMessageId;
    final error = sendTextError;
    if (error != null) throw error;
    final target = replyToMessageId == null
        ? null
        : page.items.where((item) => item.id == replyToMessageId).firstOrNull;
    return message(
      id: sentMessageId,
      senderId: userId,
      text: text,
      replyTo: target == null
          ? null
          : ReplyMessagePreview(
              id: target.id,
              senderId: target.sender.userId,
              senderUsername: target.sender.username,
              text: target.text,
              isDeleted: target.isDeleted,
              type: target.type,
            ),
    );
  }

  @override
  Future<ChatMessage> sendImage(
    String id,
    String clientMessageId,
    String mediaAssetId, {
    String? caption,
    String? replyToMessageId,
  }) async {
    final error = sendImageError;
    if (error != null) throw error;
    return message(
      id: sentMessageId,
      senderId: userId,
      type: MessageType.image,
      media: const MessageMedia(
        id: mediaId,
        originalFileName: 'photo.png',
        contentType: 'image/png',
        sizeBytes: 8,
        width: 1,
        height: 1,
        contentUrl: '/api/media/images/$mediaId/content',
      ),
    );
  }

  @override
  Future<ChatMessage> editText(String id, String targetId, String text) async {
    if (editError != null) throw editError!;
    commands.add('edit:$text');
    final existing = page.items.firstWhere((item) => item.id == targetId);
    final updated = message(
      id: targetId,
      senderId: existing.sender.userId,
      text: text,
      editedAt: createdAt.add(const Duration(minutes: 1)),
    );
    page = MessagePage(items: [updated], nextCursor: null, hasMore: false);
    return updated;
  }

  @override
  Future<void> deleteMessage(String id, String targetId) async {
    if (deleteError != null) throw deleteError!;
    commands.add('delete:$targetId');
    final existing = page.items.firstWhere((item) => item.id == targetId);
    page = MessagePage(
      items: [
        message(
          id: existing.id,
          senderId: existing.sender.userId,
          type: existing.type,
          deleted: true,
        ),
      ],
      nextCursor: null,
      hasMore: false,
    );
  }

  @override
  Future<void> markDelivered(String id, String targetId) async {}
  @override
  Future<void> markRead(String id, String targetId) async {
    readCalls++;
  }

  @override
  Future<MediaAsset> uploadImage(SelectedImage image) async => MediaAsset(
    id: mediaId,
    originalFileName: image.name,
    contentType: image.contentType,
    sizeBytes: image.bytes.length,
    width: 1,
    height: 1,
    createdAt: createdAt,
    contentUrl: '/api/media/images/$mediaId/content',
    isAttached: false,
  );
  @override
  Future<MediaAsset> generateAiImage(String prompt) async {
    if (generateAiError case final error?) throw error;
    aiGenerationCalls++;
    final generatedId = aiGenerationCalls == 1
        ? mediaId
        : '88888888-8888-4888-8888-888888888888';
    return MediaAsset(
      id: generatedId,
      originalFileName: 'ai-generated.png',
      contentType: 'image/png',
      sizeBytes: 8,
      width: 1,
      height: 1,
      createdAt: createdAt,
      contentUrl: '/api/media/images/$mediaId/content',
      isAttached: false,
      mediaOrigin: 'AiGenerated',
      isAiGenerated: true,
    );
  }

  @override
  Future<AiImageStatus> getAiImageStatus() async {
    aiStatusCalls++;
    return aiStatusFuture == null ? aiStatus : await aiStatusFuture!;
  }

  @override
  Future<Uint8List> loadImage(String id) async =>
      Uint8List.fromList(const [1, 2, 3]);
  @override
  Future<void> deleteUnattachedImage(String id) async {
    cleanupCalls++;
  }
}

final class FakeRealtime implements ChatRealtimeClient {
  final eventController = StreamController<ChatRealtimeEvent>.broadcast();
  final stateController =
      StreamController<RealtimeConnectionStatus>.broadcast();
  final reconnectController = StreamController<void>.broadcast();
  @override
  Stream<ChatRealtimeEvent> get events => eventController.stream;
  @override
  Stream<RealtimeConnectionStatus> get connectionStates =>
      stateController.stream;
  @override
  Stream<void> get reconnected => reconnectController.stream;
  @override
  RealtimeConnectionStatus currentStatus =
      RealtimeConnectionStatus.disconnected;
  @override
  Future<void> connect() async {
    currentStatus = RealtimeConnectionStatus.connected;
    stateController.add(currentStatus);
  }

  @override
  Future<void> disconnect() async {
    currentStatus = RealtimeConnectionStatus.disconnected;
  }
}

final class FakePicker implements GalleryImagePicker {
  SelectedImage? selected;
  @override
  Future<SelectedImage?> pickImage() async => selected;
}
