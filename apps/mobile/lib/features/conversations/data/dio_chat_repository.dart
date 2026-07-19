import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:realtime_chat_mobile/core/errors/api_failure.dart';
import 'package:realtime_chat_mobile/features/conversations/data/chat_json.dart';
import 'package:realtime_chat_mobile/features/conversations/domain/chat_models.dart';
import 'package:realtime_chat_mobile/features/conversations/domain/chat_repository.dart';
import 'package:realtime_chat_mobile/shared/guid.dart';

final class DioChatRepository implements ChatRepository {
  DioChatRepository(this._dio);
  final Dio _dio;

  @override
  Future<List<UserSearchResult>> searchUsers(
    String query, {
    int limit = 20,
  }) async {
    final normalized = query.trim();
    if (normalized.length < 2 ||
        normalized.length > 100 ||
        limit < 1 ||
        limit > 50) {
      throw ArgumentError(
        'Search requires 2-100 characters and a limit of 1-50.',
      );
    }
    return _call(() async {
      final response = await _dio.get<Object?>(
        '/api/users/search',
        queryParameters: {'query': normalized, 'limit': limit},
      );
      return jsonList(response.data).map(parseUserSearch).toList();
    });
  }

  @override
  Future<List<ConversationSummary>> listConversations() => _call(() async {
    final response = await _dio.get<Object?>('/api/conversations');
    return jsonList(response.data).map(parseConversationSummary).toList();
  });

  @override
  Future<ConversationDetail> getConversation(String conversationId) =>
      _objectGet(
        '/api/conversations/${_id(conversationId)}',
        parseConversationDetail,
      );

  @override
  Future<ConversationDetail> createDirect(String otherUserId) => _objectPost(
    '/api/conversations/direct',
    {'otherUserId': _id(otherUserId)},
    parseConversationDetail,
  );

  @override
  Future<ConversationDetail> createGroup(
    String title,
    List<String> memberUserIds,
  ) {
    final normalizedTitle = _title(title);
    final ids = memberUserIds.map(_id).toSet().toList();
    if (ids.isEmpty) {
      throw ArgumentError('At least one group member is required.');
    }
    return _objectPost('/api/conversations/groups', {
      'title': normalizedTitle,
      'memberUserIds': ids,
    }, parseConversationDetail);
  }

  @override
  Future<ConversationDetail> renameGroup(String conversationId, String title) =>
      _objectPatch('/api/conversations/${_id(conversationId)}/title', {
        'title': _title(title),
      }, parseConversationDetail);

  @override
  Future<ConversationDetail> addMember(String conversationId, String userId) =>
      _objectPost('/api/conversations/${_id(conversationId)}/members', {
        'userId': _id(userId),
      }, parseConversationDetail);

  @override
  Future<void> removeMember(String conversationId, String userId) => _voidCall(
    () => _dio.delete<void>(
      '/api/conversations/${_id(conversationId)}/members/${_id(userId)}',
    ),
  );

  @override
  Future<void> transferOwnership(
    String conversationId,
    String newOwnerUserId,
  ) => _voidCall(
    () => _dio.post<void>(
      '/api/conversations/${_id(conversationId)}/transfer-ownership',
      data: {'newOwnerUserId': _id(newOwnerUserId)},
    ),
  );

  @override
  Future<void> leaveGroup(String conversationId) => _voidCall(
    () => _dio.post<void>('/api/conversations/${_id(conversationId)}/leave'),
  );

  @override
  Future<MessagePage> loadMessages(
    String conversationId, {
    String? cursor,
    int limit = 50,
  }) {
    if (limit < 1 || limit > 100) {
      throw ArgumentError('Message limit must be 1-100.');
    }
    final normalizedCursor = cursor?.trim();
    return _call(() async {
      final response = await _dio.get<Object?>(
        '/api/conversations/${_id(conversationId)}/messages',
        queryParameters: {
          'limit': limit,
          if (normalizedCursor != null && normalizedCursor.isNotEmpty)
            'cursor': normalizedCursor,
        },
      );
      return parseMessagePage(response.data);
    });
  }

  @override
  Future<ChatMessage> sendText(
    String conversationId,
    String clientMessageId,
    String text, {
    String? replyToMessageId,
  }) => _objectPost('/api/conversations/${_id(conversationId)}/messages', {
    'clientMessageId': _id(clientMessageId),
    'text': _text(text),
    'replyToMessageId': _optionalId(replyToMessageId),
  }, parseMessage);

  @override
  Future<ChatMessage> sendImage(
    String conversationId,
    String clientMessageId,
    String mediaAssetId, {
    String? caption,
    String? replyToMessageId,
  }) =>
      _objectPost('/api/conversations/${_id(conversationId)}/messages/image', {
        'clientMessageId': _id(clientMessageId),
        'mediaAssetId': _id(mediaAssetId),
        'caption': _optionalText(caption),
        'replyToMessageId': _optionalId(replyToMessageId),
      }, parseMessage);

  @override
  Future<ChatMessage> editText(
    String conversationId,
    String messageId,
    String text,
  ) => _objectPatch(
    '/api/conversations/${_id(conversationId)}/messages/${_id(messageId)}',
    {'text': _text(text)},
    parseMessage,
  );

