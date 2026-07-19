import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:realtime_chat_mobile/app/providers.dart';
import 'package:realtime_chat_mobile/core/theme/app_theme.dart';

class RealtimeChatApp extends ConsumerWidget {
  const RealtimeChatApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final router = ref.watch(appRouterProvider);
    return MaterialApp.router(
      debugShowCheckedModeBanner: false,
      title: 'Realtime Chat',
      theme: AppTheme.light(),
      routerConfig: router,
    );
  }
}
