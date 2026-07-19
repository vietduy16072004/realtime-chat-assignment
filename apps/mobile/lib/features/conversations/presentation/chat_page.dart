import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter/services.dart';
import 'package:realtime_chat_mobile/app/providers.dart';
import 'package:realtime_chat_mobile/features/conversations/domain/chat_models.dart';
import 'package:realtime_chat_mobile/features/conversations/presentation/chat_controller.dart';

final class ChatPage extends ConsumerStatefulWidget {
  const ChatPage({required this.conversationId, super.key});
  final String conversationId;

  @override
  ConsumerState<ChatPage> createState() => _ChatPageState();
}

final class _ChatPageState extends ConsumerState<ChatPage> {
  final _composer = TextEditingController();
  late final ChatController _chat;

  @override
  void initState() {
    super.initState();
    _chat = ref.read(chatControllerProvider);
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      final user = ref.read(sessionControllerProvider).state.user;
      final chat = ref.read(chatControllerProvider);
      if (user != null) await chat.initialize(user.id);
      if (mounted) await chat.selectConversation(widget.conversationId);
    });
  }

  @override
  void didUpdateWidget(covariant ChatPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.conversationId != widget.conversationId) {
      ref
          .read(chatControllerProvider)
          .selectConversation(widget.conversationId);
    }
  }

  @override
  void dispose() {
    _composer.dispose();
    if (_chat.selectedConversation?.id == widget.conversationId) {
      _chat.clearSelection(notify: false);
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final chat = ref.watch(chatControllerProvider);
    return ListenableBuilder(
      listenable: chat,
      builder: (context, _) {
        final conversation = chat.selectedConversation;
        return Scaffold(
          appBar: AppBar(
            title: Text(
              conversation?.displayTitle(chat.currentUserId ?? '') ?? 'Chat',
            ),
            actions: [
              if (conversation != null)
                IconButton(
                  tooltip: 'Conversation information',
                  icon: const Icon(Icons.info_outline),
                  onPressed: () => _showInformation(context, chat),
                ),
            ],
          ),
          body: SafeArea(
            child: conversation == null
                ? _unavailable(chat)
                : Column(
                    children: [
                      if (chat.errorMessage != null)
                        MaterialBanner(
                          content: Text(chat.errorMessage!),
                          actions: [
                            TextButton(
                              onPressed: () => chat.selectConversation(
                                widget.conversationId,
                              ),
                              child: const Text('Retry'),
                            ),
                          ],
                        ),
                      Expanded(child: _Timeline(chat: chat)),
                      _Composer(controller: _composer, chat: chat),
                    ],
                  ),
          ),
        );
      },
    );
  }

  Widget _unavailable(ChatController chat) {
    if (chat.loadingMessages) {
      return const Center(child: CircularProgressIndicator());
    }
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Text(chat.errorMessage ?? 'Conversation unavailable.'),
      ),
    );
  }
}

final class _Timeline extends StatelessWidget {
  const _Timeline({required this.chat});
  final ChatController chat;

  @override
  Widget build(BuildContext context) {
    if (chat.loadingMessages && chat.messages.isEmpty) {
      return const Center(child: CircularProgressIndicator());
    }
    if (chat.messages.isEmpty) {
      return const Center(child: Text('No messages yet. Say hello!'));
    }
    return ListView.builder(
      reverse: true,
      padding: const EdgeInsets.all(12),
      itemCount: chat.messages.length + (chat.hasMoreMessages ? 1 : 0),
      itemBuilder: (context, index) {
        if (index == chat.messages.length) {
          return Center(
            child: TextButton.icon(
              onPressed: chat.loadingOlderMessages
                  ? null
                  : chat.loadOlderMessages,
              icon: chat.loadingOlderMessages
                  ? const SizedBox.square(
                      dimension: 16,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.history),
              label: const Text('Load older messages'),
            ),
          );
        }
        final message = chat.messages[chat.messages.length - 1 - index];
        return _MessageBubble(message: message, chat: chat);
      },
    );
  }
}

final class _MessageBubble extends StatelessWidget {
  const _MessageBubble({required this.message, required this.chat});
  final ChatMessage message;
  final ChatController chat;

