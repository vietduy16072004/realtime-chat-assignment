import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:realtime_chat_mobile/core/errors/api_failure.dart';
import 'package:realtime_chat_mobile/core/realtime/chat_realtime.dart';
import 'package:realtime_chat_mobile/features/conversations/domain/chat_models.dart';
import 'package:realtime_chat_mobile/features/conversations/domain/chat_repository.dart';
import 'package:uuid/uuid.dart';

final class ChatController extends ChangeNotifier {
  ChatController({
    required ChatRepository repository,
    required ChatRealtimeClient realtime,
    required GalleryImagePicker imagePicker,
    Uuid uuid = const Uuid(),
    // The public constructor keeps dependency names readable at call sites.
    // ignore: prefer_initializing_formals
  }) : _repository = repository,
       // ignore: prefer_initializing_formals
       _realtime = realtime,
       // ignore: prefer_initializing_formals
       _imagePicker = imagePicker,
       // ignore: prefer_initializing_formals
       _uuid = uuid;

  final ChatRepository _repository;
  final ChatRealtimeClient _realtime;
  final GalleryImagePicker _imagePicker;
  final Uuid _uuid;

  String? currentUserId;
  List<ConversationSummary> conversations = const [];
  ConversationDetail? selectedConversation;
  List<ChatMessage> messages = const [];
  List<UserSearchResult> searchResults = const [];
  ReplyMessagePreview? replyTo;
  ChatMessage? editingMessage;
  ChatMessage? pendingDelete;
  FailedTextSend? failedTextSend;
  String? nextCursor;
  bool hasMoreMessages = false;
  bool loadingConversations = false;
  bool loadingMessages = false;
  bool loadingOlderMessages = false;
  bool submitting = false;
  bool searching = false;
  String? errorMessage;
  MediaAsset? generatedAiImage;
  Uint8List? generatedAiImageBytes;
  bool aiGenerating = false;
  bool aiSending = false;
  String? aiErrorMessage;
  String? aiErrorCode;
  RealtimeConnectionStatus realtimeStatus =
      RealtimeConnectionStatus.disconnected;
  final Map<String, bool> presenceByUserId = {};
  final Map<String, Uint8List> _imageCache = {};
  final Set<String> _submittedReceipts = {};
  final Set<String> _seenCreatedMessages = {};

  StreamSubscription<ChatRealtimeEvent>? _eventSubscription;
  StreamSubscription<RealtimeConnectionStatus>? _stateSubscription;
  StreamSubscription<void>? _reconnectSubscription;
  Timer? _resyncTimer;
  int _selectionGeneration = 0;
  int _aiOperationGeneration = 0;
  String? _initializedUserId;
  String? _initializingUserId;
  Future<void>? _initialization;

  Future<void> initialize(String userId) async {
    if (_initializedUserId == userId) return;
    final active = _initialization;
    if (_initializingUserId == userId && active != null) return active;
    final operation = _initializeUser(userId);
    _initializingUserId = userId;
    _initialization = operation;
    try {
      await operation;
    } finally {
      if (identical(_initialization, operation)) {
        _initialization = null;
        _initializingUserId = null;
      }
    }
  }

  Future<void> _initializeUser(String userId) async {
    await reset();
    _initializedUserId = userId;
    currentUserId = userId;
    _eventSubscription = _realtime.events.listen(_onRealtimeEvent);
    _stateSubscription = _realtime.connectionStates.listen((state) {
      realtimeStatus = state;
      if (state != RealtimeConnectionStatus.connected) presenceByUserId.clear();
      notifyListeners();
    });
    _reconnectSubscription = _realtime.reconnected.listen((_) => _resyncAll());
    await Future.wait([refreshConversations(), _realtime.connect()]);
  }

