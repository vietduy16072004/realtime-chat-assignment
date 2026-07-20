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

Future<void> _showAiImageSheet(
  BuildContext context,
  ChatController chat,
) async {
  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    isDismissible: false,
    enableDrag: false,
    builder: (_) => _AiImageSheet(chat: chat),
  );
  await chat.cancelAiGeneration();
}

final class _AiImageSheet extends StatefulWidget {
  const _AiImageSheet({required this.chat});
  final ChatController chat;

  @override
  State<_AiImageSheet> createState() => _AiImageSheetState();
}

final class _AiImageSheetState extends State<_AiImageSheet> {
  final _prompt = TextEditingController();
  AiImageStatus? _status;
  bool _statusLoading = false;
  String? _statusError;
  String? _generationMessage;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _checkStatus();
    });
  }

  @override
  void dispose() {
    _prompt.dispose();
    super.dispose();
  }

  Future<void> _cancel() async {
    await widget.chat.cancelAiGeneration();
    if (mounted) Navigator.pop(context);
  }

  Future<void> _send() async {
    final sent = await widget.chat.sendGeneratedAiImage();
    if (mounted && sent) Navigator.pop(context);
  }

  Future<void> _checkStatus() async {
    if (_statusLoading) return;
    setState(() {
      _statusLoading = true;
      _statusError = null;
    });
    try {
      final result = await widget.chat.checkAiImageStatus();
      if (!mounted) return;
      setState(() => _status = result);
    } on Object {
      if (!mounted) return;
      setState(() {
        _status = null;
        _statusError = 'OpenAI is temporarily unavailable.';
      });
    } finally {
      if (mounted) setState(() => _statusLoading = false);
    }
  }

  Future<void> _generate() async {
    final success = await widget.chat.generateAiImage(_prompt.text);
    if (!mounted) return;
    setState(() {
      if (success) {
        _status = _status?.copyWith(
          generationStatus: AiImageGenerationStatus.available,
        );
        _generationMessage = null;
        return;
      }
      final result = _generationFailure(widget.chat.aiErrorCode);
      _status = _status?.copyWith(generationStatus: result.$1);
      _generationMessage = result.$2;
    });
  }

  String _statusMessage() {
    final status = _status;
    if (status == null) return _statusError ?? '';
    if (!status.enabled ||
        !status.configured ||
        status.connectionStatus == AiImageConnectionStatus.disabled ||
        status.connectionStatus == AiImageConnectionStatus.notConfigured) {
      return 'AI image generation is not configured on the server.';
    }
    if (status.connectionStatus == AiImageConnectionStatus.invalidCredential) {
      return 'OpenAI authentication failed. Check the server configuration.';
    }
    if (status.connectionStatus == AiImageConnectionStatus.rateLimited) {
      return 'OpenAI connection checking is temporarily rate limited.';
    }
    if (status.connectionStatus ==
        AiImageConnectionStatus.providerUnavailable) {
      return 'OpenAI is temporarily unavailable.';
    }
    if (status.modelStatus == AiImageModelStatus.unavailable) {
      return 'OpenAI connection succeeded, but the configured image model is not available to this project.';
    }
    if (status.modelStatus == AiImageModelStatus.unknown) {
      return 'OpenAI connection succeeded, but model visibility could not be checked.';
    }
    return 'OpenAI connection succeeded. Image generation has not been verified.';
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.chat,
    builder: (context, _) {
      final chat = widget.chat;
      final busy = chat.aiGenerating || chat.aiSending;
      final promptValid =
          _prompt.text.trim().isNotEmpty && _prompt.text.trim().length <= 1000;
      final canGenerate =
          !_statusLoading &&
          _status?.connectionStatus == AiImageConnectionStatus.connected &&
          _status?.modelStatus == AiImageModelStatus.available;
      return PopScope(
        canPop: !busy,
        child: Padding(
          padding: EdgeInsets.fromLTRB(
            16,
            16,
            16,
            MediaQuery.viewInsetsOf(context).bottom + 16,
          ),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'Generate an AI image',
                  style: Theme.of(context).textTheme.headlineSmall,
                ),
                const SizedBox(height: 12),
                Semantics(
                  liveRegion: true,
                  child: Card(
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: _statusLoading
                          ? const Row(
                              children: [
                                SizedBox.square(
                                  dimension: 18,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                  ),
                                ),
                                SizedBox(width: 10),
                                Expanded(
                                  child: Text('Checking OpenAI connection…'),
                                ),
                              ],
                            )
                          : Row(
                              children: [
                                Expanded(child: Text(_statusMessage())),
                                if (_status == null ||
                                    _status?.connectionStatus !=
                                        AiImageConnectionStatus.connected ||
                                    _status?.modelStatus !=
                                        AiImageModelStatus.available)
                                  TextButton(
                                    onPressed: busy ? null : _checkStatus,
                                    child: const Text('Retry connection'),
                                  ),
                              ],
                            ),
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _prompt,
                  autofocus: true,
                  enabled: !busy && !_statusLoading,
                  minLines: 3,
                  maxLines: 5,
                  maxLength: 1000,
                  onChanged: (_) => setState(() {}),
                  decoration: const InputDecoration(
                    labelText: 'Describe the image',
                    hintText: 'A friendly robot helping a software team',
                    alignLabelWithHint: true,
                  ),
                ),
                if (chat.aiGenerating) ...[
                  const LinearProgressIndicator(),
                  const SizedBox(height: 8),
                  const Text('Generating one image…'),
                ],
                if (chat.generatedAiImageBytes case final bytes?) ...[
                  const SizedBox(height: 12),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(12),
                    child: Image.memory(
                      bytes,
                      fit: BoxFit.contain,
                      semanticLabel: 'Generated image preview',
                      errorBuilder: (_, _, _) =>
                          const Text('Image preview unavailable'),
                    ),
                  ),
                  const SizedBox(height: 6),
                  const Text(
                    '✨ AI-generated',
                    style: TextStyle(fontWeight: FontWeight.bold),
                  ),
                ],
                if (chat.aiErrorMessage case final error?) ...[
                  const SizedBox(height: 8),
                  Text(
                    _generationMessage ?? error,
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.error,
                    ),
                  ),
                ],
                const SizedBox(height: 16),
                Wrap(
                  alignment: WrapAlignment.end,
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    TextButton(
                      onPressed: busy ? null : _cancel,
                      child: const Text('Cancel'),
                    ),
                    FilledButton.tonal(
                      onPressed: busy || !promptValid || !canGenerate
                          ? null
                          : _generate,
                      child: Text(
                        chat.generatedAiImage == null
                            ? 'Generate'
                            : 'Regenerate',
                      ),
                    ),
                    if (chat.generatedAiImage != null)
                      FilledButton(
                        onPressed: busy ? null : _send,
                        child: Text(chat.aiSending ? 'Sending…' : 'Send'),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                Text(
                  'Generate and Regenerate can each create a billable provider request.',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              ],
            ),
          ),
        ),
      );
    },
  );
}

