import 'package:dio/dio.dart';

final class ApiFailure implements Exception {
  const ApiFailure({
    required this.message,
    this.statusCode,
    this.validationMessages = const [],
    this.code,
  });

  final String message;
  final int? statusCode;
  final List<String> validationMessages;
  final String? code;

  String get displayMessage =>
      validationMessages.isEmpty ? message : validationMessages.join('\n');

  static ApiFailure fromDioException(DioException exception) {
    final response = exception.response;
    final body = response?.data;
    if (body is Map) {
      final json = Map<String, Object?>.from(body);
      final validation = _validationMessages(json['errors']);
      final detail = _stringValue(json['detail']);
      final title = _stringValue(json['title']);
      return ApiFailure(
        message: detail ?? title ?? _statusMessage(response?.statusCode),
        statusCode: response?.statusCode,
        validationMessages: validation,
        code: _stringValue(json['code']),
      );
    }

    return ApiFailure(
      message: _statusMessage(response?.statusCode),
      statusCode: response?.statusCode,
    );
  }

  static List<String> _validationMessages(Object? errors) {
    if (errors is! Map) return const [];
    return errors.values
        .expand((value) => value is List ? value : [value])
        .whereType<String>()
        .where((value) => value.trim().isNotEmpty)
        .toList(growable: false);
  }

  static String? _stringValue(Object? value) {
    if (value is! String || value.trim().isEmpty) return null;
    return value.trim();
  }

  static String _statusMessage(int? statusCode) => switch (statusCode) {
    400 => 'Please check the submitted information.',
    401 => 'Your session is no longer valid.',
    403 => 'You do not have permission to perform this action.',
    404 => 'The requested resource was not found.',
    409 => 'The request conflicts with the current state.',
    _ => 'Unable to contact the server. Please try again.',
  };

  @override
  String toString() => displayMessage;
}
