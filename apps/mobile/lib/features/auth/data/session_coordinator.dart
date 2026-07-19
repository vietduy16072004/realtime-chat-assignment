import 'dart:async';

import 'package:realtime_chat_mobile/core/network/access_token_store.dart';
import 'package:realtime_chat_mobile/core/storage/refresh_token_store.dart';
import 'package:realtime_chat_mobile/features/auth/data/auth_api.dart';
import 'package:realtime_chat_mobile/features/auth/domain/auth_session.dart';
import 'package:realtime_chat_mobile/features/auth/domain/auth_user.dart';

final class SessionSupersededException implements Exception {
  const SessionSupersededException();
}

final class SessionCoordinator {
  SessionCoordinator({
    required this._api,
    required this._accessTokenStore,
    required this._refreshTokenStore,
  });

  final AuthRemoteDataSource _api;
  final AccessTokenStore _accessTokenStore;
  final RefreshTokenStore _refreshTokenStore;

  int _generation = 0;
  Future<AuthSession>? _refreshInFlight;
  final StreamController<void> _sessionInvalidations =
      StreamController<void>.broadcast();

  Stream<void> get sessionInvalidations => _sessionInvalidations.stream;

  Future<AuthUser?> restore() async {
    final refreshToken = await _refreshTokenStore.read();
    if (refreshToken == null || refreshToken.isEmpty) return null;
    return (await _refresh(refreshToken)).user;
  }

  Future<AuthUser> login({
    required String login,
    required String password,
  }) async {
    final generation = ++_generation;
    await _clearTokens();
    final session = (await _api.login(
      login: login.trim(),
      password: password,
    )).toDomain();
    await _install(session, generation);
    return session.user;
  }

  Future<AuthUser> register({
    required String email,
    required String username,
    required String password,
  }) async {
    final generation = ++_generation;
    await _clearTokens();
    final session = (await _api.register(
      email: email.trim(),
      username: username.trim(),
      password: password,
    )).toDomain();
    await _install(session, generation);
    return session.user;
  }

  Future<AuthUser> me() => _api.me().then((model) => model.toDomain());

  Future<String?> refreshAccessToken() async {
    final refreshToken = await _refreshTokenStore.read();
    if (refreshToken == null || refreshToken.isEmpty) return null;
    return (await _refresh(refreshToken)).accessToken;
  }

  Future<void> logout() async {
    ++_generation;
    final refreshToken = await _refreshTokenStore.read();
    await _clearTokens();
    if (refreshToken == null || refreshToken.isEmpty) return;
    try {
      await _api.logout(refreshToken);
    } on Object {
      // Local session termination is authoritative even if revocation is offline.
    }
  }

  Future<AuthSession> _refresh(String refreshToken) {
    final existing = _refreshInFlight;
    if (existing != null) return existing;

    final generation = _generation;
    late final Future<AuthSession> operation;
    operation = _performRefresh(refreshToken, generation).whenComplete(() {
      if (identical(_refreshInFlight, operation)) _refreshInFlight = null;
    });
    _refreshInFlight = operation;
    return operation;
  }

  Future<AuthSession> _performRefresh(
    String refreshToken,
    int generation,
  ) async {
    try {
      final session = (await _api.refresh(refreshToken)).toDomain();
      await _install(session, generation);
      return session;
    } on Object {
      if (_generation == generation) {
        ++_generation;
        await _clearTokens();
        _sessionInvalidations.add(null);
      }
      rethrow;
    }
  }

  Future<void> _install(AuthSession session, int generation) async {
    if (_generation != generation) throw const SessionSupersededException();
    await _refreshTokenStore.write(session.refreshToken);
    if (_generation != generation) {
      await _refreshTokenStore.clear();
      throw const SessionSupersededException();
    }
    _accessTokenStore.set(session.accessToken);
  }

  Future<void> _clearTokens() async {
    _accessTokenStore.clear();
    await _refreshTokenStore.clear();
  }
}
