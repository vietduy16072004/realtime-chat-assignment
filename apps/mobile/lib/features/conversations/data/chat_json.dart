import 'package:realtime_chat_mobile/features/conversations/domain/chat_models.dart';
import 'package:realtime_chat_mobile/shared/guid.dart';

UserSearchResult parseUserSearch(Object? value) {
  final json = _object(value);
  return UserSearchResult(
    id: _id(json, 'id'),
    username: _string(json, 'username'),
    email: _string(json, 'email'),
  );
}

ConversationSummary parseConversationSummary(Object? value) {
  final json = _object(value);
  return ConversationSummary(
    id: _id(json, 'id'),
    type: _conversationType(json['type']),
    title: _optionalString(json['title']),
    createdAt: _date(json, 'createdAt'),
    lastMessageAt: _optionalDate(json['lastMessageAt']),
    currentUserRole: _role(json['currentUserRole']),
    activeMembers: _list(json, 'activeMembers').map(parseMember).toList(),
    lastMessage: json['lastMessage'] == null
        ? null
        : parseLastMessage(json['lastMessage']),
    unreadCount: _nonNegativeInt(json, 'unreadCount'),
  );
}

ConversationDetail parseConversationDetail(Object? value) {
  final json = _object(value);
  return ConversationDetail(
    id: _id(json, 'id'),
    type: _conversationType(json['type']),
    title: _optionalString(json['title']),
    createdAt: _date(json, 'createdAt'),
    lastMessageAt: _optionalDate(json['lastMessageAt']),
    currentUserRole: _role(json['currentUserRole']),
    activeMembers: _list(json, 'activeMembers').map(parseMember).toList(),
  );
}

ConversationMember parseMember(Object? value) {
  final json = _object(value);
  return ConversationMember(
    userId: _id(json, 'userId'),
    username: _string(json, 'username'),
    email: _string(json, 'email'),
    role: _role(json['role']),
    joinedAt: _date(json, 'joinedAt'),
    isAiAssistant: _optionalBool(json['isAiAssistant']) ?? false,
  );
}

ConversationLastMessage parseLastMessage(Object? value) {
  final json = _object(value);
  return ConversationLastMessage(
    id: _id(json, 'id'),
    senderId: _id(json, 'senderId'),
    senderUsername: _string(json, 'senderUsername'),
    type: _messageType(json['type']),
    text: _optionalString(json['text']),
    createdAt: _date(json, 'createdAt'),
    isDeleted: _bool(json, 'isDeleted'),
  );
}

MessagePage parseMessagePage(Object? value) {
  final json = _object(value);
  return MessagePage(
    items: _list(json, 'items').map(parseMessage).toList(),
    nextCursor: _optionalString(json['nextCursor']),
    hasMore: _bool(json, 'hasMore'),
  );
}

ChatMessage parseMessage(Object? value) {
  final json = _object(value);
  final sender = _object(json['sender']);
  final receipts = _object(json['receiptSummary']);
  return ChatMessage(
    id: _id(json, 'id'),
    conversationId: _id(json, 'conversationId'),
    clientMessageId: _id(json, 'clientMessageId'),
    type: _messageType(json['type']),
    sender: MessageSender(
      userId: _id(sender, 'userId'),
      username: _string(sender, 'username'),
      email: _string(sender, 'email'),
      isAiAssistant: _optionalBool(sender['isAiAssistant']) ?? false,
    ),
    text: _optionalString(json['text']),
    replyTo: json['replyTo'] == null ? null : _parseReply(json['replyTo']),
    createdAt: _date(json, 'createdAt'),
    editedAt: _optionalDate(json['editedAt']),
    deletedAt: _optionalDate(json['deletedAt']),
    isDeleted: _bool(json, 'isDeleted'),
    receiptSummary: MessageReceiptSummary(
      recipientCount: _nonNegativeInt(receipts, 'recipientCount'),
      deliveredCount: _nonNegativeInt(receipts, 'deliveredCount'),
      readCount: _nonNegativeInt(receipts, 'readCount'),
    ),
    media: json['media'] == null ? null : _parseMedia(json['media']),
  );
}

MediaAsset parseMediaAsset(Object? value) {
  final json = _object(value);
  return MediaAsset(
    id: _id(json, 'id'),
    originalFileName: _string(json, 'originalFileName'),
    contentType: _string(json, 'contentType'),
    sizeBytes: _nonNegativeInt(json, 'sizeBytes'),
    width: _nonNegativeInt(json, 'width'),
    height: _nonNegativeInt(json, 'height'),
    createdAt: _date(json, 'createdAt'),
    contentUrl: _string(json, 'contentUrl'),
    isAttached: _bool(json, 'isAttached'),
    mediaOrigin: _optionalString(json['mediaOrigin']) ?? 'UserUpload',
    isAiGenerated: _optionalBool(json['isAiGenerated']) ?? false,
  );
}