  Future<void> reset() async {
    await cancelAiGeneration(notify: false);
    _selectionGeneration++;
    _resyncTimer?.cancel();
    await _eventSubscription?.cancel();
    await _stateSubscription?.cancel();
    await _reconnectSubscription?.cancel();
    _eventSubscription = null;
    _stateSubscription = null;
    _reconnectSubscription = null;
    await _realtime.disconnect();
    _initializedUserId = null;
    currentUserId = null;
    conversations = const [];
    selectedConversation = null;
    messages = const [];
    searchResults = const [];
    replyTo = null;
    editingMessage = null;
    pendingDelete = null;
    failedTextSend = null;
    nextCursor = null;
    hasMoreMessages = false;
    presenceByUserId.clear();
    _imageCache.clear();
    _submittedReceipts.clear();
    _seenCreatedMessages.clear();
    errorMessage = null;
    loadingConversations = false;
    loadingMessages = false;
    loadingOlderMessages = false;
    searching = false;
    submitting = false;
    notifyListeners();
  }

  Future<void> refreshConversations() async {
    loadingConversations = true;
    errorMessage = null;
    notifyListeners();
    try {
      conversations = _reconcileConversationLists(
        await _repository.listConversations(),
        conversations,
      );
      _clearSelectedUnread();
    } on Object catch (error) {
      errorMessage = _safeMessage(error);
    } finally {
      loadingConversations = false;
      notifyListeners();
    }
  }

  Future<void> selectConversation(String conversationId) async {
    final generation = ++_selectionGeneration;
    selectedConversation = null;
    messages = const [];
    _imageCache.clear();
    replyTo = null;
    editingMessage = null;
    pendingDelete = null;
    failedTextSend = null;
    nextCursor = null;
    hasMoreMessages = false;
    loadingMessages = true;
    errorMessage = null;
    notifyListeners();
    try {
      final results = await Future.wait([
        _repository.getConversation(conversationId),
        _repository.loadMessages(conversationId),
      ]);
      if (generation != _selectionGeneration) return;
      selectedConversation = results[0] as ConversationDetail;
      final page = results[1] as MessagePage;
      _applyMessagePage(page, replace: true);
      _clearSelectedUnread();
      await _markVisibleMessagesRead();
    } on Object catch (error) {
      if (generation != _selectionGeneration) return;
      _handleSelectedError(error);
    } finally {
      if (generation == _selectionGeneration) {
        loadingMessages = false;
        notifyListeners();
      }
    }
  }

  void clearSelection({bool notify = true}) {
    unawaited(cancelAiGeneration(notify: false));
    _selectionGeneration++;
    selectedConversation = null;
    messages = const [];
    _imageCache.clear();
    replyTo = null;
    editingMessage = null;
    pendingDelete = null;
    failedTextSend = null;
    nextCursor = null;
    hasMoreMessages = false;
    if (notify) notifyListeners();
  }

  Future<void> loadOlderMessages() async {
    final conversation = selectedConversation;
    if (conversation == null || !hasMoreMessages || loadingOlderMessages) {
      return;
    }
    loadingOlderMessages = true;
    notifyListeners();
    try {
      final page = await _repository.loadMessages(
        conversation.id,
        cursor: nextCursor,
      );
      _applyMessagePage(page, replace: false);
      await _markVisibleMessagesRead();
    } on Object catch (error) {
      _handleSelectedError(error);
    } finally {
      loadingOlderMessages = false;
      notifyListeners();
    }
  }

  Future<void> searchUsers(String query) async {
    final normalized = query.trim();
    if (normalized.length < 2) {
      searchResults = const [];
      searching = false;
      notifyListeners();
      return;
    }
    searching = true;
    errorMessage = null;
    notifyListeners();
    try {
      searchResults = await _repository.searchUsers(normalized);
    } on Object catch (error) {
      searchResults = const [];
      errorMessage = _safeMessage(error);
    } finally {
      searching = false;
      notifyListeners();
    }
  }

  Future<ConversationDetail?> createDirect(String userId) =>
      _conversationCommand(() => _repository.createDirect(userId));

  Future<ConversationDetail?> createGroup(
    String title,
    List<String> memberIds,
  ) => _conversationCommand(() => _repository.createGroup(title, memberIds));

