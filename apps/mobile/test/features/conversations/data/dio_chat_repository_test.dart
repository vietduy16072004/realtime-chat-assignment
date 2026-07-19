import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:realtime_chat_mobile/features/conversations/data/dio_chat_repository.dart';

import '../../../support/chat_fakes.dart';

void main() {
  test(
    'uses exact direct/group routes and normalized request bodies',
    () async {
      final adapter = _ChatAdapter();
      final repository = DioChatRepository(_dio(adapter));
      await repository.createDirect(otherId.toUpperCase());
      await repository.createGroup(' Team ', [otherId, otherId.toUpperCase()]);

      expect(adapter.requests[0].path, '/api/conversations/direct');
      expect(adapter.requests[0].data, {'otherUserId': otherId});
      expect(adapter.requests[1].path, '/api/conversations/groups');
      expect(adapter.requests[1].data, {
        'title': 'Team',
        'memberUserIds': [otherId],
      });
    },
  );

  test('uses exact group management and message receipt routes', () async {
    final adapter = _ChatAdapter();
    final repository = DioChatRepository(_dio(adapter));
    await repository.renameGroup(conversationId, 'Renamed');
    await repository.addMember(conversationId, otherId);
    await repository.removeMember(conversationId, otherId);
    await repository.transferOwnership(conversationId, otherId);
    await repository.leaveGroup(conversationId);
    await repository.markDelivered(conversationId, messageId);
    await repository.markRead(conversationId, messageId);

    expect(adapter.requests.map((item) => item.path), [
      '/api/conversations/$conversationId/title',
      '/api/conversations/$conversationId/members',
      '/api/conversations/$conversationId/members/$otherId',
      '/api/conversations/$conversationId/transfer-ownership',
      '/api/conversations/$conversationId/leave',
      '/api/conversations/$conversationId/messages/$messageId/delivered',
      '/api/conversations/$conversationId/messages/$messageId/read',
    ]);
  });

  test('validates IDs and text before sending HTTP', () async {
    final adapter = _ChatAdapter();
    final repository = DioChatRepository(_dio(adapter));
    expect(() => repository.createDirect('invalid'), throwsArgumentError);
    expect(() => repository.createGroup(' ', [otherId]), throwsArgumentError);
    expect(
      () => repository.sendText(conversationId, messageId, ' '),
      throwsArgumentError,
    );
    expect(adapter.requests, isEmpty);
  });

  test('uses the non-generating AI image status endpoint', () async {
    final adapter = _ChatAdapter();
    final repository = DioChatRepository(_dio(adapter));

    final status = await repository.getAiImageStatus();

    expect(adapter.requests.single.method, 'GET');
    expect(adapter.requests.single.path, '/api/ai-images/status');
    expect(status.connectionStatus.name, 'connected');
    expect(status.modelStatus.name, 'available');
    expect(status.generationStatus.name, 'notVerified');
  });
}

Dio _dio(HttpClientAdapter adapter) =>
    Dio(BaseOptions(baseUrl: 'http://localhost:5157'))
      ..httpClientAdapter = adapter;

final class _ChatAdapter implements HttpClientAdapter {
  final List<RequestOptions> requests = [];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    if (options.path == '/api/ai-images/status') {
      return ResponseBody.fromString(
        jsonEncode(_aiImageStatusJson),
        200,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );
    }
    if (options.method == 'DELETE' ||
        options.path.endsWith('/leave') ||
        options.path.endsWith('/transfer-ownership') ||
        options.path.endsWith('/delivered') ||
        options.path.endsWith('/read')) {
      return ResponseBody.fromString('', 204);
    }
    return ResponseBody.fromString(
      jsonEncode(_detailJson),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

const _detailJson = <String, Object?>{
  'id': conversationId,
  'type': 'Group',
  'title': 'Team',
  'createdAt': '2026-07-19T12:00:00Z',
  'lastMessageAt': null,
  'currentUserRole': 'Owner',
  'activeMembers': [
    {
      'userId': userId,
      'username': 'alice',
      'email': 'alice@example.test',
      'role': 'Owner',
      'joinedAt': '2026-07-19T12:00:00Z',
    },
  ],
};

const _aiImageStatusJson = <String, Object?>{
  'enabled': true,
  'configured': true,
  'provider': 'OpenAI',
  'configuredModel': 'gpt-image-2',
  'connectionStatus': 'connected',
  'modelStatus': 'available',
  'generationStatus': 'notVerified',
  'message': 'OpenAI connection succeeded.',
};
