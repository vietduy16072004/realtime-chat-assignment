import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:realtime_chat_mobile/app/app_runtime.dart';
import 'package:realtime_chat_mobile/core/config/api_config.dart';
import 'package:realtime_chat_mobile/core/routing/app_router.dart';
import 'package:realtime_chat_mobile/features/auth/domain/auth_repository.dart';
import 'package:realtime_chat_mobile/features/auth/presentation/session_controller.dart';

final apiConfigProvider = Provider<ApiConfig>(
  (ref) => ApiConfig.fromEnvironment(),
);

final appRuntimeProvider = Provider<AppRuntime>(
  (ref) => AppRuntime.create(ref.watch(apiConfigProvider)),
);

final authRepositoryProvider = Provider<AuthRepository>(
  (ref) => ref.watch(appRuntimeProvider).authRepository,
);

final sessionControllerProvider = Provider<SessionController>((ref) {
  final controller = SessionController(ref.watch(authRepositoryProvider));
  ref.onDispose(controller.dispose);
  controller.restore();
  return controller;
});

final appRouterProvider = Provider<GoRouter>((ref) {
  final router = createAppRouter(ref.watch(sessionControllerProvider));
  ref.onDispose(router.dispose);
  return router;
});
