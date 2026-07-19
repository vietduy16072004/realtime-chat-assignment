import 'package:dio/dio.dart';

abstract final class AuthRequestOptions {
  static const skipAccessToken = 'skipAccessToken';
  static const skipRefresh = 'skipRefresh';
  static const retriedAfterRefresh = 'retriedAfterRefresh';

  static Options anonymous() =>
      Options(extra: {skipAccessToken: true, skipRefresh: true});
}