AiImageStatus parseAiImageStatus(Object? value) {
  final json = _object(value);
  return AiImageStatus(
    enabled: _bool(json, 'enabled'),
    configured: _bool(json, 'configured'),
    provider: _string(json, 'provider'),
    configuredModel: _string(json, 'configuredModel'),
    connectionStatus: switch (_string(json, 'connectionStatus')) {
      'disabled' => AiImageConnectionStatus.disabled,
      'notConfigured' => AiImageConnectionStatus.notConfigured,
      'connected' => AiImageConnectionStatus.connected,
      'invalidCredential' => AiImageConnectionStatus.invalidCredential,
      'rateLimited' => AiImageConnectionStatus.rateLimited,
      'providerUnavailable' => AiImageConnectionStatus.providerUnavailable,
      _ => throw const FormatException('Unknown AI connection status.'),
    },
    modelStatus: switch (_string(json, 'modelStatus')) {
      'unknown' => AiImageModelStatus.unknown,
      'available' => AiImageModelStatus.available,
      'unavailable' => AiImageModelStatus.unavailable,
      _ => throw const FormatException('Unknown AI model status.'),
    },
    generationStatus: switch (_string(json, 'generationStatus')) {
      'notVerified' => AiImageGenerationStatus.notVerified,
      'available' => AiImageGenerationStatus.available,
      'quotaUnavailable' => AiImageGenerationStatus.quotaUnavailable,
      'verificationRequired' => AiImageGenerationStatus.verificationRequired,
      'rateLimited' => AiImageGenerationStatus.rateLimited,
      'providerUnavailable' => AiImageGenerationStatus.providerUnavailable,
      _ => throw const FormatException('Unknown AI generation status.'),
    },
  );
}

ReplyMessagePreview _parseReply(Object? value) {
  final json = _object(value);
  return ReplyMessagePreview(
    id: _id(json, 'id'),
    senderId: _id(json, 'senderId'),
    senderUsername: _string(json, 'senderUsername'),
    text: _optionalString(json['text']),
    isDeleted: _bool(json, 'isDeleted'),
    type: _messageType(json['type']),
  );
}

MessageMedia _parseMedia(Object? value) {
  final json = _object(value);
  return MessageMedia(
    id: _id(json, 'id'),
    originalFileName: _string(json, 'originalFileName'),
    contentType: _string(json, 'contentType'),
    sizeBytes: _nonNegativeInt(json, 'sizeBytes'),
    width: _nonNegativeInt(json, 'width'),
    height: _nonNegativeInt(json, 'height'),
    contentUrl: _string(json, 'contentUrl'),
    mediaOrigin: _optionalString(json['mediaOrigin']) ?? 'UserUpload',
    isAiGenerated: _optionalBool(json['isAiGenerated']) ?? false,
  );
}

Map<String, Object?> jsonObject(Object? value) => _object(value);

List<Object?> jsonList(Object? value) {
  if (value is! List) throw const FormatException('Expected a JSON array.');
  return List<Object?>.from(value);
}

Map<String, Object?> _object(Object? value) {
  if (value is! Map) throw const FormatException('Expected a JSON object.');
  return Map<String, Object?>.from(value);
}

List<Object?> _list(Map<String, Object?> json, String key) =>
    jsonList(json[key]);

String _string(Map<String, Object?> json, String key) {
  final value = json[key];
  if (value is! String || value.isEmpty) throw FormatException('Invalid $key.');
  return value;
}

String _id(Map<String, Object?> json, String key) {
  final id = normalizeGuid(json[key] is String ? json[key] as String : null);
  if (id == null) throw FormatException('Invalid $key.');
  return id;
}

String? _optionalString(Object? value) => value == null
    ? null
    : value is String
    ? value
    : throw const FormatException('Invalid optional string.');

DateTime _date(Map<String, Object?> json, String key) {
  final value = _string(json, key);
  return DateTime.tryParse(value)?.toUtc() ??
      (throw FormatException('Invalid $key.'));
}

DateTime? _optionalDate(Object? value) => value == null
    ? null
    : value is String
    ? DateTime.tryParse(value)?.toUtc() ??
          (throw const FormatException('Invalid date.'))
    : throw const FormatException('Invalid date.');

bool _bool(Map<String, Object?> json, String key) {
  final value = json[key];
  if (value is! bool) throw FormatException('Invalid $key.');
  return value;
}

bool? _optionalBool(Object? value) => value == null
    ? null
    : value is bool
    ? value
    : throw const FormatException('Invalid optional boolean.');

int _nonNegativeInt(Map<String, Object?> json, String key) {
  final value = json[key];
  if (value is! int || value < 0) throw FormatException('Invalid $key.');
  return value;
}

ConversationType _conversationType(Object? value) => switch (value) {
  'Direct' => ConversationType.direct,
  'Group' => ConversationType.group,
  _ => throw const FormatException('Unknown conversation type.'),
};

ConversationRole _role(Object? value) => switch (value) {
  'Owner' => ConversationRole.owner,
  'Member' => ConversationRole.member,
  _ => throw const FormatException('Unknown conversation role.'),
};

MessageType _messageType(Object? value) => switch (value) {
  'Text' => MessageType.text,
  'Image' => MessageType.image,
  'System' => MessageType.system,
  String() => MessageType.unknown,
  _ => throw const FormatException('Invalid message type.'),
};
