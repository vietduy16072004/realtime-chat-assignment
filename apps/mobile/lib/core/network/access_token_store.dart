final class AccessTokenStore {
  String? _accessToken;

  String? get value => _accessToken;

  void set(String accessToken) {
    _accessToken = accessToken;
  }

  void clear() {
    _accessToken = null;
  }
}
