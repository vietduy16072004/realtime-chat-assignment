import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:realtime_chat_mobile/app/providers.dart';
import 'package:realtime_chat_mobile/core/realtime/chat_realtime.dart';
import 'package:realtime_chat_mobile/features/conversations/domain/chat_models.dart';
import 'package:realtime_chat_mobile/features/conversations/presentation/chat_controller.dart';

final class AuthenticatedShell extends ConsumerStatefulWidget {
  const AuthenticatedShell({super.key});

  @override
  ConsumerState<AuthenticatedShell> createState() => _AuthenticatedShellState();
}

final class _AuthenticatedShellState extends ConsumerState<AuthenticatedShell> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final user = ref.read(sessionControllerProvider).state.user;
      if (user != null) ref.read(chatControllerProvider).initialize(user.id);
    });
  }

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(sessionControllerProvider);
    final chat = ref.watch(chatControllerProvider);
    return ListenableBuilder(
      listenable: Listenable.merge([session, chat]),
      builder: (context, _) => Scaffold(
        appBar: AppBar(
          title: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Conversations'),
              Text(
                'Signed in as ${session.state.user?.username ?? 'user'}',
                style: Theme.of(context).textTheme.labelMedium,
              ),
            ],
          ),
          actions: [
            _ConnectionIcon(status: chat.realtimeStatus),
            IconButton(
              tooltip: 'Sign out',
              onPressed: session.state.isSubmitting
                  ? null
                  : () async {
                      await chat.reset();
                      await session.logout();
                    },
              icon: const Icon(Icons.logout),
            ),
          ],
        ),
        body: SafeArea(child: _ConversationList(chat: chat)),
        floatingActionButton: FloatingActionButton.extended(
          onPressed: chat.submitting
              ? null
              : () => _showCreateSheet(context, chat),
          icon: const Icon(Icons.add_comment_outlined),
          label: const Text('New chat'),
        ),
      ),
    );
  }
}

final class _ConnectionIcon extends StatelessWidget {
  const _ConnectionIcon({required this.status});
  final RealtimeConnectionStatus status;

  @override
  Widget build(BuildContext context) {
    final connected = status == RealtimeConnectionStatus.connected;
    return Tooltip(
      message: connected ? 'Realtime connected' : 'Realtime reconnecting',
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8),
        child: Icon(
          connected ? Icons.cloud_done_outlined : Icons.cloud_off_outlined,
          color: connected ? Colors.green : null,
        ),
      ),
    );
  }
}

final class _ConversationList extends StatelessWidget {
  const _ConversationList({required this.chat});
  final ChatController chat;

  @override
  Widget build(BuildContext context) {
    if (chat.loadingConversations && chat.conversations.isEmpty) {
      return const Center(child: CircularProgressIndicator());
    }
    if (chat.errorMessage != null && chat.conversations.isEmpty) {
      return _RetryState(
        message: chat.errorMessage!,
        onRetry: chat.refreshConversations,
      );
    }
    return RefreshIndicator(
      onRefresh: chat.refreshConversations,
      child: chat.conversations.isEmpty
          ? ListView(
              children: const [
                SizedBox(height: 160),
                Icon(Icons.forum_outlined, size: 56),
                SizedBox(height: 12),
                Center(child: Text('No conversations yet')),
              ],
            )
          : ListView.separated(
              padding: const EdgeInsets.only(bottom: 96),
              itemCount: chat.conversations.length,
              separatorBuilder: (_, _) => const Divider(height: 1),
              itemBuilder: (context, index) {
                final item = chat.conversations[index];
                return ListTile(
                  leading: CircleAvatar(
                    child: Icon(
                      item.type == ConversationType.group
                          ? Icons.group_outlined
                          : Icons.person_outline,
                    ),
                  ),
                  title: Row(
                    children: [
                      Expanded(
                        child: Text(
                          item.displayTitle(chat.currentUserId ?? ''),
                        ),
                      ),
                      if (item.hasAiAssistant)
                        const Tooltip(
                          message: 'AI Assistant active',
                          child: Icon(
                            Icons.smart_toy_outlined,
                            size: 18,
                            semanticLabel: 'AI Assistant active',
                          ),
                        ),
                    ],
                  ),
                  subtitle: Text(_lastMessageLabel(item.lastMessage)),
                  trailing: item.unreadCount > 0
                      ? Badge(label: Text('${item.unreadCount}'))
                      : null,
                  onTap: () => context.push('/app/conversations/${item.id}'),
                );
              },
            ),
    );
  }
}

