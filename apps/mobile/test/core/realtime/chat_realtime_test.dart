import 'package:flutter_test/flutter_test.dart';
import 'package:realtime_chat_mobile/core/realtime/chat_realtime.dart';
import 'package:realtime_chat_mobile/core/realtime/signalr_chat_realtime.dart';

import '../../support/chat_fakes.dart';

void main() {
  for (final name in chatRealtimeEventNames) {
    test('maps $name', () {
      final payload = name == 'presence.changed'
          ? {
              'userId': userId,
              'isOnline': true,
              'occurredAt': '2026-07-19T12:00:00Z',
            }
          : name == 'message.created' || name == 'message.updated'
          ? {'conversationId': conversationId, 'message': _messageJson}
          : name == 'conversation.created' || name == 'conversation.updated'
          ? {'conversationId': conversationId, 'conversation': _detailJson}
          : name == 'message.deleted' || name == 'message.receipt-updated'
          ? {'conversationId': conversationId, 'messageId': messageId}
          : {'conversationId': conversationId};
      final event = parseRealtimeEvent(name, payload);
      expect(event, isNotNull);
      expect(event?.name, name);
      if (name == 'message.created') expect(event?.message?.id, messageId);
      if (name == 'conversation.updated') {
        expect(event?.conversation?.title, 'Team');
      }
    });
  }

  test('fails closed for malformed or unknown events', () {
    expect(parseRealtimeEvent('unknown', const {}), isNull);
    expect(parseRealtimeEvent('message.created', const {}), isNull);
  });
}

final _messageJson = <String, Object?>{
  'id': messageId,
  'conversationId': conversationId,
  'clientMessageId': '66666666-6666-4666-8666-666666666666',
  'type': 'Text',
  'sender': {'userId': otherId, 'username': 'bob', 'email': 'bob@example.test'},
  'text': 'hello',
  'replyTo': null,
  'createdAt': '2026-07-19T12:00:00Z',
  'editedAt': null,
  'deletedAt': null,
  'isDeleted': false,
  'receiptSummary': {'recipientCount': 1, 'deliveredCount': 0, 'readCount': 0},
  'media': null,
};

final _detailJson = <String, Object?>{
  'id': conversationId,
  'type': 'Group',
  'title': 'Team',
  'createdAt': '2026-07-19T12:00:00Z',
  'lastMessageAt': '2026-07-19T12:00:00Z',
  'currentUserRole': 'Owner',
  'activeMembers': [
    {
      'userId': userId,
      'username': 'alice',
      'email': 'alice@example.test',
      'role': 'Owner',
      'joinedAt': '2026-07-19T12:00:00Z',
    },
  ],
};