  @override
  Widget build(BuildContext context) {
    if (message.type == MessageType.system) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: Text(
          message.text ?? 'Conversation updated',
          textAlign: TextAlign.center,
          style: Theme.of(context).textTheme.bodySmall,
        ),
      );
    }
    final mine = message.sender.userId == chat.currentUserId;
    final hasActions =
        chat.canReply(message) ||
        chat.canEdit(message) ||
        chat.canDelete(message);
    return Align(
      alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
      child: GestureDetector(
        onLongPress: hasActions
            ? () => _showMessageActions(context, chat, message)
            : null,
        child: Card(
          color: mine ? Theme.of(context).colorScheme.primaryContainer : null,
          margin: const EdgeInsets.symmetric(vertical: 4),
          child: ConstrainedBox(
            constraints: BoxConstraints(
              maxWidth: MediaQuery.sizeOf(context).width * .78,
            ),
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    mine ? 'You' : message.sender.username,
                    style: const TextStyle(fontWeight: FontWeight.bold),
                  ),
                  if (message.replyTo != null) ...[
                    const SizedBox(height: 6),
                    _ReplyPreview(preview: message.replyTo!),
                  ],
                  const SizedBox(height: 6),
                  if (chat.editingMessage?.id == message.id)
                    _InlineMessageEditor(chat: chat, message: message)
                  else if (message.isDeleted)
                    const Text(
                      'Message deleted',
                      style: TextStyle(fontStyle: FontStyle.italic),
                    )
                  else ...[
                    if (message.type == MessageType.image &&
                        message.media != null)
                      _AuthenticatedImage(
                        mediaAssetId: message.media!.id,
                        chat: chat,
                      ),
                    if (message.text?.isNotEmpty ?? false) Text(message.text!),
                  ],
                  if (message.editedAt != null && !message.isDeleted)
                    Text(
                      'Edited',
                      style: Theme.of(context).textTheme.labelSmall,
                    ),
                  if (mine && !message.isDeleted) ...[
                    const SizedBox(height: 4),
                    Text(
                      'Read ${message.receiptSummary.readCount} of '
                      '${message.receiptSummary.recipientCount}',
                      style: Theme.of(context).textTheme.labelSmall,
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

final class _ReplyPreview extends StatelessWidget {
  const _ReplyPreview({required this.preview});
  final ReplyMessagePreview preview;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(8),
    decoration: BoxDecoration(
      border: Border(
        left: BorderSide(
          color: Theme.of(context).colorScheme.primary,
          width: 3,
        ),
      ),
      color: Theme.of(context).colorScheme.surfaceContainerHighest,
    ),
    child: Text(
      preview.isDeleted
          ? 'Message deleted'
          : preview.type == MessageType.image
          ? '${preview.senderUsername}: Photo'
          : '${preview.senderUsername}: ${preview.text ?? ''}',
      maxLines: 2,
      overflow: TextOverflow.ellipsis,
    ),
  );
}

final class _AuthenticatedImage extends StatelessWidget {
  const _AuthenticatedImage({required this.mediaAssetId, required this.chat});
  final String mediaAssetId;
  final ChatController chat;

  @override
  Widget build(BuildContext context) => FutureBuilder<Uint8List?>(
    future: chat.loadImage(mediaAssetId),
    builder: (context, snapshot) {
      if (snapshot.hasData) {
        return Padding(
          padding: const EdgeInsets.only(bottom: 6),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(8),
            child: Image.memory(
              snapshot.data!,
              fit: BoxFit.cover,
              errorBuilder: (_, _, _) => const Text('Image unavailable'),
            ),
          ),
        );
      }
      if (snapshot.connectionState == ConnectionState.done) {
        return const Text('Image unavailable');
      }
      return const SizedBox.square(
        dimension: 32,
        child: CircularProgressIndicator(strokeWidth: 2),
      );
    },
  );
}

final class _InlineMessageEditor extends StatefulWidget {
  const _InlineMessageEditor({required this.chat, required this.message});
  final ChatController chat;
  final ChatMessage message;

  @override
  State<_InlineMessageEditor> createState() => _InlineMessageEditorState();
}

final class _InlineMessageEditorState extends State<_InlineMessageEditor> {
  late final TextEditingController _controller;

  @override
  void initState() {
    super.initState();
    _controller = TextEditingController(text: widget.message.text);
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final value = _controller.text.trim();
    if (value.isEmpty || value == widget.message.text) return;
    await widget.chat.editMessage(widget.message, value);
  }

  @override
  Widget build(BuildContext context) => CallbackShortcuts(
    bindings: {const SingleActivator(LogicalKeyboardKey.enter): _save},
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        Expanded(
          child: TextField(
            controller: _controller,
            autofocus: true,
            minLines: 1,
            maxLines: 5,
            maxLength: 4000,
            textInputAction: TextInputAction.newline,
            decoration: const InputDecoration(
              labelText: 'Edit message',
              counterText: '',
            ),
          ),
        ),
        IconButton(
          tooltip: 'Cancel message edit',
          onPressed: widget.chat.submitting ? null : widget.chat.cancelEdit,
          icon: const Icon(Icons.close),
        ),
        IconButton(
          tooltip: 'Save edited message',
          onPressed: widget.chat.submitting ? null : _save,
          icon: const Icon(Icons.check),
        ),
      ],
    ),
  );
}

final class _Composer extends StatelessWidget {
  const _Composer({required this.controller, required this.chat});
  final TextEditingController controller;
  final ChatController chat;

  @override
  Widget build(BuildContext context) => Material(
    elevation: 6,
    child: Padding(
      padding: const EdgeInsets.fromLTRB(8, 6, 8, 8),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (chat.replyTo != null)
            ListTile(
              dense: true,
              title: const Text('Replying to'),
              subtitle: _ReplyPreview(preview: chat.replyTo!),
              trailing: IconButton(
                tooltip: 'Cancel reply',
                onPressed: chat.cancelReply,
                icon: const Icon(Icons.close),
              ),
            ),
          if (chat.failedTextSend != null)
            ListTile(
              dense: true,
              title: const Text('Message not sent'),
              trailing: TextButton(
                onPressed: chat.submitting ? null : chat.retryFailedText,
                child: const Text('Retry'),
              ),
            ),
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              IconButton(
                tooltip: 'Choose photo',
                onPressed: chat.submitting ? null : chat.pickAndSendImage,
                icon: const Icon(Icons.photo_outlined),
              ),
              Expanded(
                child: TextField(
                  controller: controller,
                  minLines: 1,
                  maxLines: 5,
                  maxLength: 4000,
                  textInputAction: TextInputAction.newline,
                  decoration: const InputDecoration(
                    hintText: 'Write a message',
                    counterText: '',
                  ),
                ),
              ),
              IconButton.filled(
                tooltip: 'Send message',
                onPressed: chat.submitting
                    ? null
                    : () async {
                        if (controller.text.trim().isEmpty) return;
                        if (await chat.sendText(controller.text)) {
                          controller.clear();
                        }
                      },
                icon: const Icon(Icons.send),
              ),
            ],
          ),
        ],
      ),
    ),
  );
}