  Future<bool> renameGroup(String title) => _detailCommand(
    (conversation) => _repository.renameGroup(conversation.id, title),
  );

  Future<bool> addMember(String userId) => _detailCommand(
    (conversation) => _repository.addMember(conversation.id, userId),
  );

  Future<bool> removeMember(String userId) => _voidGroupCommand(
    (conversation) => _repository.removeMember(conversation.id, userId),
  );

  Future<bool> transferOwnership(String userId) => _voidGroupCommand(
    (conversation) => _repository.transferOwnership(conversation.id, userId),
  );

  Future<bool> leaveGroup() async {
    final conversation = selectedConversation;
    if (conversation == null || conversation.type != ConversationType.group) {
      return false;
    }
    if (conversation.isOwner) {
      errorMessage = 'Transfer ownership before leaving the group.';
      notifyListeners();
      return false;
    }
    final success = await _run(() => _repository.leaveGroup(conversation.id));
    if (success) {
      clearSelection();
      await refreshConversations();
    }
    return success;
  }

  void setReply(ChatMessage message) {
    if (!canReply(message)) return;
    editingMessage = null;
    pendingDelete = null;
    replyTo = ReplyMessagePreview(
      id: message.id,
      senderId: message.sender.userId,
      senderUsername: message.sender.username,
      text: message.text,
      isDeleted: message.isDeleted,
      type: message.type,
    );
    notifyListeners();
  }

  void cancelReply() {
    replyTo = null;
    notifyListeners();
  }

  bool canReply(ChatMessage message) =>
      selectedConversation?.id == message.conversationId &&
      !message.isDeleted &&
      (message.type == MessageType.text || message.type == MessageType.image);

  bool canEdit(ChatMessage message) =>
      selectedConversation?.id == message.conversationId &&
      message.sender.userId == currentUserId &&
      message.type == MessageType.text &&
      !message.isDeleted;

  bool canDelete(ChatMessage message) =>
      selectedConversation?.id == message.conversationId &&
      message.sender.userId == currentUserId &&
      (message.type == MessageType.text || message.type == MessageType.image) &&
      !message.isDeleted;

  void beginEdit(ChatMessage message) {
    if (!canEdit(message)) return;
    replyTo = null;
    pendingDelete = null;
    editingMessage = message;
    notifyListeners();
  }

  void cancelEdit() {
    if (submitting) return;
    editingMessage = null;
    notifyListeners();
  }

  void requestDelete(ChatMessage message) {
    if (!canDelete(message)) return;
    editingMessage = null;
    pendingDelete = message;
    notifyListeners();
  }

  void cancelDelete() {
    if (submitting) return;
    pendingDelete = null;
    notifyListeners();
  }

  Future<bool> sendText(String text) async {
    final conversation = selectedConversation;
    if (conversation == null || submitting) return false;
    final operation = FailedTextSend(
      conversationId: conversation.id,
      clientMessageId: _uuid.v4(),
      text: text.trim(),
      replyToMessageId: replyTo?.id,
    );
    return _sendTextOperation(operation);
  }

  Future<bool> retryFailedText() async {
    final failed = failedTextSend;
    if (failed == null || submitting) return false;
    return _sendTextOperation(failed);
  }

  Future<bool> _sendTextOperation(FailedTextSend operation) async {
    submitting = true;
    errorMessage = null;
    notifyListeners();
    try {
      final message = await _repository.sendText(
        operation.conversationId,
        operation.clientMessageId,
        operation.text,
        replyToMessageId: operation.replyToMessageId,
      );
      if (selectedConversation?.id != operation.conversationId) return true;
      _mergeMessages([message]);
      _applyMessageToConversations(message, incrementUnread: false);
      failedTextSend = null;
      replyTo = null;
      await refreshConversations();
      return true;
    } on Object catch (error) {
      failedTextSend = operation;
      _handleSelectedError(error);
      return false;
    } finally {
      submitting = false;
      notifyListeners();
    }
  }

