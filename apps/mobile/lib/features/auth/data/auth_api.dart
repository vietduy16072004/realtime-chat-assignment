import 'package:dio/dio.dart';
import 'package:realtime_chat_mobile/core/errors/api_failure.dart';
import 'package:realtime_chat_mobile/core/network/auth_request_options.dart';
import 'package:realtime_chat_mobile/features/auth/data/auth_models.dart';

abstract interface class AuthRemoteDataSource {
  Future<AuthTokenModel> register({
    required String email,
    required String username,
    required String password,
  });

  Future<AuthTokenModel> login({
    required String login,
    required String password,
  });

  Future<AuthTokenModel> refresh(String refreshToken);
  Future<void> logout(String refreshToken);
  Future<AuthUserModel> me();
}

final class AuthApi implements AuthRemoteDataSource {
  AuthApi(this._dio);

  final Dio _dio;

  @override
  Future<AuthTokenModel> register({
    required String email,
    required String username,
    required String password,
  }) => _tokenRequest(
    '/api/auth/register',
    data: {'email': email, 'username': username, 'password': password},
  );

  @override
  Future<AuthTokenModel> login({
    required String login,
    required String password,
  }) => _tokenRequest(
    '/api/auth/login',
    data: {'login': login, 'password': password},
  );

  @override
  Future<AuthTokenModel> refresh(String refreshToken) =>
      _tokenRequest('/api/auth/refresh', data: {'refreshToken': refreshToken});

  @override
  Future<void> logout(String refreshToken) async {
    try {
      await _dio.post<void>(
        '/api/auth/logout',
        data: {'refreshToken': refreshToken},
        options: AuthRequestOptions.anonymous(),
      );
    } on DioException catch (error) {
      throw ApiFailure.fromDioException(error);
    }
  }

  @override
  Future<AuthUserModel> me() async {
    try {
      final response = await _dio.get<Object?>('/api/auth/me');
      return AuthUserModel.fromJson(_jsonObject(response.data));
    } on DioException catch (error) {
      throw ApiFailure.fromDioException(error);
    }
  }

  Future<AuthTokenModel> _tokenRequest(
    String path, {
    required Map<String, String> data,
  }) async {
    try {
      final response = await _dio.post<Object?>(
        path,
        data: data,
        options: AuthRequestOptions.anonymous(),
      );
      return AuthTokenModel.fromJson(_jsonObject(response.data));
    } on DioException catch (error) {
      throw ApiFailure.fromDioException(error);
    }
  }
}

Map<String, Object?> _jsonObject(Object? value) {
  if (value is! Map) {
    throw const FormatException('Server returned an invalid JSON response.');
  }
  return Map<String, Object?>.from(value);
}
