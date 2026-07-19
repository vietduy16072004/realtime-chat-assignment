import 'package:realtime_chat_mobile/features/auth/data/session_coordinator.dart';
import 'package:realtime_chat_mobile/features/auth/domain/auth_repository.dart';
import 'package:realtime_chat_mobile/features/auth/domain/auth_user.dart';

final class AuthRepositoryImpl implements AuthRepository {
  AuthRepositoryImpl(this._coordinator);

  final SessionCoordinator _coordinator;

  @override
  Stream<void> get sessionInvalidations => _coordinator.sessionInvalidations;

  @override
  Future<AuthUser?> restoreSession() => _coordinator.restore();

  @override
  Future<AuthUser> login({required String login, required String password}) =>
      _coordinator.login(login: login, password: password);

  @override
  Future<AuthUser> register({
    required String email,
    required String username,
    required String password,
  }) => _coordinator.register(
    email: email,
    username: username,
    password: password,
  );

  @override
  Future<AuthUser> getCurrentUser() => _coordinator.me();

  @override
  Future<void> logout() => _coordinator.logout();
}