enum _MessageAction { reply, edit, delete }

Future<void> _showMessageActions(
  BuildContext context,
  ChatController chat,
  ChatMessage message,
) async {
  final action = await showModalBottomSheet<_MessageAction>(
    context: context,
    useSafeArea: true,
    builder: (sheetContext) => Wrap(
      children: [
        if (chat.canReply(message))
          ListTile(
            leading: const Icon(Icons.reply),
            title: const Text('Reply'),
            onTap: () => Navigator.pop(sheetContext, _MessageAction.reply),
          ),
        if (chat.canEdit(message))
          ListTile(
            leading: const Icon(Icons.edit_outlined),
            title: const Text('Edit'),
            onTap: () => Navigator.pop(sheetContext, _MessageAction.edit),
          ),
        if (chat.canDelete(message))
          ListTile(
            leading: const Icon(Icons.delete_outline),
            title: const Text('Delete'),
            onTap: () => Navigator.pop(sheetContext, _MessageAction.delete),
          ),
      ],
    ),
  );
  if (!context.mounted || action == null) return;
  switch (action) {
    case _MessageAction.reply:
      chat.setReply(message);
    case _MessageAction.edit:
      chat.beginEdit(message);
    case _MessageAction.delete:
      chat.requestDelete(message);
      final confirmed = await _confirm(context, 'Delete this message?');
      if (confirmed) {
        await chat.deleteMessage(message);
      } else {
        chat.cancelDelete();
      }
  }
}

