import 'dart:async';

import 'package:realtime_chat_mobile/core/storage/refresh_token_store.dart';
import 'package:realtime_chat_mobile/features/auth/data/auth_api.dart';
import 'package:realtime_chat_mobile/features/auth/data/auth_models.dart';
import 'package:realtime_chat_mobile/features/auth/domain/auth_repository.dart';
import 'package:realtime_chat_mobile/features/auth/domain/auth_user.dart';

final testUser = AuthUser(
  id: '7a978dbe-95fb-45e6-9543-709f09973587',
  email: 'test@example.com',
  username: 'test-user',
  status: 'Active',
  createdAt: DateTime.utc(2026, 7, 19, 12),
);

AuthTokenModel tokenModel({
  String accessToken = 'access-token',
  String refreshToken = 'refresh-token',
}) => AuthTokenModel(
  user: AuthUserModel(
    id: testUser.id,
    email: testUser.email,
    username: testUser.username,
    status: testUser.status,
    createdAt: testUser.createdAt,
  ),
  accessToken: accessToken,
  accessTokenExpiresAt: DateTime.utc(2026, 7, 19, 12, 15),
  refreshToken: refreshToken,
  refreshTokenExpiresAt: DateTime.utc(2026, 8, 19, 12),
);

final class FakeRefreshTokenStore implements RefreshTokenStore {
  FakeRefreshTokenStore([this.value]);

  String? value;
  int readCount = 0;
  int writeCount = 0;
  int clearCount = 0;

  @override
  Future<String?> read() async {
    readCount++;
    return value;
  }

  @override
  Future<void> write(String refreshToken) async {
    writeCount++;
    value = refreshToken;
  }

  @override
  Future<void> clear() async {
    clearCount++;
    value = null;
  }
}

final class FakeAuthRemoteDataSource implements AuthRemoteDataSource {
  Future<AuthTokenModel> Function(String refreshToken)? onRefresh;
  Future<AuthTokenModel> Function(String login, String password)? onLogin;
  Future<AuthTokenModel> Function(
    String email,
    String username,
    String password,
  )?
  onRegister;
  Future<void> Function(String refreshToken)? onLogout;
  Future<AuthUserModel> Function()? onMe;

  int refreshCalls = 0;
  int loginCalls = 0;
  int registerCalls = 0;
  int logoutCalls = 0;

  @override
  Future<AuthTokenModel> refresh(String refreshToken) {
    refreshCalls++;
    return onRefresh?.call(refreshToken) ?? Future.value(tokenModel());
  }

  @override
  Future<AuthTokenModel> login({
    required String login,
    required String password,
  }) {
    loginCalls++;
    return onLogin?.call(login, password) ?? Future.value(tokenModel());
  }

  @override
  Future<AuthTokenModel> register({
    required String email,
    required String username,
    required String password,
  }) {
    registerCalls++;
    return onRegister?.call(email, username, password) ??
        Future.value(tokenModel());
  }

  @override
  Future<void> logout(String refreshToken) {
    logoutCalls++;
    return onLogout?.call(refreshToken) ?? Future.value();
  }

  @override
  Future<AuthUserModel> me() => onMe?.call() ?? Future.value(tokenModel().user);
}

final class FakeAuthRepository implements AuthRepository {
  AuthUser? restoredUser;
  AuthUser currentUser = testUser;
  Object? restoreError;
  Object? loginError;
  Object? registerError;
  int restoreCalls = 0;
  int loginCalls = 0;
  int registerCalls = 0;
  int logoutCalls = 0;
  final StreamController<void> _sessionInvalidations =
      StreamController<void>.broadcast();

  @override
  Stream<void> get sessionInvalidations => _sessionInvalidations.stream;

  void invalidateSession() => _sessionInvalidations.add(null);

  @override
  Future<AuthUser?> restoreSession() async {
    restoreCalls++;
    if (restoreError case final error?) throw error;
    return restoredUser;
  }

  @override
  Future<AuthUser> getCurrentUser() async => currentUser;

  @override
  Future<AuthUser> login({
    required String login,
    required String password,
  }) async {
    loginCalls++;
    if (loginError case final error?) throw error;
    return currentUser;
  }

  @override
  Future<AuthUser> register({
    required String email,
    required String username,
    required String password,
  }) async {
    registerCalls++;
    if (registerError case final error?) throw error;
    return currentUser;
  }

  @override
  Future<void> logout() async {
    logoutCalls++;
  }
}