  Future<bool> pickAndSendImage({String? caption}) async {
    final conversation = selectedConversation;
    if (conversation == null || submitting) return false;
    final selected = await _imagePicker.pickImage();
    if (selected == null) return false;
    MediaAsset? uploaded;
    submitting = true;
    errorMessage = null;
    notifyListeners();
    try {
      uploaded = await _repository.uploadImage(selected);
      final message = await _repository.sendImage(
        conversation.id,
        _uuid.v4(),
        uploaded.id,
        caption: caption,
        replyToMessageId: replyTo?.id,
      );
      if (selectedConversation?.id != conversation.id) return true;
      _mergeMessages([message]);
      _applyMessageToConversations(message, incrementUnread: false);
      replyTo = null;
      await refreshConversations();
      return true;
    } on Object catch (error) {
      _handleSelectedError(error);
      if (uploaded != null) {
        try {
          await _repository.deleteUnattachedImage(uploaded.id);
        } on Object {
          // Best-effort cleanup must not replace the original safe error.
        }
      }
      return false;
    } finally {
      submitting = false;
      notifyListeners();
    }
  }

  Future<bool> generateAiImage(String prompt) async {
    final conversation = selectedConversation;
    final normalized = prompt.trim();
    if (conversation == null || aiGenerating || aiSending) return false;
    if (normalized.isEmpty || normalized.length > 1000) {
      aiErrorMessage = 'AI image prompts must contain 1-1000 characters.';
      notifyListeners();
      return false;
    }
    final operation = ++_aiOperationGeneration;
    final previous = generatedAiImage;
    aiGenerating = true;
    aiErrorMessage = null;
    aiErrorCode = null;
    notifyListeners();
    MediaAsset? replacement;
    try {
      replacement = await _repository.generateAiImage(normalized);
      final bytes = await _repository.loadImage(replacement.id);
      if (bytes.isEmpty) throw StateError('Generated image was empty.');
      if (operation != _aiOperationGeneration ||
          selectedConversation?.id != conversation.id) {
        await _bestEffortDelete(replacement.id);
        return false;
      }
      generatedAiImage = replacement;
      generatedAiImageBytes = bytes;
      if (previous != null && previous.id != replacement.id) {
        await _bestEffortDelete(previous.id);
      }
      return true;
    } on Object catch (error) {
      if (replacement != null && replacement.id != previous?.id) {
        await _bestEffortDelete(replacement.id);
      }
      if (operation == _aiOperationGeneration) {
        aiErrorMessage = _safeMessage(error);
        aiErrorCode = error is ApiFailure ? error.code : null;
      }
      return false;
    } finally {
      if (operation == _aiOperationGeneration) {
        aiGenerating = false;
        notifyListeners();
      }
    }
  }

  Future<bool> sendGeneratedAiImage() async {
    final conversation = selectedConversation;
    final asset = generatedAiImage;
    if (conversation == null || asset == null || aiGenerating || aiSending) {
      return false;
    }
    aiSending = true;
    aiErrorMessage = null;
    notifyListeners();
    try {
      final message = await _repository.sendImage(
        conversation.id,
        _uuid.v4(),
        asset.id,
        replyToMessageId: replyTo?.id,
      );
      if (selectedConversation?.id == conversation.id) {
        _mergeMessages([message]);
        _applyMessageToConversations(message, incrementUnread: false);
        generatedAiImage = null;
        generatedAiImageBytes = null;
        replyTo = null;
        await refreshConversations();
      }
      return true;
    } on Object catch (error) {
      aiErrorMessage = _safeMessage(error);
      return false;
    } finally {
      aiSending = false;
      notifyListeners();
    }
  }

  Future<void> cancelAiGeneration({bool notify = true}) async {
    _aiOperationGeneration++;
    final asset = generatedAiImage;
    generatedAiImage = null;
    generatedAiImageBytes = null;
    aiGenerating = false;
    aiSending = false;
    aiErrorMessage = null;
    aiErrorCode = null;
    if (notify) notifyListeners();
    if (asset != null) await _bestEffortDelete(asset.id);
  }

  Future<AiImageStatus> checkAiImageStatus() => _repository.getAiImageStatus();

