import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:realtime_chat_mobile/features/auth/presentation/authenticated_shell.dart';
import 'package:realtime_chat_mobile/features/auth/presentation/login_page.dart';
import 'package:realtime_chat_mobile/features/auth/presentation/register_page.dart';
import 'package:realtime_chat_mobile/features/auth/presentation/session_controller.dart';
import 'package:realtime_chat_mobile/features/auth/presentation/startup_page.dart';
import 'package:realtime_chat_mobile/features/conversations/presentation/chat_page.dart';
import 'package:realtime_chat_mobile/shared/guid.dart';

GoRouter createAppRouter(
  SessionController sessionController, {
  String initialLocation = '/startup',
}) => GoRouter(
  initialLocation: initialLocation,
  refreshListenable: sessionController,
  redirect: (context, state) {
    final status = sessionController.state.status;
    final path = state.uri.path;
    if (status == SessionStatus.restoring) {
      return path == '/startup' ? null : '/startup';
    }

    final isAuthPath = path == '/login' || path == '/register';
    if (status == SessionStatus.unauthenticated) {
      return isAuthPath ? null : '/login';
    }
    final conversationId = state.pathParameters['conversationId'];
    final isConversationPath =
        path.startsWith('/app/conversations/') &&
        normalizeGuid(conversationId ?? '') != null;
    return path == '/app' || isConversationPath ? null : '/app';
  },
  routes: [
    GoRoute(path: '/startup', builder: (context, state) => const StartupPage()),
    GoRoute(path: '/login', builder: (context, state) => const LoginPage()),
    GoRoute(
      path: '/register',
      builder: (context, state) => const RegisterPage(),
    ),
    GoRoute(
      path: '/app',
      builder: (context, state) => const AuthenticatedShell(),
    ),
    GoRoute(
      path: '/app/conversations/:conversationId',
      builder: (context, state) => ChatPage(
        conversationId: normalizeGuid(state.pathParameters['conversationId']!)!,
      ),
    ),
  ],
  errorBuilder: (context, state) => const Scaffold(
    body: SafeArea(child: Center(child: Text('Page not found'))),
  ),
);
