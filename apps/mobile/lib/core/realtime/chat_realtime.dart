import 'package:realtime_chat_mobile/features/conversations/domain/chat_models.dart';

enum RealtimeConnectionStatus {
  disconnected,
  connecting,
  connected,
  reconnecting,
}

const chatRealtimeEventNames = <String>[
  'message.created',
  'message.updated',
  'message.deleted',
  'message.receipt-updated',
  'conversation.created',
  'conversation.updated',
  'conversation.removed',
  'presence.changed',
];

final class ChatRealtimeEvent {
  const ChatRealtimeEvent({
    required this.name,
    this.conversationId,
    this.messageId,
    this.senderUserId,
    this.presenceUserId,
    this.isOnline,
    this.occurredAt,
    this.message,
    this.conversation,
  });
  final String name;
  final String? conversationId;
  final String? messageId;
  final String? senderUserId;
  final String? presenceUserId;
  final bool? isOnline;
  final DateTime? occurredAt;
  final ChatMessage? message;
  final ConversationDetail? conversation;
}

abstract interface class ChatRealtimeClient {
  Stream<ChatRealtimeEvent> get events;
  Stream<RealtimeConnectionStatus> get connectionStates;
  Stream<void> get reconnected;
  RealtimeConnectionStatus get currentStatus;
  Future<void> connect();
  Future<void> disconnect();
}