  Future<void> _bestEffortDelete(String mediaAssetId) async {
    try {
      await _repository.deleteUnattachedImage(mediaAssetId);
    } on Object {
      // Server-side unattached-media cleanup is the fallback.
    }
  }

  Future<bool> editMessage(ChatMessage message, String text) async {
    final conversation = selectedConversation;
    if (conversation == null || !canEdit(message)) return false;
    final updated = await _valueCommand(
      () => _repository.editText(conversation.id, message.id, text),
    );
    if (updated == null) return false;
    _mergeMessages([updated]);
    _applyMessageToConversations(updated, incrementUnread: false);
    editingMessage = null;
    notifyListeners();
    return true;
  }

  Future<bool> deleteMessage(ChatMessage message) async {
    final conversation = selectedConversation;
    if (conversation == null || !canDelete(message)) return false;
    final success = await _run(
      () => _repository.deleteMessage(conversation.id, message.id),
    );
    if (success) {
      pendingDelete = null;
      await _resyncAll();
    }
    return success;
  }

  Future<Uint8List?> loadImage(String mediaAssetId) async {
    final cached = _imageCache[mediaAssetId];
    if (cached != null) return cached;
    try {
      final bytes = await _repository.loadImage(mediaAssetId);
      _imageCache[mediaAssetId] = bytes;
      return bytes;
    } on Object catch (error) {
      _handleSelectedError(error);
      return null;
    }
  }

  Future<ConversationDetail?> _conversationCommand(
    Future<ConversationDetail> Function() operation,
  ) async {
    final detail = await _valueCommand(operation);
    if (detail != null) {
      await refreshConversations();
      return detail;
    }
    return null;
  }

  Future<bool> _detailCommand(
    Future<ConversationDetail> Function(ConversationDetail) operation,
  ) async {
    final conversation = selectedConversation;
    if (conversation == null || !conversation.isOwner) return false;
    final detail = await _valueCommand(() => operation(conversation));
    if (detail != null) {
      selectedConversation = detail;
      _applyDetailToConversations(detail);
      notifyListeners();
      await _resyncAll();
      return true;
    }
    return false;
  }

  Future<bool> _voidGroupCommand(
    Future<void> Function(ConversationDetail) operation,
  ) async {
    final conversation = selectedConversation;
    if (conversation == null || !conversation.isOwner) return false;
    final success = await _run(() => operation(conversation));
    if (success) await _resyncAll();
    return success;
  }

  Future<T?> _valueCommand<T>(Future<T> Function() operation) async {
    submitting = true;
    errorMessage = null;
    notifyListeners();
    try {
      return await operation();
    } on Object catch (error) {
      _handleSelectedError(error);
      return null;
    } finally {
      submitting = false;
      notifyListeners();
    }
  }

  Future<bool> _run(Future<void> Function() operation) async {
    submitting = true;
    errorMessage = null;
    notifyListeners();
    try {
      await operation();
      return true;
    } on Object catch (error) {
      _handleSelectedError(error);
      return false;
    } finally {
      submitting = false;
      notifyListeners();
    }
  }

