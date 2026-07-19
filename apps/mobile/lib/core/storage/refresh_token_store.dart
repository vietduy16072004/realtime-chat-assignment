abstract interface class RefreshTokenStore {
  Future<String?> read();
  Future<void> write(String refreshToken);
  Future<void> clear();
}
