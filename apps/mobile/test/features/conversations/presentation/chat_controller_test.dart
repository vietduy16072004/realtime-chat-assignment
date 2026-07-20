import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:realtime_chat_mobile/core/errors/api_failure.dart';
import 'package:realtime_chat_mobile/core/realtime/chat_realtime.dart';
import 'package:realtime_chat_mobile/features/conversations/domain/chat_models.dart';
import 'package:realtime_chat_mobile/features/conversations/presentation/chat_controller.dart';

import '../../../support/chat_fakes.dart';

void main() {
  late FakeChatRepository repository;
  late FakeRealtime realtime;
  late FakePicker picker;
  late ChatController controller;

  setUp(() {
    repository = FakeChatRepository();
    realtime = FakeRealtime();
    picker = FakePicker();
    controller = ChatController(
      repository: repository,
      realtime: realtime,
      imagePicker: picker,
    );
  });
  tearDown(() => controller.dispose());

  test('coalesces concurrent initialization for the same session', () async {
    await Future.wait([
      controller.initialize(userId),
      controller.initialize(userId),
    ]);
    expect(repository.listCalls, 1);
  });

  test('deduplicates conversations and paginated messages', () async {
    repository.conversations = [summary(), summary()];
    repository.page = MessagePage(
      items: [message(), message()],
      nextCursor: 'older',
      hasMore: true,
    );
    await controller.initialize(userId);
    await controller.selectConversation(conversationId);
    expect(controller.conversations, hasLength(1));
    expect(controller.messages, hasLength(1));

    repository.page = MessagePage(
      items: [
        message(),
        message(id: '77777777-7777-4777-8777-777777777777'),
      ],
      nextCursor: null,
      hasMore: false,
    );
    await controller.loadOlderMessages();
    expect(controller.messages, hasLength(2));
  });

  test('supports direct/group creation and owner group commands', () async {
    await controller.initialize(userId);
    await controller.selectConversation(conversationId);
    await controller.createDirect(otherId);
    await controller.createGroup('Team', [otherId]);
    await controller.renameGroup('Renamed');
    await controller.addMember(otherId);
    await controller.removeMember(otherId);
    await controller.transferOwnership(otherId);
    expect(
      repository.commands,
      containsAll([
        'direct:$otherId',
        'group:Team:$otherId',
        'rename:Renamed',
        'add:$otherId',
        'remove:$otherId',
        'transfer:$otherId',
      ]),
    );
  });

  test('rename and add member reconcile detail immediately', () async {
    repository.users = const [
      UserSearchResult(
        id: thirdId,
        username: 'carol',
        email: 'carol@example.test',
      ),
    ];
    await controller.initialize(userId);
    await controller.selectConversation(conversationId);

    expect(await controller.renameGroup('Renamed'), isTrue);
    expect(controller.selectedConversation?.title, 'Renamed');
    expect(controller.conversations.single.title, 'Renamed');

    expect(await controller.addMember(thirdId), isTrue);
    expect(
      controller.selectedConversation?.activeMembers.map((item) => item.userId),
      contains(thirdId),
    );
    expect(controller.selectedConversation?.isOwner, isTrue);
  });

  test('reply supports text and image and can be cancelled', () async {
    await controller.initialize(userId);
    await controller.selectConversation(conversationId);

    controller.setReply(message());
    expect(controller.replyTo?.type, MessageType.text);
    controller.cancelReply();
    expect(controller.replyTo, isNull);

    controller.setReply(
      message(
        type: MessageType.image,
        media: const MessageMedia(
          id: mediaId,
          originalFileName: 'photo.png',
          contentType: 'image/png',
          sizeBytes: 3,
          width: 1,
          height: 1,
          contentUrl: '/content',
        ),
      ),
    );
    expect(controller.replyTo?.type, MessageType.image);
    expect(await controller.sendText('reply'), isTrue);
    expect(repository.lastReplyId, messageId);
    expect(controller.replyTo, isNull);
  });

  test(
    'edit enforces ownership and text boundaries and supports cancel/save',
    () async {
      repository.page = MessagePage(
        items: [message(senderId: userId, text: 'before')],
        nextCursor: null,
        hasMore: false,
      );
      await controller.initialize(userId);
      await controller.selectConversation(conversationId);
      final own = controller.messages.single;

      expect(controller.canEdit(own), isTrue);
      expect(controller.canEdit(message()), isFalse);
      expect(
        controller.canEdit(message(senderId: userId, type: MessageType.image)),
        isFalse,
      );
      controller.beginEdit(own);
      expect(controller.editingMessage?.id, own.id);
      controller.cancelEdit();
      expect(controller.editingMessage, isNull);
      controller.beginEdit(own);
      expect(await controller.editMessage(own, 'after'), isTrue);
      expect(controller.messages.single.text, 'after');
      expect(controller.editingMessage, isNull);
    },
  );

  test(
    'delete permits owned text and image but rejects invalid targets',
    () async {
      final ownText = message(senderId: userId);
      repository.page = MessagePage(
        items: [ownText],
        nextCursor: null,
        hasMore: false,
      );
      await controller.initialize(userId);
      await controller.selectConversation(conversationId);
      expect(controller.canDelete(ownText), isTrue);
      expect(controller.canDelete(message()), isFalse);
      expect(controller.canDelete(message(type: MessageType.system)), isFalse);
      controller.requestDelete(ownText);
      expect(controller.pendingDelete?.id, ownText.id);
      controller.cancelDelete();
      expect(controller.pendingDelete, isNull);
      expect(await controller.deleteMessage(ownText), isTrue);
      expect(controller.messages.single.isDeleted, isTrue);

      final image = message(senderId: userId, type: MessageType.image);
      repository.page = MessagePage(
        items: [image],
        nextCursor: null,
        hasMore: false,
      );
      await controller.selectConversation(conversationId);
      expect(controller.canDelete(image), isTrue);
      expect(await controller.deleteMessage(image), isTrue);
    },
  );

  test(
    'message.created immediately updates timeline, preview and deduplicates',
    () async {
      await controller.initialize(userId);
      await controller.selectConversation(conversationId);
      final incoming = message(
        id: thirdId,
        text: 'newest',
        timestamp: createdAt.add(const Duration(minutes: 2)),
      );
      final event = ChatRealtimeEvent(
        name: 'message.created',
        conversationId: conversationId,
        messageId: incoming.id,
        senderUserId: otherId,
        message: incoming,
      );
      realtime.eventController.add(event);
      realtime.eventController.add(event);
      await Future<void>.delayed(Duration.zero);

      expect(
        controller.messages.where((item) => item.id == incoming.id),
        hasLength(1),
      );
      expect(controller.conversations.single.lastMessage?.text, 'newest');
      expect(controller.conversations.single.unreadCount, 0);
    },
  );

  test(
    'realtime system message immediately updates the open timeline',
    () async {
      await controller.initialize(userId);
      await controller.selectConversation(conversationId);
      final system = message(
        id: thirdId,
        type: MessageType.system,
        text: 'alice renamed the group.',
        timestamp: createdAt.add(const Duration(minutes: 1)),
      );
      realtime.eventController.add(
        ChatRealtimeEvent(
          name: 'message.created',
          conversationId: conversationId,
          messageId: system.id,
          senderUserId: userId,
          message: system,
        ),
      );
      await Future<void>.delayed(Duration.zero);
      expect(controller.messages.last.type, MessageType.system);
      expect(controller.messages.last.text, contains('renamed'));
    },
  );

  test(
    'assistant realtime updates do not duplicate membership or system messages',
    () async {
      await controller.initialize(userId);
      await controller.selectConversation(conversationId);
      final assistant = member(
        thirdId,
        'ChatGPT Assistant',
        isAiAssistant: true,
      );
      final updated = detail(members: [...detail().activeMembers, assistant]);
      final system = message(
        id: thirdId,
        senderId: thirdId,
        type: MessageType.system,
        text: 'ChatGPT Assistant joined the group.',
        timestamp: createdAt.add(const Duration(minutes: 1)),
        isAiAssistant: true,
      );
      final conversationEvent = ChatRealtimeEvent(
        name: 'conversation.updated',
        conversationId: conversationId,
        conversation: updated,
      );
      final messageEvent = ChatRealtimeEvent(
        name: 'message.created',
        conversationId: conversationId,
        messageId: system.id,
        senderUserId: thirdId,
        message: system,
      );

      realtime.eventController.add(conversationEvent);
      realtime.eventController.add(conversationEvent);
      realtime.eventController.add(messageEvent);
      realtime.eventController.add(messageEvent);
      await Future<void>.delayed(Duration.zero);

      expect(
        controller.selectedConversation!.activeMembers.where(
          (item) => item.userId == thirdId,
        ),
        hasLength(1),
      );
      expect(
        controller.messages.where((item) => item.id == system.id),
        hasLength(1),
      );
      expect(
        controller.messages
            .singleWhere((item) => item.id == system.id)
            .sender
            .isAiAssistant,
        isTrue,
      );
    },
  );

  test(
    'inactive realtime increments unread and reorders conversation preview',
    () async {
      const inactiveId = '88888888-8888-4888-8888-888888888888';
      repository.conversations = [
        summary(),
        summary(
          id: inactiveId,
          title: 'Other',
          lastMessageAt: createdAt.subtract(const Duration(minutes: 1)),
        ),
      ];
      await controller.initialize(userId);
      await controller.selectConversation(conversationId);
      final incoming = message(
        id: thirdId,
        conversation: inactiveId,
        text: 'inactive newest',
        timestamp: createdAt.add(const Duration(minutes: 5)),
      );
      realtime.eventController.add(
        ChatRealtimeEvent(
          name: 'message.created',
          conversationId: inactiveId,
          messageId: incoming.id,
          senderUserId: otherId,
          message: incoming,
        ),
      );
      await Future<void>.delayed(Duration.zero);

      expect(controller.conversations.first.id, inactiveId);
      expect(controller.conversations.first.unreadCount, 1);
      expect(
        controller.conversations.first.lastMessage?.text,
        'inactive newest',
      );
    },
  );

  test('conversation.updated REST-reconciles group system state', () async {
    await controller.initialize(userId);
    await controller.selectConversation(conversationId);
    final renamed = detail(title: 'Realtime rename');
    final system = message(
      id: thirdId,
      type: MessageType.system,
      text: 'alice renamed the group to Realtime rename.',
      timestamp: createdAt.add(const Duration(minutes: 1)),
    );
    repository.conversation = renamed;
    repository.page = MessagePage(
      items: [message(), system],
      nextCursor: null,
      hasMore: false,
    );
    realtime.eventController.add(
      ChatRealtimeEvent(
        name: 'conversation.updated',
        conversationId: conversationId,
        conversation: renamed,
      ),
    );
    await Future<void>.delayed(const Duration(milliseconds: 180));

    expect(controller.selectedConversation?.title, 'Realtime rename');
    expect(controller.messages.last.type, MessageType.system);
  });

  test('opening a conversation clears its unread state', () async {
    repository.conversations = [summary(unreadCount: 4)];
    await controller.initialize(userId);
    expect(controller.conversations.single.unreadCount, 4);
    await controller.selectConversation(conversationId);
    expect(controller.conversations.single.unreadCount, 0);
  });

  test(
    'retries failed text with the same idempotency and reply identity',
    () async {
      await controller.initialize(userId);
      await controller.selectConversation(conversationId);
      controller.setReply(message());
      repository.sendTextError = StateError('offline');
      expect(await controller.sendText('hello'), isFalse);
      final clientId = repository.lastClientMessageId;
      expect(repository.lastReplyId, messageId);

      repository.sendTextError = null;
      expect(await controller.retryFailedText(), isTrue);
      expect(repository.lastClientMessageId, clientId);
      expect(controller.failedTextSend, isNull);
    },
  );

  test('cleans uploaded image when permanent send fails', () async {
    picker.selected = SelectedImage(
      name: 'photo.png',
      contentType: 'image/png',
      bytes: Uint8List.fromList(const [
        0x89,
        0x50,
        0x4e,
        0x47,
        0x0d,
        0x0a,
        0x1a,
        0x0a,
      ]),
    );
    repository.sendImageError = StateError('failed');
    await controller.initialize(userId);
    await controller.selectConversation(conversationId);
    expect(await controller.pickAndSendImage(), isFalse);
    expect(repository.cleanupCalls, 1);
  });

  test(
    'deduplicates read receipts and reconnect performs REST resync',
    () async {
      await controller.initialize(userId);
      await controller.selectConversation(conversationId);
      expect(repository.readCalls, 1);
      final before = (
        repository.listCalls,
        repository.detailCalls,
        repository.messageCalls,
      );
      realtime.eventController.add(
        const ChatRealtimeEvent(
          name: 'message.created',
          conversationId: conversationId,
          messageId: messageId,
          senderUserId: otherId,
        ),
      );
      await Future<void>.delayed(const Duration(milliseconds: 180));
      expect(repository.readCalls, 1);
      expect(repository.listCalls, greaterThan(before.$1));

      realtime.reconnectController.add(null);
      await Future<void>.delayed(Duration.zero);
      await Future<void>.delayed(Duration.zero);
      expect(repository.detailCalls, greaterThan(before.$2));
      expect(repository.messageCalls, greaterThan(before.$3));
    },
  );

  test(
    'authorization loss clears selected state and inaccessible previews',
    () async {
      await controller.initialize(userId);
      await controller.selectConversation(conversationId);
      controller.setReply(message());
      repository.sendTextError = const ApiFailure(
        message: 'Forbidden',
        statusCode: 403,
      );
      await controller.sendText('blocked');
      expect(controller.selectedConversation, isNull);
      expect(controller.messages, isEmpty);
      expect(controller.replyTo, isNull);
    },
  );

  test('authorization loss clears pending edit and delete state', () async {
    final own = message(senderId: userId);
    repository.page = MessagePage(
      items: [own],
      nextCursor: null,
      hasMore: false,
    );
    await controller.initialize(userId);
    await controller.selectConversation(conversationId);
    controller.beginEdit(own);
    repository.editError = const ApiFailure(
      message: 'Forbidden',
      statusCode: 403,
    );
    expect(await controller.editMessage(own, 'blocked'), isFalse);
    expect(controller.selectedConversation, isNull);
    expect(controller.editingMessage, isNull);
    expect(controller.pendingDelete, isNull);

    repository.editError = null;
    await controller.selectConversation(conversationId);
    controller.requestDelete(own);
    repository.deleteError = const ApiFailure(
      message: 'Forbidden',
      statusCode: 403,
    );
    expect(await controller.deleteMessage(own), isFalse);
    expect(controller.selectedConversation, isNull);
    expect(controller.pendingDelete, isNull);
  });

  test(
    'AI generation preserves previews on failure and cleans replacements in order',
    () async {
      await controller.initialize(userId);
      await controller.selectConversation(conversationId);
      expect(await controller.generateAiImage(' friendly robot '), isTrue);
      final firstId = controller.generatedAiImage?.id;
      expect(controller.generatedAiImageBytes, isNotEmpty);
      expect(repository.cleanupCalls, 0);

      repository.generateAiError = const ApiFailure(
        message: 'Safe generation error',
        statusCode: 503,
      );
      expect(await controller.generateAiImage('replacement'), isFalse);
      expect(controller.generatedAiImage?.id, firstId);
      expect(controller.aiErrorMessage, 'Safe generation error');
      expect(repository.cleanupCalls, 0);

      repository.generateAiError = null;
      expect(await controller.generateAiImage('replacement'), isTrue);
      expect(controller.generatedAiImage?.id, isNot(firstId));
      expect(repository.cleanupCalls, 1);
    },
  );

  test(
    'AI send failure preserves preview and cancel cleans unattached media',
    () async {
      await controller.initialize(userId);
      await controller.selectConversation(conversationId);
      await controller.generateAiImage('robot');
      repository.sendImageError = const ApiFailure(
        message: 'Send unavailable',
        statusCode: 503,
      );
      expect(await controller.sendGeneratedAiImage(), isFalse);
      expect(controller.generatedAiImage, isNotNull);
      expect(controller.generatedAiImageBytes, isNotEmpty);

      await controller.cancelAiGeneration();
      expect(controller.generatedAiImage, isNull);
      expect(repository.cleanupCalls, 1);
    },
  );
}