Future<bool> _confirm(BuildContext context, String message) async =>
    await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        content: Text(message),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: const Text('Confirm'),
          ),
        ],
      ),
    ) ??
    false;

Future<void> _showInformation(BuildContext context, ChatController chat) =>
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => _ConversationInformation(chat: chat),
    );

final class _ConversationInformation extends StatelessWidget {
  const _ConversationInformation({required this.chat});
  final ChatController chat;

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
    animation: chat,
    builder: (context, _) {
      final detail = chat.selectedConversation;
      if (detail == null) return const _CloseModalAfterFrame();
      return SizedBox(
        height: MediaQuery.sizeOf(context).height * .85,
        child: Column(
          children: [
            ListTile(
              title: Text(
                detail.displayTitle(chat.currentUserId ?? ''),
                style: Theme.of(context).textTheme.titleLarge,
              ),
              subtitle: Text('${detail.activeMembers.length} members'),
              trailing: IconButton(
                tooltip: 'Close information',
                onPressed: () => Navigator.pop(context),
                icon: const Icon(Icons.close),
              ),
            ),
            if (detail.type == ConversationType.group)
              Wrap(
                spacing: 8,
                children: [
                  if (detail.isOwner) ...[
                    ActionChip(
                      avatar: const Icon(Icons.edit_outlined),
                      label: const Text('Rename'),
                      onPressed: () =>
                          _rename(context, chat, detail.title ?? ''),
                    ),
                    ActionChip(
                      avatar: const Icon(Icons.person_add_alt),
                      label: const Text('Add member'),
                      onPressed: () => _addMember(context, chat, detail),
                    ),
                  ] else
                    ActionChip(
                      avatar: const Icon(Icons.exit_to_app),
                      label: const Text('Leave group'),
                      onPressed: () async {
                        if (await _confirm(context, 'Leave this group?')) {
                          await chat.leaveGroup();
                        }
                      },
                    ),
                ],
              ),
            const Divider(),
            Expanded(
              child: ListView(
                children: detail.activeMembers.map((member) {
                  final online = chat.presenceByUserId[member.userId] == true;
                  return ListTile(
                    leading: CircleAvatar(
                      child: Icon(
                        online ? Icons.circle : Icons.person_outline,
                        color: online ? Colors.green : null,
                        size: online ? 12 : 24,
                      ),
                    ),
                    title: Text(member.username),
                    subtitle: Text(
                      '${member.email}\n${online ? 'Online' : 'Offline'}',
                    ),
                    isThreeLine: true,
                    trailing:
                        detail.isOwner && member.userId != chat.currentUserId
                        ? PopupMenuButton<String>(
                            onSelected: (action) async {
                              if (action == 'remove' &&
                                  await _confirm(
                                    context,
                                    'Remove ${member.username}?',
                                  )) {
                                await chat.removeMember(member.userId);
                              }
                              if (!context.mounted) return;
                              if (action == 'transfer' &&
                                  await _confirm(
                                    context,
                                    'Transfer ownership to ${member.username}?',
                                  )) {
                                await chat.transferOwnership(member.userId);
                              }
                            },
                            itemBuilder: (_) => const [
                              PopupMenuItem(
                                value: 'transfer',
                                child: Text('Transfer ownership'),
                              ),
                              PopupMenuItem(
                                value: 'remove',
                                child: Text('Remove member'),
                              ),
                            ],
                          )
                        : Text(member.role.name),
                  );
                }).toList(),
              ),
            ),
          ],
        ),
      );
    },
  );
}

final class _CloseModalAfterFrame extends StatefulWidget {
  const _CloseModalAfterFrame();

