import 'dart:async';

import 'package:realtime_chat_mobile/core/network/access_token_store.dart';
import 'package:realtime_chat_mobile/core/realtime/chat_realtime.dart';
import 'package:realtime_chat_mobile/features/conversations/data/chat_json.dart';
import 'package:realtime_chat_mobile/features/conversations/domain/chat_models.dart';
import 'package:realtime_chat_mobile/shared/guid.dart';
import 'package:signalr_netcore/signalr_client.dart';

ChatRealtimeEvent? parseRealtimeEvent(String name, Object? payload) {
  if (!chatRealtimeEventNames.contains(name) || payload is! Map) return null;
  final json = Map<String, Object?>.from(payload);
  if (name == 'presence.changed') {
    final userId = normalizeGuid(
      json['userId'] is String ? json['userId'] as String : null,
    );
    final online = json['isOnline'];
    final occurred = json['occurredAt'];
    final date = occurred is String
        ? DateTime.tryParse(occurred)?.toUtc()
        : null;
    if (userId == null || online is! bool || date == null) return null;
    return ChatRealtimeEvent(
      name: name,
      presenceUserId: userId,
      isOnline: online,
      occurredAt: date,
    );
  }

  final conversationId = normalizeGuid(
    json['conversationId'] is String ? json['conversationId'] as String : null,
  );
  if (conversationId == null) return null;
  String? messageId;
  String? senderUserId;
  ChatMessage? parsedMessage;
  ConversationDetail? parsedConversation;
  if (name == 'message.created' || name == 'message.updated') {
    final message = json['message'];
    if (message is! Map) return null;
    final messageJson = Map<String, Object?>.from(message);
    messageId = normalizeGuid(
      messageJson['id'] is String ? messageJson['id'] as String : null,
    );
    final sender = messageJson['sender'];
    if (sender is Map) {
      final senderJson = Map<String, Object?>.from(sender);
      senderUserId = normalizeGuid(
        senderJson['userId'] is String ? senderJson['userId'] as String : null,
      );
    }
    try {
      parsedMessage = parseMessage(messageJson);
    } on FormatException {
      return null;
    }
  } else if (name == 'message.deleted' || name == 'message.receipt-updated') {
    messageId = normalizeGuid(
      json['messageId'] is String ? json['messageId'] as String : null,
    );
    if (name == 'message.deleted' && json['message'] is Map) {
      try {
        parsedMessage = parseMessage(json['message']);
        senderUserId = parsedMessage.sender.userId;
      } on FormatException {
        return null;
      }
    }
  } else if (name == 'conversation.created' || name == 'conversation.updated') {
    if (json['conversation'] is! Map) return null;
    try {
      parsedConversation = parseConversationDetail(json['conversation']);
    } on FormatException {
      return null;
    }
  }
  if (name.startsWith('message.') && messageId == null) return null;
  return ChatRealtimeEvent(
    name: name,
    conversationId: conversationId,
    messageId: messageId,
    senderUserId: senderUserId,
    message: parsedMessage,
    conversation: parsedConversation,
  );
}

final class SignalRChatRealtimeClient implements ChatRealtimeClient {
  SignalRChatRealtimeClient({
    required this.hubUrl,
    required AccessTokenStore accessTokenStore,
    // ignore: prefer_initializing_formals
  }) : _accessTokenStore = accessTokenStore;

  final String hubUrl;
  final AccessTokenStore _accessTokenStore;
  final StreamController<ChatRealtimeEvent> _events =
      StreamController<ChatRealtimeEvent>.broadcast();
  final StreamController<RealtimeConnectionStatus> _states =
      StreamController<RealtimeConnectionStatus>.broadcast();
  final StreamController<void> _reconnected =
      StreamController<void>.broadcast();
  HubConnection? _connection;
  int _generation = 0;
  RealtimeConnectionStatus _status = RealtimeConnectionStatus.disconnected;

  @override
  Stream<ChatRealtimeEvent> get events => _events.stream;
  @override
  Stream<RealtimeConnectionStatus> get connectionStates => _states.stream;
  @override
  Stream<void> get reconnected => _reconnected.stream;
  @override
  RealtimeConnectionStatus get currentStatus => _status;

  @override
  Future<void> connect() async {
    final generation = ++_generation;
    await disconnect(incrementGeneration: false);
    if (generation != _generation) return;
    _setStatus(RealtimeConnectionStatus.connecting);
    final connection = HubConnectionBuilder()
        .withUrl(
          hubUrl,
          options: HttpConnectionOptions(
            accessTokenFactory: () async => _accessTokenStore.value ?? '',
            logMessageContent: false,
            requestTimeout: 15000,
          ),
        )
        .withAutomaticReconnect(retryDelays: const [0, 2000, 5000, 10000])
        .build();
    _connection = connection;
    for (final name in chatRealtimeEventNames) {
      connection.on(name, (arguments) {
        if (_connection != connection || generation != _generation) return;
        final event = parseRealtimeEvent(name, arguments?.firstOrNull);
        if (event != null) _events.add(event);
      });
    }
    connection.onreconnecting(
      ({error}) => _setIfCurrent(
        connection,
        generation,
        RealtimeConnectionStatus.reconnecting,
      ),
    );
    connection.onreconnected(({connectionId}) {
      if (_connection != connection || generation != _generation) return;
      _setStatus(RealtimeConnectionStatus.connected);
      _reconnected.add(null);
    });
    connection.onclose(({error}) {
      _setIfCurrent(
        connection,
        generation,
        RealtimeConnectionStatus.disconnected,
      );
    });
    try {
      await connection.start();
      if (_connection == connection && generation == _generation) {
        _setStatus(RealtimeConnectionStatus.connected);
      }
    } on Object {
      if (_connection == connection && generation == _generation) {
        _connection = null;
        _setStatus(RealtimeConnectionStatus.disconnected);
      }
    }
  }

  @override
  Future<void> disconnect({bool incrementGeneration = true}) async {
    if (incrementGeneration) ++_generation;
    final connection = _connection;
    _connection = null;
    _setStatus(RealtimeConnectionStatus.disconnected);
    try {
      await connection?.stop();
    } on Object {
      // Local teardown remains authoritative.
    }
  }

  void _setIfCurrent(
    HubConnection connection,
    int generation,
    RealtimeConnectionStatus status,
  ) {
    if (_connection == connection && generation == _generation) {
      _setStatus(status);
    }
  }

  void _setStatus(RealtimeConnectionStatus status) {
    if (_status == status) return;
    _status = status;
    _states.add(status);
  }
}
