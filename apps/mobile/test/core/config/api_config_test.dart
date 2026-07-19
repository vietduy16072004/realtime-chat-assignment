import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:realtime_chat_mobile/core/config/api_config.dart';

void main() {
  test('uses Android emulator API default', () {
    final config = ApiConfig.fromEnvironment(platform: TargetPlatform.android);
    expect(config.baseUrl, 'http://10.0.2.2:5157');
  });

  test('uses iOS simulator API default', () {
    final config = ApiConfig.fromEnvironment(platform: TargetPlatform.iOS);
    expect(config.baseUrl, 'http://127.0.0.1:5157');
  });

  test('accepts and normalizes an explicit API origin', () {
    final config = ApiConfig.fromEnvironment(
      platform: TargetPlatform.android,
      definedBaseUrl: 'https://chat.example.com/',
    );
    expect(config.baseUrl, 'https://chat.example.com');
  });

  for (final unsafe in [
    'http://user:password@localhost:5157',
    'http://localhost:9000',
    'http://localhost:9001',
    'http://localhost:5157/api/integration',
    'ftp://localhost:5157',
  ]) {
    test('rejects unsafe API URL $unsafe', () {
      expect(
        () => ApiConfig.fromEnvironment(definedBaseUrl: unsafe),
        throwsFormatException,
      );
    });
  }
}