String _lastMessageLabel(ConversationLastMessage? message) {
  if (message == null) return 'No messages yet';
  if (message.isDeleted) return 'Message deleted';
  if (message.type == MessageType.image) return 'Photo';
  return message.text ?? 'New message';
}

final class _RetryState extends StatelessWidget {
  const _RetryState({required this.message, required this.onRetry});
  final String message;
  final Future<void> Function() onRetry;

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(message, textAlign: TextAlign.center),
          const SizedBox(height: 12),
          FilledButton(onPressed: onRetry, child: const Text('Try again')),
        ],
      ),
    ),
  );
}

Future<void> _showCreateSheet(BuildContext context, ChatController chat) async {
  final result = await showModalBottomSheet<ConversationDetail>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (_) => _CreateConversationSheet(chat: chat),
  );
  if (context.mounted && result != null) {
    context.push('/app/conversations/${result.id}');
  }
}

final class _CreateConversationSheet extends StatefulWidget {
  const _CreateConversationSheet({required this.chat});
  final ChatController chat;

  @override
  State<_CreateConversationSheet> createState() =>
      _CreateConversationSheetState();
}

final class _CreateConversationSheetState
    extends State<_CreateConversationSheet> {
  final _query = TextEditingController();
  final _title = TextEditingController();
  final _selected = <String>{};
  bool _group = false;

  @override
  void dispose() {
    _query.dispose();
    _title.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
    animation: widget.chat,
    builder: (context, _) => Padding(
      padding: EdgeInsets.fromLTRB(
        20,
        16,
        20,
        MediaQuery.viewInsetsOf(context).bottom + 20,
      ),
      child: SizedBox(
        height: MediaQuery.sizeOf(context).height * .72,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SegmentedButton<bool>(
              segments: const [
                ButtonSegment(value: false, label: Text('Direct')),
                ButtonSegment(value: true, label: Text('Group')),
              ],
              selected: {_group},
              onSelectionChanged: (value) => setState(() {
                _group = value.first;
                _selected.clear();
              }),
            ),
            if (_group) ...[
              const SizedBox(height: 12),
              TextField(
                controller: _title,
                maxLength: 200,
                decoration: const InputDecoration(labelText: 'Group name'),
              ),
            ],
            const SizedBox(height: 8),
            TextField(
              controller: _query,
              decoration: const InputDecoration(
                labelText: 'Find people',
                prefixIcon: Icon(Icons.search),
              ),
              onChanged: widget.chat.searchUsers,
            ),
            const SizedBox(height: 8),
            Expanded(
              child: widget.chat.searching
                  ? const Center(child: CircularProgressIndicator())
                  : ListView(
                      children: widget.chat.searchResults.map((user) {
                        final checked = _selected.contains(user.id);
                        return CheckboxListTile(
                          value: checked,
                          title: Text(user.username),
                          subtitle: Text(user.email),
                          onChanged: (_) => setState(() {
                            if (_group) {
                              checked
                                  ? _selected.remove(user.id)
                                  : _selected.add(user.id);
                            } else {
                              _selected
                                ..clear()
                                ..add(user.id);
                            }
                          }),
                        );
                      }).toList(),
                    ),
            ),
            FilledButton(
              onPressed: widget.chat.submitting || _selected.isEmpty
                  ? null
                  : () async {
                      final result = _group
                          ? await widget.chat.createGroup(
                              _title.text,
                              _selected.toList(),
                            )
                          : await widget.chat.createDirect(_selected.first);
                      if (context.mounted && result != null) {
                        Navigator.pop(context, result);
                      }
                    },
              child: Text(_group ? 'Create group' : 'Open conversation'),
            ),
          ],
        ),
      ),
    ),
  );
}
