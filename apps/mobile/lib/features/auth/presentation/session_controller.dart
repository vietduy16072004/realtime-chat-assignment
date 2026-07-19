import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:realtime_chat_mobile/core/errors/api_failure.dart';
import 'package:realtime_chat_mobile/features/auth/domain/auth_repository.dart';
import 'package:realtime_chat_mobile/features/auth/domain/auth_user.dart';

enum SessionStatus { restoring, unauthenticated, authenticated }

@immutable
final class SessionState {
  const SessionState({
    required this.status,
    this.user,
    this.isSubmitting = false,
    this.errorMessage,
  });

  const SessionState.restoring()
    : status = SessionStatus.restoring,
      user = null,
      isSubmitting = false,
      errorMessage = null;

  final SessionStatus status;
  final AuthUser? user;
  final bool isSubmitting;
  final String? errorMessage;

  SessionState copyWith({
    SessionStatus? status,
    AuthUser? user,
    bool clearUser = false,
    bool? isSubmitting,
    String? errorMessage,
    bool clearError = false,
  }) => SessionState(
    status: status ?? this.status,
    user: clearUser ? null : (user ?? this.user),
    isSubmitting: isSubmitting ?? this.isSubmitting,
    errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
  );
}

final class SessionController extends ChangeNotifier {
  SessionController(this._repository) {
    _invalidationSubscription = _repository.sessionInvalidations.listen((_) {
      _setUnauthenticated();
    });
  }

  final AuthRepository _repository;
  late final StreamSubscription<void> _invalidationSubscription;
  SessionState _state = const SessionState.restoring();
  bool _restoreStarted = false;

  SessionState get state => _state;

  Future<void> restore() async {
    if (_restoreStarted) return;
    _restoreStarted = true;
    try {
      final restoredUser = await _repository.restoreSession();
      if (restoredUser == null) {
        _setUnauthenticated();
        return;
      }
      final currentUser = await _repository.getCurrentUser();
      _state = SessionState(
        status: SessionStatus.authenticated,
        user: currentUser,
      );
      notifyListeners();
    } on Object catch (error) {
      _setUnauthenticated(message: _safeMessage(error));
    }
  }

  Future<bool> login({required String login, required String password}) async {
    return _authenticate(
      () => _repository.login(login: login, password: password),
    );
  }

  Future<bool> register({
    required String email,
    required String username,
    required String password,
  }) async {
    return _authenticate(
      () => _repository.register(
        email: email,
        username: username,
        password: password,
      ),
    );
  }

  Future<void> logout() async {
    if (_state.isSubmitting) return;
    _state = _state.copyWith(isSubmitting: true, clearError: true);
    notifyListeners();
    await _repository.logout();
    _setUnauthenticated();
  }

  void clearError() {
    if (_state.errorMessage == null) return;
    _state = _state.copyWith(clearError: true);
    notifyListeners();
  }

  Future<bool> _authenticate(Future<AuthUser> Function() operation) async {
    if (_state.isSubmitting) return false;
    _state = _state.copyWith(isSubmitting: true, clearError: true);
    notifyListeners();
    try {
      final user = await operation();
      _state = SessionState(status: SessionStatus.authenticated, user: user);
      notifyListeners();
      return true;
    } on Object catch (error) {
      _setUnauthenticated(message: _safeMessage(error));
      return false;
    }
  }

  void _setUnauthenticated({String? message}) {
    _state = SessionState(
      status: SessionStatus.unauthenticated,
      errorMessage: message,
    );
    notifyListeners();
  }

  String _safeMessage(Object error) => error is ApiFailure
      ? error.displayMessage
      : 'Something went wrong. Please try again.';

  @override
  void dispose() {
    _invalidationSubscription.cancel();
    super.dispose();
  }
}
