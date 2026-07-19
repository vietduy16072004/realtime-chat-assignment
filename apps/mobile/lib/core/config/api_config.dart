import 'package:flutter/foundation.dart';

final class ApiConfig {
  ApiConfig._(this.baseUrl);

  static const _definedBaseUrl = String.fromEnvironment('API_BASE_URL');

  final String baseUrl;

  String get signalRHubUrl => '$baseUrl/hubs/chat';

  factory ApiConfig.fromEnvironment({
    String? definedBaseUrl,
    TargetPlatform? platform,
  }) {
    final configured = definedBaseUrl ?? _definedBaseUrl;
    final selectedPlatform = platform ?? defaultTargetPlatform;
    final fallback = switch (selectedPlatform) {
      TargetPlatform.android => 'http://10.0.2.2:5157',
      TargetPlatform.iOS => 'http://127.0.0.1:5157',
      _ => 'http://127.0.0.1:5157',
    };

    return ApiConfig._(
      _validateAndNormalize(configured.trim().isEmpty ? fallback : configured),
    );
  }

  static String _validateAndNormalize(String value) {
    final uri = Uri.tryParse(value.trim());
    if (uri == null ||
        !uri.hasScheme ||
        !uri.hasAuthority ||
        (uri.scheme != 'http' && uri.scheme != 'https') ||
        uri.userInfo.isNotEmpty ||
        uri.query.isNotEmpty ||
        uri.fragment.isNotEmpty ||
        uri.port == 9000 ||
        uri.port == 9001 ||
        uri.path.toLowerCase().contains('/api/integration')) {
      throw const FormatException(
        'API_BASE_URL must be a safe HTTP(S) API origin.',
      );
    }

    final normalizedPath = uri.path == '/'
        ? ''
        : uri.path.replaceFirst(RegExp(r'/+$'), '');
    return uri.replace(path: normalizedPath).toString();
  }
}