  void _onRealtimeEvent(ChatRealtimeEvent event) {
    if (event.name == 'presence.changed') {
      final id = event.presenceUserId;
      if (id != null && event.isOnline != null) {
        presenceByUserId[id] = event.isOnline!;
        notifyListeners();
      }
      return;
    }
    if (event.name == 'conversation.removed') {
      conversations = conversations
          .where((item) => item.id != event.conversationId)
          .toList();
      if (selectedConversation?.id == event.conversationId) clearSelection();
      notifyListeners();
      return;
    }
    final conversation = event.conversation;
    if (conversation != null) {
      if (selectedConversation?.id == conversation.id) {
        selectedConversation = conversation;
      }
      _applyDetailToConversations(conversation);
      notifyListeners();
    }
    final message = event.message;
    if (message != null) {
      final isSelected = selectedConversation?.id == message.conversationId;
      final createdKey = '${message.conversationId}:${message.id}';
      final firstCreatedDelivery =
          event.name != 'message.created' ||
          (_seenCreatedMessages.add(createdKey) &&
              !messages.any((item) => item.id == message.id) &&
              !conversations.any((item) => item.lastMessage?.id == message.id));
      if (isSelected) {
        _mergeMessages([message]);
        _reconcileActionTargets();
      }
      _applyMessageToConversations(
        message,
        incrementUnread:
            event.name == 'message.created' &&
            event.senderUserId != currentUserId &&
            !isSelected &&
            firstCreatedDelivery,
      );
      if (event.name == 'message.created' &&
          event.senderUserId != currentUserId) {
        _submitReceipt(message.conversationId, message.id, read: isSelected);
      }
      notifyListeners();
    } else if (event.name == 'message.created' &&
        event.senderUserId != currentUserId &&
        event.conversationId != null &&
        event.messageId != null) {
      final isSelected = selectedConversation?.id == event.conversationId;
      _submitReceipt(event.conversationId!, event.messageId!, read: isSelected);
    }
    _scheduleResync();
  }

  void _scheduleResync() {
    _resyncTimer?.cancel();
    _resyncTimer = Timer(const Duration(milliseconds: 120), _resyncAll);
  }

  Future<void> _resyncAll() async {
    await refreshConversations();
    await _resyncSelected();
  }

  Future<void> _resyncSelected() async {
    final id = selectedConversation?.id;
    if (id == null) return;
    try {
      final results = await Future.wait([
        _repository.getConversation(id),
        _repository.loadMessages(id),
      ]);
      selectedConversation = results[0] as ConversationDetail;
      _applyMessagePage(results[1] as MessagePage, replace: true);
      _applyDetailToConversations(selectedConversation!);
      _clearSelectedUnread();
      _reconcileActionTargets();
      await _markVisibleMessagesRead();
      notifyListeners();
    } on Object catch (error) {
      _handleSelectedError(error);
    }
  }

  void _applyMessagePage(MessagePage page, {required bool replace}) {
    nextCursor = page.nextCursor;
    hasMoreMessages = page.hasMore;
    if (replace) {
      messages = _deduplicateMessages(page.items);
    } else {
      _mergeMessages(page.items);
    }
  }

  void _mergeMessages(Iterable<ChatMessage> incoming) {
    messages = _deduplicateMessages([...messages, ...incoming]);
    notifyListeners();
  }

  void _applyDetailToConversations(ConversationDetail detail) {
    conversations = _deduplicateConversations(
      conversations.map(
        (item) => item.id == detail.id
            ? item.copyWith(
                title: detail.title,
                lastMessageAt: detail.lastMessageAt,
                currentUserRole: detail.currentUserRole,
                activeMembers: detail.activeMembers,
              )
            : item,
      ),
    );
  }

  void _applyMessageToConversations(
    ChatMessage message, {
    required bool incrementUnread,
  }) {
    conversations = _deduplicateConversations(
      conversations.map((item) {
        if (item.id != message.conversationId) return item;
        final active = selectedConversation?.id == item.id;
        final currentTime = item.lastMessage?.createdAt ?? item.lastMessageAt;
        final updatePreview =
            item.lastMessage?.id == message.id ||
            currentTime == null ||
            !message.createdAt.isBefore(currentTime);
        return item.copyWith(
          lastMessageAt: updatePreview ? message.createdAt : item.lastMessageAt,
          lastMessage: updatePreview
              ? message.toLastMessage()
              : item.lastMessage,
          unreadCount: active
              ? 0
              : incrementUnread
              ? item.unreadCount + 1
              : item.unreadCount,
        );
      }),
    );
  }

  void _clearSelectedUnread() {
    final selectedId = selectedConversation?.id;
    if (selectedId == null) return;
    conversations = conversations
        .map(
          (item) => item.id == selectedId && item.unreadCount != 0
              ? item.copyWith(unreadCount: 0)
              : item,
        )
        .toList();
  }

