import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:realtime_chat_mobile/core/storage/refresh_token_store.dart';

final class SecureRefreshTokenStore implements RefreshTokenStore {
  SecureRefreshTokenStore(this._storage);

  static const _key = 'realtime_chat_refresh_token';

  final FlutterSecureStorage _storage;

  @override
  Future<String?> read() => _storage.read(key: _key);

  @override
  Future<void> write(String refreshToken) =>
      _storage.write(key: _key, value: refreshToken);

  @override
  Future<void> clear() => _storage.delete(key: _key);
}
