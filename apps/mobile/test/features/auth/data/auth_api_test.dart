import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:realtime_chat_mobile/core/network/auth_request_options.dart';
import 'package:realtime_chat_mobile/features/auth/data/auth_api.dart';

void main() {
  test('uses exact register and login routes and request bodies', () async {
    final adapter = _AuthAdapter();
    final api = AuthApi(_dio(adapter));

    await api.register(
      email: 'person@example.com',
      username: 'person',
      password: 'Password1',
    );
    await api.login(login: 'person', password: 'Password1');

    expect(adapter.requests[0].path, '/api/auth/register');
    expect(adapter.requests[0].data, {
      'email': 'person@example.com',
      'username': 'person',
      'password': 'Password1',
    });
    expect(adapter.requests[1].path, '/api/auth/login');
    expect(adapter.requests[1].data, {
      'login': 'person',
      'password': 'Password1',
    });
  });

  test('uses exact refresh, current-user, and logout contracts', () async {
    final adapter = _AuthAdapter();
    final api = AuthApi(_dio(adapter));

    final refreshed = await api.refresh('refresh-a');
    final currentUser = await api.me();
    await api.logout('refresh-b');

    expect(refreshed.refreshToken, 'refresh-b');
    expect(currentUser.username, 'person');
    expect(adapter.requests[0].path, '/api/auth/refresh');
    expect(adapter.requests[0].data, {'refreshToken': 'refresh-a'});
    expect(adapter.requests[1].path, '/api/auth/me');
    expect(
      adapter.requests[1].extra[AuthRequestOptions.skipRefresh],
      isNot(true),
    );
    expect(adapter.requests[2].path, '/api/auth/logout');
    expect(adapter.requests[2].data, {'refreshToken': 'refresh-b'});
    expect(adapter.requests[2].extra[AuthRequestOptions.skipRefresh], isTrue);
  });
}

Dio _dio(HttpClientAdapter adapter) =>
    Dio(BaseOptions(baseUrl: 'http://localhost:5157'))
      ..httpClientAdapter = adapter;

final class _AuthAdapter implements HttpClientAdapter {
  final List<RequestOptions> requests = [];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    if (options.path == '/api/auth/logout') {
      return ResponseBody.fromString('', 204);
    }
    if (options.path == '/api/auth/me') {
      return _json(200, _userJson);
    }
    return _json(200, {
      'user': _userJson,
      'accessToken': 'access-b',
      'accessTokenExpiresAt': '2026-07-19T12:15:00Z',
      'refreshToken': 'refresh-b',
      'refreshTokenExpiresAt': '2026-08-19T12:00:00Z',
    });
  }

  @override
  void close({bool force = false}) {}
}

const _userJson = <String, Object?>{
  'id': '7a978dbe-95fb-45e6-9543-709f09973587',
  'email': 'person@example.com',
  'username': 'person',
  'status': 'Active',
  'createdAt': '2026-07-19T12:00:00Z',
};

ResponseBody _json(int statusCode, Map<String, Object?> body) =>
    ResponseBody.fromString(
      jsonEncode(body),
      statusCode,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
