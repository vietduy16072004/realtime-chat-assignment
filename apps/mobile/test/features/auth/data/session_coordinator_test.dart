import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:realtime_chat_mobile/core/errors/api_failure.dart';
import 'package:realtime_chat_mobile/core/network/access_token_store.dart';
import 'package:realtime_chat_mobile/features/auth/data/session_coordinator.dart';

import '../../../support/auth_fakes.dart';

void main() {
  test(
    'login installs tokens, restore rotates them, and logout clears them',
    () async {
      final api = FakeAuthRemoteDataSource();
      api.onLogin = (login, password) async => tokenModel(
        accessToken: 'login-access',
        refreshToken: 'login-refresh',
      );
      api.onRefresh = (refreshToken) async => tokenModel(
        accessToken: 'restored-access',
        refreshToken: 'rotated-refresh',
      );
      final access = AccessTokenStore();
      final refresh = FakeRefreshTokenStore();
      final coordinator = SessionCoordinator(
        api: api,
        accessTokenStore: access,
        refreshTokenStore: refresh,
      );

      final loggedIn = await coordinator.login(
        login: ' test-user ',
        password: 'Password1',
      );
      expect(loggedIn, testUser);
      expect(access.value, 'login-access');
      expect(refresh.value, 'login-refresh');

      access.clear();
      final restored = await coordinator.restore();
      expect(restored, testUser);
      expect(access.value, 'restored-access');
      expect(refresh.value, 'rotated-refresh');

      await coordinator.logout();
      expect(access.value, isNull);
      expect(refresh.value, isNull);
      expect(api.logoutCalls, 1);
    },
  );

  test('failed refresh clears both token stores deterministically', () async {
    final api = FakeAuthRemoteDataSource()
      ..onRefresh = (_) => Future.error(
        const ApiFailure(message: 'Refresh rejected', statusCode: 401),
      );
    final access = AccessTokenStore()..set('expired-access');
    final refresh = FakeRefreshTokenStore('expired-refresh');
    final coordinator = SessionCoordinator(
      api: api,
      accessTokenStore: access,
      refreshTokenStore: refresh,
    );

    await expectLater(
      coordinator.refreshAccessToken(),
      throwsA(isA<ApiFailure>()),
    );
    expect(access.value, isNull);
    expect(refresh.value, isNull);
  });

  test(
    'concurrent refresh callers share one rotating refresh request',
    () async {
      final completer = Completer<dynamic>();
      final api = FakeAuthRemoteDataSource()
        ..onRefresh = (_) async => await completer.future;
      final access = AccessTokenStore();
      final refresh = FakeRefreshTokenStore('refresh-a');
      final coordinator = SessionCoordinator(
        api: api,
        accessTokenStore: access,
        refreshTokenStore: refresh,
      );

      final first = coordinator.refreshAccessToken();
      final second = coordinator.refreshAccessToken();
      await Future<void>.delayed(Duration.zero);
      expect(api.refreshCalls, 1);

      completer.complete(
        tokenModel(accessToken: 'access-b', refreshToken: 'refresh-b'),
      );
      expect(await first, 'access-b');
      expect(await second, 'access-b');
      expect(refresh.value, 'refresh-b');
    },
  );

  test('stale refresh cannot restore a session after logout', () async {
    final completer = Completer<dynamic>();
    final api = FakeAuthRemoteDataSource()
      ..onRefresh = (_) async => await completer.future;
    final access = AccessTokenStore()..set('old-access');
    final refresh = FakeRefreshTokenStore('old-refresh');
    final coordinator = SessionCoordinator(
      api: api,
      accessTokenStore: access,
      refreshTokenStore: refresh,
    );

    final pendingRefresh = coordinator.refreshAccessToken();
    await Future<void>.delayed(Duration.zero);
    await coordinator.logout();
    completer.complete(
      tokenModel(accessToken: 'stale-access', refreshToken: 'stale-refresh'),
    );

    await expectLater(
      pendingRefresh,
      throwsA(isA<SessionSupersededException>()),
    );
    expect(access.value, isNull);
    expect(refresh.value, isNull);
  });
}
