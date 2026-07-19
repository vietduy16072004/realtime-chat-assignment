final class AuthUser {
  const AuthUser({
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

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is AuthUser &&
          id == other.id &&
          email == other.email &&
          username == other.username &&
          status == other.status &&
          createdAt == other.createdAt;

  @override
  int get hashCode => Object.hash(id, email, username, status, createdAt);
}
