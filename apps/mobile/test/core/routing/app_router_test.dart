import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:realtime_chat_mobile/app/providers.dart';
import 'package:realtime_chat_mobile/core/routing/app_router.dart';
import 'package:realtime_chat_mobile/features/auth/presentation/session_controller.dart';

import '../../support/auth_fakes.dart';

void main() {
  testWidgets('redirects an unauthenticated user to login', (tester) async {
    final controller = SessionController(FakeAuthRepository());
    await controller.restore();
    final router = createAppRouter(controller, initialLocation: '/app');
    addTearDown(router.dispose);
    addTearDown(controller.dispose);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [sessionControllerProvider.overrideWithValue(controller)],
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Welcome back'), findsOneWidget);
    expect(router.routeInformationProvider.value.uri.path, '/login');
  });

  testWidgets('redirects an authenticated user away from auth pages', (
    tester,
  ) async {
    final repository = FakeAuthRepository()..restoredUser = testUser;
    final controller = SessionController(repository);
    await controller.restore();
    final router = createAppRouter(controller, initialLocation: '/login');
    addTearDown(router.dispose);
    addTearDown(controller.dispose);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [sessionControllerProvider.overrideWithValue(controller)],
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Signed in as test-user'), findsOneWidget);
    expect(router.routeInformationProvider.value.uri.path, '/app');
  });
}
