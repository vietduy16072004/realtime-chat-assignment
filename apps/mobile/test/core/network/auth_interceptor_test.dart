import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:realtime_chat_mobile/core/network/access_token_store.dart';
import 'package:realtime_chat_mobile/core/network/auth_interceptor.dart';
import 'package:realtime_chat_mobile/features/auth/data/session_coordinator.dart';

import '../../support/auth_fakes.dart';

void main() {
  test(
    'concurrent 401 responses trigger one refresh and retry both requests',
    () async {
      final api = FakeAuthRemoteDataSource();
      final refreshCompleter = Completer<dynamic>();
      api.onRefresh = (_) async => await refreshCompleter.future;
      final access = AccessTokenStore()..set('old-access');
      final refreshStore = FakeRefreshTokenStore('refresh-a');
      final coordinator = SessionCoordinator(
        api: api,
        accessTokenStore: access,
        refreshTokenStore: refreshStore,
      );
      final adapter = _RecordingAdapter(
        (options) => options.headers['Authorization'] == 'Bearer new-access'
            ? _jsonResponse(200, {'ok': true})
            : _jsonResponse(401, {'title': 'Unauthorized'}),
      );
      final dio = Dio(BaseOptions(baseUrl: 'http://localhost:5157'))
        ..httpClientAdapter = adapter;
      dio.interceptors.add(
        AuthInterceptor(
          dio: dio,
          accessTokenStore: access,
          refreshAccessToken: coordinator.refreshAccessToken,
        ),
      );

      final first = dio.get<Object?>('/api/one');
      final second = dio.get<Object?>('/api/two');
      await _waitUntil(() => api.refreshCalls == 1);
      expect(api.refreshCalls, 1);
      refreshCompleter.complete(
        tokenModel(accessToken: 'new-access', refreshToken: 'refresh-b'),
      );

      expect((await first).statusCode, 200);
      expect((await second).statusCode, 200);
      expect(api.refreshCalls, 1);
      expect(adapter.fetchCount, 4);
    },
  );

  test('an original request is retried at most once', () async {
    final api = FakeAuthRemoteDataSource()
      ..onRefresh = (_) async =>
          tokenModel(accessToken: 'new-access', refreshToken: 'refresh-b');
    final access = AccessTokenStore()..set('old-access');
    final coordinator = SessionCoordinator(
      api: api,
      accessTokenStore: access,
      refreshTokenStore: FakeRefreshTokenStore('refresh-a'),
    );
    final adapter = _RecordingAdapter(
      (_) => _jsonResponse(401, {'title': 'Unauthorized'}),
    );
    final dio = Dio(BaseOptions(baseUrl: 'http://localhost:5157'))
      ..httpClientAdapter = adapter;
    dio.interceptors.add(
      AuthInterceptor(
        dio: dio,
        accessTokenStore: access,
        refreshAccessToken: coordinator.refreshAccessToken,
      ),
    );

    await expectLater(
      dio.get<Object?>('/api/protected'),
      throwsA(isA<DioException>()),
    );
    expect(api.refreshCalls, 1);
    expect(adapter.fetchCount, 2);
  });

  test(
    'preserves caller authorization and never attaches it to a foreign origin',
    () async {
      final access = AccessTokenStore()..set('stored-access');
      final seenHeaders = <Map<String, dynamic>>[];
      final adapter = _RecordingAdapter((options) {
        seenHeaders.add(Map<String, dynamic>.from(options.headers));
        return _jsonResponse(200, {'ok': true});
      });
      final dio = Dio(BaseOptions(baseUrl: 'http://localhost:5157'))
        ..httpClientAdapter = adapter;
      dio.interceptors.add(
        AuthInterceptor(
          dio: dio,
          accessTokenStore: access,
          refreshAccessToken: () async => 'unused',
        ),
      );

      await dio.get<Object?>(
        '/api/auth/me',
        options: Options(headers: {'authorization': 'Basic caller-value'}),
      );
      await dio.get<Object?>('https://foreign.example/api/users');

      expect(seenHeaders[0]['authorization'], 'Basic caller-value');
      expect(seenHeaders[0].containsKey('Authorization'), isFalse);
      expect(
        seenHeaders[1].keys.any(
          (name) => name.toLowerCase() == 'authorization',
        ),
        isFalse,
      );
    },
  );
}

final class _RecordingAdapter implements HttpClientAdapter {
  _RecordingAdapter(this._respond);

  final ResponseBody Function(RequestOptions options) _respond;
  int fetchCount = 0;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    fetchCount++;
    return _respond(options);
  }

  @override
  void close({bool force = false}) {}
}

ResponseBody _jsonResponse(int statusCode, Map<String, Object?> body) =>
    ResponseBody.fromString(
      jsonEncode(body),
      statusCode,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );

Future<void> _waitUntil(bool Function() predicate) async {
  for (var attempt = 0; attempt < 100; attempt++) {
    if (predicate()) return;
    await Future<void>.delayed(const Duration(milliseconds: 1));
  }
  fail('Timed out waiting for the expected asynchronous state.');
}