  @override
  State<_CloseModalAfterFrame> createState() => _CloseModalAfterFrameState();
}

final class _CloseModalAfterFrameState extends State<_CloseModalAfterFrame> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) Navigator.maybePop(context);
    });
  }

  @override
  Widget build(BuildContext context) => const SizedBox.shrink();
}

Future<void> _rename(
  BuildContext context,
  ChatController chat,
  String currentTitle,
) => showDialog<void>(
  context: context,
  builder: (_) => _RenameGroupDialog(chat: chat, currentTitle: currentTitle),
);

final class _RenameGroupDialog extends StatefulWidget {
  const _RenameGroupDialog({required this.chat, required this.currentTitle});
  final ChatController chat;
  final String currentTitle;

  @override
  State<_RenameGroupDialog> createState() => _RenameGroupDialogState();
}

final class _RenameGroupDialogState extends State<_RenameGroupDialog> {
  late final TextEditingController _controller;

  @override
  void initState() {
    super.initState();
    _controller = TextEditingController(text: widget.currentTitle);
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final title = _controller.text.trim();
    if (title.isEmpty || title == widget.currentTitle) return;
    final success = await widget.chat.renameGroup(title);
    if (success && mounted) Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
    animation: widget.chat,
    builder: (context, _) => AlertDialog(
      title: const Text('Rename group'),
      content: TextField(
        controller: _controller,
        maxLength: 200,
        autofocus: true,
        textInputAction: TextInputAction.done,
        onSubmitted: widget.chat.submitting ? null : (_) => _save(),
      ),
      actions: [
        IconButton(
          tooltip: 'Cancel group rename',
          onPressed: widget.chat.submitting
              ? null
              : () => Navigator.pop(context),
          icon: const Icon(Icons.close),
        ),
        IconButton(
          tooltip: 'Save group name',
          onPressed: widget.chat.submitting ? null : _save,
          icon: const Icon(Icons.check),
        ),
      ],
    ),
  );
}

Future<void> _addMember(
  BuildContext context,
  ChatController chat,
  ConversationDetail detail,
) => showDialog<void>(
  context: context,
  builder: (_) => _AddMemberDialog(chat: chat, initialDetail: detail),
);

final class _AddMemberDialog extends StatefulWidget {
  const _AddMemberDialog({required this.chat, required this.initialDetail});
  final ChatController chat;
  final ConversationDetail initialDetail;

  @override
  State<_AddMemberDialog> createState() => _AddMemberDialogState();
}

final class _AddMemberDialogState extends State<_AddMemberDialog> {
  final _query = TextEditingController();

  @override
  void dispose() {
    _query.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
    animation: widget.chat,
    builder: (context, _) {
      final detail = widget.chat.selectedConversation ?? widget.initialDetail;
      final activeIds = detail.activeMembers
          .map((member) => member.userId)
          .toSet();
      final candidates = widget.chat.searchResults
          .where((user) => !activeIds.contains(user.id))
          .toList();
      return AlertDialog(
        title: const Text('Add member'),
        content: SizedBox(
          width: 420,
          height: 360,
          child: Column(
            children: [
              TextField(
                controller: _query,
                autofocus: true,
                decoration: const InputDecoration(labelText: 'Find people'),
                onChanged: widget.chat.searchUsers,
              ),
              if (widget.chat.errorMessage != null)
                Text(
                  widget.chat.errorMessage!,
                  key: const ValueKey('add-member-error'),
                ),
              Expanded(
                child: ListView(
                  children: candidates
                      .map(
                        (user) => ListTile(
                          title: Text(user.username),
                          subtitle: Text(user.email),
                          trailing: const Icon(Icons.add),
                          enabled: !widget.chat.submitting,
                          onTap: widget.chat.submitting
                              ? null
                              : () async {
                                  final success = await widget.chat.addMember(
                                    user.id,
                                  );
                                  if (!mounted || !success) return;
                                  Navigator.pop(this.context);
                                },
                        ),
                      )
                      .toList(),
                ),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: widget.chat.submitting
                ? null
                : () => Navigator.pop(context),
            child: const Text('Cancel'),
          ),
        ],
      );
    },
  );
}
