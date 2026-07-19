import 'package:dio/dio.dart';
import 'package:realtime_chat_mobile/core/network/access_token_store.dart';
import 'package:realtime_chat_mobile/core/network/auth_request_options.dart';

typedef RefreshAccessToken = Future<String?> Function();

final class AuthInterceptor extends Interceptor {
  AuthInterceptor({
    required this._dio,
    required this._accessTokenStore,
    required this._refreshAccessToken,
  });

  final Dio _dio;
  final AccessTokenStore _accessTokenStore;
  final RefreshAccessToken _refreshAccessToken;

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    final skip = options.extra[AuthRequestOptions.skipAccessToken] == true;
    final token = _accessTokenStore.value;
    if (!skip &&
        _isNormalApiRequest(options) &&
        token != null &&
        !_hasAuthorizationHeader(options.headers)) {
      options.headers['Authorization'] = 'Bearer $token';
    }
    handler.next(options);
  }

  @override
  void onError(DioException err, ErrorInterceptorHandler handler) async {
    final request = err.requestOptions;
    final canRefresh =
        err.response?.statusCode == 401 &&
        _isNormalApiRequest(request) &&
        request.extra[AuthRequestOptions.skipRefresh] != true &&
        request.extra[AuthRequestOptions.retriedAfterRefresh] != true;
    if (!canRefresh) {
      handler.next(err);
      return;
    }

    try {
      final token = await _refreshAccessToken();
      if (token == null || token.isEmpty) {
        handler.next(err);
        return;
      }

      request.extra[AuthRequestOptions.retriedAfterRefresh] = true;
      request.headers['Authorization'] = 'Bearer $token';
      final response = await _dio.fetch<Object?>(request);
      handler.resolve(response);
    } on Object {
      handler.next(err);
    }
  }

  bool _isNormalApiRequest(RequestOptions options) {
    final request = options.uri;
    final base = Uri.parse(_dio.options.baseUrl);
    return request.scheme == base.scheme &&
        request.host == base.host &&
        request.port == base.port &&
        request.userInfo.isEmpty &&
        request.port != 9000 &&
        request.port != 9001 &&
        !request.path.toLowerCase().startsWith('/api/integration');
  }

  bool _hasAuthorizationHeader(Map<String, dynamic> headers) =>
      headers.keys.any((name) => name.toLowerCase() == 'authorization');
}