  @override
  Future<void> deleteMessage(
    String conversationId,
    String messageId,
  ) => _voidCall(
    () => _dio.delete<void>(
      '/api/conversations/${_id(conversationId)}/messages/${_id(messageId)}',
    ),
  );

  @override
  Future<void> markDelivered(String conversationId, String messageId) =>
      _receipt(conversationId, messageId, 'delivered');

  @override
  Future<void> markRead(String conversationId, String messageId) =>
      _receipt(conversationId, messageId, 'read');

  @override
  Future<MediaAsset> uploadImage(SelectedImage image) {
    _validateImage(image);
    return _call(() async {
      final response = await _dio.post<Object?>(
        '/api/media/images',
        data: FormData.fromMap({
          'file': MultipartFile.fromBytes(
            image.bytes,
            filename: image.name,
            contentType: DioMediaType.parse(image.contentType),
          ),
        }),
      );
      return parseMediaAsset(response.data);
    });
  }

  @override
  Future<MediaAsset> generateAiImage(String prompt) {
    final normalized = prompt.trim();
    if (normalized.isEmpty || normalized.length > 1000) {
      throw ArgumentError('AI image prompts must contain 1-1000 characters.');
    }
    return _objectPost('/api/ai-images/generations', {
      'prompt': normalized,
    }, parseMediaAsset);
  }

  @override
  Future<AiImageStatus> getAiImageStatus() =>
      _objectGet('/api/ai-images/status', parseAiImageStatus);

  @override
  Future<Uint8List> loadImage(String mediaAssetId) => _call(() async {
    final response = await _dio.get<List<int>>(
      '/api/media/images/${_id(mediaAssetId)}/content',
      options: Options(responseType: ResponseType.bytes),
    );
    return Uint8List.fromList(response.data ?? const []);
  });

  @override
  Future<void> deleteUnattachedImage(String mediaAssetId) => _voidCall(
    () => _dio.delete<void>('/api/media/images/${_id(mediaAssetId)}'),
  );

  Future<void> _receipt(
    String conversationId,
    String messageId,
    String kind,
  ) => _voidCall(
    () => _dio.post<void>(
      '/api/conversations/${_id(conversationId)}/messages/${_id(messageId)}/$kind',
    ),
  );

  Future<T> _objectGet<T>(String path, T Function(Object?) parse) =>
      _call(() async {
        final response = await _dio.get<Object?>(path);
        return parse(response.data);
      });

  Future<T> _objectPost<T>(
    String path,
    Object? data,
    T Function(Object?) parse,
  ) => _call(() async {
    final response = await _dio.post<Object?>(path, data: data);
    return parse(response.data);
  });

  Future<T> _objectPatch<T>(
    String path,
    Object? data,
    T Function(Object?) parse,
  ) => _call(() async {
    final response = await _dio.patch<Object?>(path, data: data);
    return parse(response.data);
  });

  Future<void> _voidCall(Future<Object?> Function() request) =>
      _call(() async => request().then((_) {}));

  Future<T> _call<T>(Future<T> Function() operation) async {
    try {
      return await operation();
    } on DioException catch (error) {
      throw ApiFailure.fromDioException(error);
    }
  }
}

String _id(String value) =>
    normalizeGuid(value) ??
    (throw ArgumentError('A canonical GUID is required.'));

String? _optionalId(String? value) => value == null ? null : _id(value);

String _title(String value) {
  final normalized = value.trim();
  if (normalized.isEmpty || normalized.length > 200) {
    throw ArgumentError('Group title must contain 1-200 characters.');
  }
  return normalized;
}

String _text(String value) {
  final normalized = value.trim();
  if (normalized.isEmpty || normalized.length > 4000) {
    throw ArgumentError('Message text must contain 1-4000 characters.');
  }
  return normalized;
}

String? _optionalText(String? value) {
  final normalized = value?.trim() ?? '';
  if (normalized.length > 4000) {
    throw ArgumentError('Caption cannot exceed 4000 characters.');
  }
  return normalized.isEmpty ? null : normalized;
}

void _validateImage(SelectedImage image) {
  const maximumBytes = 10 * 1024 * 1024;
  if (image.bytes.isEmpty || image.bytes.length > maximumBytes) {
    throw ArgumentError('Images must be non-empty and no larger than 10 MiB.');
  }
  final bytes = image.bytes;
  final isPng =
      image.contentType == 'image/png' &&
      bytes.length >= 8 &&
      const [
        0x89,
        0x50,
        0x4e,
        0x47,
        0x0d,
        0x0a,
        0x1a,
        0x0a,
      ].asMap().entries.every((entry) => bytes[entry.key] == entry.value);
  final isJpeg =
      image.contentType == 'image/jpeg' &&
      bytes.length >= 3 &&
      bytes[0] == 0xff &&
      bytes[1] == 0xd8 &&
      bytes[2] == 0xff;
  if (!isPng && !isJpeg) {
    throw ArgumentError('Only valid JPEG and PNG images are supported.');
  }
}