(AiImageGenerationStatus, String) _generationFailure(
  String? code,
) => switch (code) {
  'ai_image_quota_unavailable' => (
    AiImageGenerationStatus.quotaUnavailable,
    'OpenAI connection succeeded, but this project has no available quota for image generation.',
  ),
  'ai_image_verification_required' => (
    AiImageGenerationStatus.verificationRequired,
    'OpenAI connection succeeded, but this project is not currently authorized to generate images.',
  ),
  'ai_image_rate_limited' => (
    AiImageGenerationStatus.rateLimited,
    'OpenAI image generation is temporarily rate limited. Please retry explicitly later.',
  ),
  _ => (
    AiImageGenerationStatus.providerUnavailable,
    'OpenAI is temporarily unavailable. No automatic retry was made.',
  ),
};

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
                      if (conversation.hasAiAssistant)
                        Align(
                          alignment: Alignment.centerLeft,
                          child: Padding(
                            padding: const EdgeInsets.fromLTRB(12, 6, 12, 0),
                            child: ActionChip(
                              avatar: const Icon(Icons.smart_toy_outlined),
                              label: const Text('AI Assistant active'),
                              tooltip: 'About the AI Assistant',
                              onPressed: () =>
                                  _showAiAssistantInformation(context),
                            ),
                          ),
                        ),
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
      return Semantics(
        label: message.sender.isAiAssistant
            ? 'AI Assistant group update'
            : 'Group update',
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 10),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            mainAxisSize: MainAxisSize.min,
            children: [
              if (message.sender.isAiAssistant) ...[
                const Icon(Icons.smart_toy_outlined, size: 18),
                const SizedBox(width: 6),
              ],
              Flexible(
                child: Text(
                  message.text ?? 'Conversation updated',
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                    color: message.sender.isAiAssistant
                        ? Theme.of(context).colorScheme.primary
                        : null,
                    fontWeight: message.sender.isAiAssistant
                        ? FontWeight.w600
                        : null,
                  ),
                ),
              ),
            ],
          ),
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
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (message.sender.isAiAssistant) ...[
                        const Icon(
                          Icons.smart_toy_outlined,
                          size: 16,
                          semanticLabel: 'AI Assistant',
                        ),
                        const SizedBox(width: 4),
                      ],
                      Text(
                        mine ? 'You' : message.sender.username,
                        style: const TextStyle(fontWeight: FontWeight.bold),
                      ),
                      if (message.sender.isAiAssistant) ...[
                        const SizedBox(width: 6),
                        const Chip(
                          label: Text('AI Assistant'),
                          visualDensity: VisualDensity.compact,
                          materialTapTargetSize:
                              MaterialTapTargetSize.shrinkWrap,
                        ),
                      ],
                    ],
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
                        message.media != null) ...[
                      _AuthenticatedImage(
                        mediaAssetId: message.media!.id,
                        chat: chat,
                      ),
                      if (message.media!.isAiGenerated ||
                          message.media!.mediaOrigin == 'AiGenerated')
                        Text(
                          '✨ AI-generated',
                          semanticsLabel: 'AI-generated image',
                          style: Theme.of(context).textTheme.labelSmall
                              ?.copyWith(fontWeight: FontWeight.bold),
                        ),
                    ],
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
              IconButton(
                tooltip: 'Generate AI image',
                onPressed: chat.submitting
                    ? null
                    : () => _showAiImageSheet(context, chat),
                icon: const Icon(Icons.auto_awesome_outlined),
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

Future<void> _showAiAssistantInformation(
  BuildContext context,
) => showDialog<void>(
  context: context,
  builder: (context) => AlertDialog(
    icon: const Icon(Icons.smart_toy_outlined),
    title: const Text('AI Assistant'),
    content: const Text(
      'This group includes an AI assistant connected through MCP. '
      'It can be used by an authorized MCP client to inspect conversations, '
      'summarize threads, and join group chats.',
    ),
    actions: [
      TextButton(
        onPressed: () => Navigator.pop(context),
        child: const Text('Close'),
      ),
    ],
  ),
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
            if (detail.hasAiAssistant)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12),
                child: ActionChip(
                  avatar: const Icon(Icons.smart_toy_outlined),
                  label: const Text('AI Assistant active'),
                  tooltip: 'About the AI Assistant',
                  onPressed: () => _showAiAssistantInformation(context),
                ),
              ),
            const Divider(),
            Expanded(
              child: ListView(
                children: detail.activeMembers.map((member) {
                  final online = chat.presenceByUserId[member.userId] == true;
                  return ListTile(
                    leading: CircleAvatar(
                      child: Icon(
                        member.isAiAssistant
                            ? Icons.smart_toy_outlined
                            : online
                            ? Icons.circle
                            : Icons.person_outline,
                        color: online ? Colors.green : null,
                        size: online ? 12 : 24,
                      ),
                    ),
                    title: Row(
                      children: [
                        Expanded(child: Text(member.username)),
                        if (member.isAiAssistant)
                          const Chip(
                            label: Text('AI Assistant'),
                            visualDensity: VisualDensity.compact,
                            materialTapTargetSize:
                                MaterialTapTargetSize.shrinkWrap,
                          ),
                      ],
                    ),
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
