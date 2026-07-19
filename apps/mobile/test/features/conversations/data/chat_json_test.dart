import 'package:flutter_test/flutter_test.dart';
import 'package:realtime_chat_mobile/features/conversations/data/chat_json.dart';
import 'package:realtime_chat_mobile/features/conversations/domain/chat_models.dart';

import '../../../support/chat_fakes.dart';

void main() {
  test('maps conversation detail and canonicalizes GUID casing', () {
    final value = parseConversationDetail({
      'id': conversationId.toUpperCase(),
      'type': 'Group',
      'title': 'Team',
      'createdAt': '2026-07-19T12:00:00Z',
      'lastMessageAt': null,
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
    });
    expect(value.id, conversationId);
    expect(value.type, ConversationType.group);
    expect(value.isOwner, isTrue);
  });

  test('maps message page including reply, media and receipts', () {
    final value = parseMessagePage({
      'items': [
        {
          'id': messageId,
          'conversationId': conversationId,
          'clientMessageId': '66666666-6666-4666-8666-666666666666',
          'type': 'Image',
          'sender': {
            'userId': otherId,
            'username': 'bob',
            'email': 'bob@example.test',
          },
          'text': 'caption',
          'replyTo': {
            'id': '77777777-7777-4777-8777-777777777777',
            'senderId': userId,
            'senderUsername': 'alice',
            'text': 'hello',
            'isDeleted': false,
            'type': 'Text',
          },
          'createdAt': '2026-07-19T12:00:00Z',
          'editedAt': null,
          'deletedAt': null,
          'isDeleted': false,
          'receiptSummary': {
            'recipientCount': 2,
            'deliveredCount': 2,
            'readCount': 1,
          },
          'media': {
            'id': mediaId,
            'originalFileName': 'photo.png',
            'contentType': 'image/png',
            'sizeBytes': 8,
            'width': 1,
            'height': 1,
            'contentUrl': '/api/media/images/$mediaId/content',
            'mediaOrigin': 'AiGenerated',
            'isAiGenerated': true,
          },
        },
      ],
      'nextCursor': 'opaque',
      'hasMore': true,
    });
    expect(value.hasMore, isTrue);
    expect(value.items.single.type, MessageType.image);
    expect(value.items.single.replyTo?.text, 'hello');
    expect(value.items.single.receiptSummary.readCount, 1);
    expect(value.items.single.media?.id, mediaId);
    expect(value.items.single.media?.isAiGenerated, isTrue);
    expect(value.items.single.media?.mediaOrigin, 'AiGenerated');
  });

  test('maps uploaded media and rejects malformed identifiers', () {
    final media = parseMediaAsset({
      'id': mediaId,
      'originalFileName': 'photo.png',
      'contentType': 'image/png',
      'sizeBytes': 8,
      'width': 1,
      'height': 1,
      'createdAt': '2026-07-19T12:00:00Z',
      'contentUrl': '/api/media/images/$mediaId/content',
      'isAttached': false,
    });
    expect(media.isAttached, isFalse);
    expect(
      () => parseUserSearch({
        'id': 'not-a-guid',
        'username': 'bob',
        'email': 'bob@example.test',
      }),
      throwsFormatException,
    );
  });

  test('maps AI image provider diagnostics without implying generation', () {
    final value = parseAiImageStatus({
      'enabled': true,
      'configured': true,
      'provider': 'OpenAI',
      'configuredModel': 'gpt-image-2',
      'connectionStatus': 'connected',
      'modelStatus': 'available',
      'generationStatus': 'notVerified',
      'message': 'Safe server-owned diagnostic text.',
    });

    expect(value.provider, 'OpenAI');
    expect(value.connectionStatus, AiImageConnectionStatus.connected);
    expect(value.modelStatus, AiImageModelStatus.available);
    expect(value.generationStatus, AiImageGenerationStatus.notVerified);
  });
}
