import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:realtime_chat_mobile/app/providers.dart';

final class AuthenticatedShell extends ConsumerWidget {
  const AuthenticatedShell({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionControllerProvider);
    return ListenableBuilder(
      listenable: session,
      builder: (context, _) {
        final state = session.state;
        return Scaffold(
          appBar: AppBar(
            title: const Text('Realtime Chat'),
            actions: [
              IconButton(
                tooltip: 'Sign out',
                onPressed: state.isSubmitting ? null : session.logout,
                icon: const Icon(Icons.logout),
              ),
            ],
          ),
          body: SafeArea(
            child: Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.forum_outlined, size: 56),
                    const SizedBox(height: 16),
                    Text(
                      'Signed in as ${state.user?.username ?? 'user'}',
                      style: Theme.of(context).textTheme.titleLarge,
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 8),
                    const Text(
                      'Conversations and messaging arrive in Bundle 2.',
                      textAlign: TextAlign.center,
                    ),
                  ],
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}
