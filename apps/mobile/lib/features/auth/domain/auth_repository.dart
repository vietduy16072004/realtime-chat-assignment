import 'package:realtime_chat_mobile/features/auth/domain/auth_user.dart';

abstract interface class AuthRepository {
  Stream<void> get sessionInvalidations;
  Future<AuthUser?> restoreSession();
  Future<AuthUser> login({required String login, required String password});
  Future<AuthUser> register({
    required String email,
    required String username,
    required String password,
  });
  Future<AuthUser> getCurrentUser();
  Future<void> logout();
}
