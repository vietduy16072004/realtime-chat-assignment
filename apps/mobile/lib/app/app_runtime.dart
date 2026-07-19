import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:realtime_chat_mobile/core/config/api_config.dart';
import 'package:realtime_chat_mobile/core/network/access_token_store.dart';
import 'package:realtime_chat_mobile/core/network/auth_interceptor.dart';
import 'package:realtime_chat_mobile/core/storage/secure_refresh_token_store.dart';
import 'package:realtime_chat_mobile/features/auth/data/auth_api.dart';
import 'package:realtime_chat_mobile/features/auth/data/auth_repository_impl.dart';
import 'package:realtime_chat_mobile/features/auth/data/session_coordinator.dart';
import 'package:realtime_chat_mobile/features/auth/domain/auth_repository.dart';

final class AppRuntime {
  AppRuntime._({required this.authRepository});

  final AuthRepository authRepository;

  factory AppRuntime.create(ApiConfig config) {
    final dio = Dio(
      BaseOptions(
        baseUrl: config.baseUrl,
        contentType: Headers.jsonContentType,
        responseType: ResponseType.json,
        connectTimeout: const Duration(seconds: 15),
        receiveTimeout: const Duration(seconds: 20),
        sendTimeout: const Duration(seconds: 20),
        headers: const {'Accept': Headers.jsonContentType},
      ),
    );
    final accessTokenStore = AccessTokenStore();
    final refreshTokenStore = SecureRefreshTokenStore(
      const FlutterSecureStorage(),
    );
    final api = AuthApi(dio);
    final coordinator = SessionCoordinator(
      api: api,
      accessTokenStore: accessTokenStore,
      refreshTokenStore: refreshTokenStore,
    );
    dio.interceptors.add(
      AuthInterceptor(
        dio: dio,
        accessTokenStore: accessTokenStore,
        refreshAccessToken: coordinator.refreshAccessToken,
      ),
    );
    return AppRuntime._(authRepository: AuthRepositoryImpl(coordinator));
  }
}
