import 'package:realtime_chat_mobile/features/auth/domain/auth_session.dart';
import 'package:realtime_chat_mobile/features/auth/domain/auth_user.dart';

final class AuthUserModel {
  const AuthUserModel({
    required this.id,
    required this.email,
    required this.username,
    required this.status,
    required this.createdAt,
  });

  final String id;
  final String email;
  final String username;
  final String status;
  final DateTime createdAt;

  factory AuthUserModel.fromJson(Map<String, Object?> json) => AuthUserModel(
    id: _requiredString(json, 'id'),
    email: _requiredString(json, 'email'),
    username: _requiredString(json, 'username'),
    status: _requiredString(json, 'status'),
    createdAt: DateTime.parse(_requiredString(json, 'createdAt')),
  );

  AuthUser toDomain() => AuthUser(
    id: id,
    email: email,
    username: username,
    status: status,
    createdAt: createdAt,
  );
}

final class AuthTokenModel {
  const AuthTokenModel({
    required this.user,
    required this.accessToken,
    required this.accessTokenExpiresAt,
    required this.refreshToken,
    required this.refreshTokenExpiresAt,
  });

  final AuthUserModel user;
  final String accessToken;
  final DateTime accessTokenExpiresAt;
  final String refreshToken;
  final DateTime refreshTokenExpiresAt;

  factory AuthTokenModel.fromJson(Map<String, Object?> json) {
    final userJson = json['user'];
    if (userJson is! Map) {
      throw const FormatException('Authentication response user is invalid.');
    }
    return AuthTokenModel(
      user: AuthUserModel.fromJson(Map<String, Object?>.from(userJson)),
      accessToken: _requiredString(json, 'accessToken'),
      accessTokenExpiresAt: DateTime.parse(
        _requiredString(json, 'accessTokenExpiresAt'),
      ),
      refreshToken: _requiredString(json, 'refreshToken'),
      refreshTokenExpiresAt: DateTime.parse(
        _requiredString(json, 'refreshTokenExpiresAt'),
      ),
    );
  }

  AuthSession toDomain() => AuthSession(
    user: user.toDomain(),
    accessToken: accessToken,
    accessTokenExpiresAt: accessTokenExpiresAt,
    refreshToken: refreshToken,
    refreshTokenExpiresAt: refreshTokenExpiresAt,
  );
}

String _requiredString(Map<String, Object?> json, String key) {
  final value = json[key];
  if (value is! String || value.isEmpty) {
    throw FormatException('Authentication response field $key is invalid.');
  }
  return value;
}