  void _reconcileActionTargets() {
    final byId = {for (final message in messages) message.id: message};
    final replyId = replyTo?.id;
    if (replyId != null) {
      final current = byId[replyId];
      replyTo = current == null || !canReply(current)
          ? null
          : ReplyMessagePreview(
              id: current.id,
              senderId: current.sender.userId,
              senderUsername: current.sender.username,
              text: current.text,
              isDeleted: current.isDeleted,
              type: current.type,
            );
    }
    final editId = editingMessage?.id;
    if (editId != null) {
      final current = byId[editId];
      editingMessage = current != null && canEdit(current) ? current : null;
    }
    final deleteId = pendingDelete?.id;
    if (deleteId != null) {
      final current = byId[deleteId];
      pendingDelete = current != null && canDelete(current) ? current : null;
    }
  }

  Future<void> _markVisibleMessagesRead() async {
    final conversationId = selectedConversation?.id;
    if (conversationId == null) return;
    for (final message in messages) {
      if (message.sender.userId != currentUserId) {
        await _submitReceipt(conversationId, message.id, read: true);
      }
    }
  }

  Future<void> _submitReceipt(
    String conversationId,
    String messageId, {
    required bool read,
  }) async {
    final key = '${read ? 'read' : 'delivered'}:$messageId';
    if (!_submittedReceipts.add(key)) return;
    try {
      if (read) {
        await _repository.markRead(conversationId, messageId);
      } else {
        await _repository.markDelivered(conversationId, messageId);
      }
    } on Object {
      _submittedReceipts.remove(key);
    }
  }

  void _handleSelectedError(Object error) {
    if (error is ApiFailure &&
        (error.statusCode == 403 || error.statusCode == 404)) {
      clearSelection();
    }
    errorMessage = _safeMessage(error);
    notifyListeners();
  }

  String _safeMessage(Object error) => error is ApiFailure
      ? error.displayMessage
      : error is ArgumentError
      ? error.message.toString()
      : 'Unable to complete the request. Please try again.';

  @override
  void dispose() {
    _resyncTimer?.cancel();
    _eventSubscription?.cancel();
    _stateSubscription?.cancel();
    _reconnectSubscription?.cancel();
    _realtime.disconnect();
    super.dispose();
  }
}

List<ConversationSummary> _deduplicateConversations(
  Iterable<ConversationSummary> items,
) {
  final byId = <String, ConversationSummary>{};
  for (final item in items) {
    byId[item.id] = item;
  }
  final result = byId.values.toList();
  result.sort(
    (left, right) => (right.lastMessageAt ?? right.createdAt).compareTo(
      left.lastMessageAt ?? left.createdAt,
    ),
  );
  return result;
}

List<ConversationSummary> _reconcileConversationLists(
  Iterable<ConversationSummary> fetched,
  Iterable<ConversationSummary> current,
) {
  final currentById = {for (final item in current) item.id: item};
  return _deduplicateConversations(
    fetched.map((item) {
      final existing = currentById[item.id];
      if (existing == null) return item;
      final fetchedTime = item.lastMessage?.createdAt ?? item.lastMessageAt;
      final existingTime =
          existing.lastMessage?.createdAt ?? existing.lastMessageAt;
      final keepExistingPreview =
          existingTime != null &&
          (fetchedTime == null || existingTime.isAfter(fetchedTime));
      return item.copyWith(
        lastMessageAt: keepExistingPreview
            ? existing.lastMessageAt
            : item.lastMessageAt,
        lastMessage: keepExistingPreview
            ? existing.lastMessage
            : item.lastMessage,
        unreadCount: keepExistingPreview
            ? item.unreadCount > existing.unreadCount
                  ? item.unreadCount
                  : existing.unreadCount
            : item.unreadCount,
      );
    }),
  );
}

List<ChatMessage> _deduplicateMessages(Iterable<ChatMessage> items) {
  final byId = <String, ChatMessage>{};
  for (final item in items) {
    byId[item.id] = item;
  }
  final result = byId.values.toList();
  result.sort((left, right) => left.createdAt.compareTo(right.createdAt));
  return result;
}
