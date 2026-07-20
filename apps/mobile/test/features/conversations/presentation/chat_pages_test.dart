import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:realtime_chat_mobile/app/providers.dart';
import 'package:realtime_chat_mobile/core/errors/api_failure.dart';
import 'package:realtime_chat_mobile/features/auth/presentation/authenticated_shell.dart';
import 'package:realtime_chat_mobile/features/auth/presentation/session_controller.dart';
import 'package:realtime_chat_mobile/features/conversations/domain/chat_models.dart';
import 'package:realtime_chat_mobile/features/conversations/presentation/chat_controller.dart';
import 'package:realtime_chat_mobile/features/conversations/presentation/chat_page.dart';

import '../../../support/auth_fakes.dart';
import '../../../support/chat_fakes.dart';

void main() {
  testWidgets(
    'AI assistant presentation appears across list, header, members and messages',
    (tester) async {
      final authRepository = FakeAuthRepository()..restoredUser = testUser;
      final session = SessionController(authRepository);
      await session.restore();
      final assistant = member(
        thirdId,
        'ChatGPT Assistant',
        isAiAssistant: true,
      );
      final members = [
        member(userId, 'alice', role: ConversationRole.owner),
        assistant,
      ];
      final repository = FakeChatRepository()
        ..conversations = [summary(members: members)]
        ..conversation = detail(members: members)
        ..page = MessagePage(
          items: [
            message(
              senderId: thirdId,
              text: 'Helpful response',
              isAiAssistant: true,
            ),
            message(
              id: sentMessageId,
              senderId: thirdId,
              type: MessageType.system,
              text: 'ChatGPT Assistant joined the group.',
              isAiAssistant: true,
            ),
          ],
          nextCursor: null,
          hasMore: false,
        );
      final chat = ChatController(
        repository: repository,
        realtime: FakeRealtime(),
        imagePicker: FakePicker(),
      );
      await chat.initialize(testUser.id);
      addTearDown(session.dispose);
      addTearDown(chat.dispose);

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            sessionControllerProvider.overrideWithValue(session),
            chatControllerProvider.overrideWithValue(chat),
          ],
          child: const MaterialApp(home: AuthenticatedShell()),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byTooltip('AI Assistant active'), findsOneWidget);

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            sessionControllerProvider.overrideWithValue(session),
            chatControllerProvider.overrideWithValue(chat),
          ],
          child: const MaterialApp(
            home: ChatPage(conversationId: conversationId),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('AI Assistant active'), findsOneWidget);
      await tester.tap(find.text('AI Assistant active'));
      await tester.pumpAndSettle();
      expect(find.textContaining('authorized MCP client'), findsOneWidget);
      await tester.tap(find.text('Close'));
      await tester.pumpAndSettle();

      expect(find.text('Helpful response'), findsOneWidget);
      expect(find.text('ChatGPT Assistant joined the group.'), findsOneWidget);
      await tester.tap(find.byTooltip('Conversation information'));
      await tester.pumpAndSettle();
      expect(find.text('AI Assistant'), findsWidgets);
      expect(find.byIcon(Icons.smart_toy_outlined), findsWidgets);
    },
  );

  testWidgets('conversation list renders REST state and creation action', (
    tester,
  ) async {
    final authRepository = FakeAuthRepository()..restoredUser = testUser;
    final session = SessionController(authRepository);
    await session.restore();
    final repository = FakeChatRepository();
    final chat = ChatController(
      repository: repository,
      realtime: FakeRealtime(),
      imagePicker: FakePicker(),
    );
    await chat.initialize(testUser.id);
    addTearDown(session.dispose);
    addTearDown(chat.dispose);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          sessionControllerProvider.overrideWithValue(session),
          chatControllerProvider.overrideWithValue(chat),
        ],
        child: const MaterialApp(home: AuthenticatedShell()),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Team'), findsOneWidget);
    expect(find.text('New chat'), findsOneWidget);
    expect(find.byTooltip('Realtime connected'), findsOneWidget);
  });

  testWidgets('chat renders timeline, composer actions and owner management', (
    tester,
  ) async {
    final authRepository = FakeAuthRepository()..restoredUser = testUser;
    final session = SessionController(authRepository);
    await session.restore();
    final repository = FakeChatRepository();
    final chat = ChatController(
      repository: repository,
      realtime: FakeRealtime(),
      imagePicker: FakePicker(),
    );
    await chat.initialize(testUser.id);
    addTearDown(session.dispose);
    addTearDown(chat.dispose);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          sessionControllerProvider.overrideWithValue(session),
          chatControllerProvider.overrideWithValue(chat),
        ],
        child: const MaterialApp(
          home: ChatPage(conversationId: conversationId),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('hello'), findsOneWidget);
    expect(find.byTooltip('Choose photo'), findsOneWidget);
    expect(find.byTooltip('Send message'), findsOneWidget);

    await tester.longPress(find.text('hello'));
    await tester.pumpAndSettle();
    expect(find.text('Reply'), findsOneWidget);
    await tester.tap(find.text('Reply'));
    await tester.pumpAndSettle();
    expect(find.text('Replying to'), findsOneWidget);

    await tester.tap(find.byTooltip('Conversation information'));
    await tester.pumpAndSettle();
    expect(find.text('Rename'), findsOneWidget);
    expect(find.text('Add member'), findsOneWidget);
    expect(find.text('alice'), findsOneWidget);
  });

  testWidgets('AI image sheet validates, previews and cancels safely', (
    tester,
  ) async {
    final authRepository = FakeAuthRepository()..restoredUser = testUser;
    final session = SessionController(authRepository);
    await session.restore();
    final repository = FakeChatRepository();
    final chat = ChatController(
      repository: repository,
      realtime: FakeRealtime(),
      imagePicker: FakePicker(),
    );
    await chat.initialize(testUser.id);
    addTearDown(session.dispose);
    addTearDown(chat.dispose);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          sessionControllerProvider.overrideWithValue(session),
          chatControllerProvider.overrideWithValue(chat),
        ],
        child: const MaterialApp(
          home: ChatPage(conversationId: conversationId),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Generate AI image'));
    await tester.pumpAndSettle();
    expect(find.text('Generate an AI image'), findsOneWidget);
    expect(repository.aiStatusCalls, 1);
    expect(repository.aiGenerationCalls, 0);
    expect(
      find.text(
        'OpenAI connection succeeded. Image generation has not been verified.',
      ),
      findsOneWidget,
    );
    expect(
      tester
          .widget<FilledButton>(find.widgetWithText(FilledButton, 'Generate'))
          .onPressed,
      isNull,
    );

    final promptField = find.byWidgetPredicate(
      (widget) =>
          widget is TextField &&
          widget.decoration?.labelText == 'Describe the image',
    );
    await tester.enterText(promptField, 'friendly robot');
    await tester.pump();
    final generateButton = find.widgetWithText(FilledButton, 'Generate');
    expect(tester.widget<FilledButton>(generateButton).onPressed, isNotNull);
    await tester.tap(generateButton);
    await tester.pumpAndSettle();
    expect(chat.generatedAiImage, isNotNull);
    expect(find.text('✨ AI-generated'), findsOneWidget);
    expect(find.text('Send'), findsOneWidget);

    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(find.text('Generate an AI image'), findsNothing);
    expect(repository.cleanupCalls, 1);
  });

  testWidgets('AI image diagnostics block generation and retry explicitly', (
    tester,
  ) async {
    final authRepository = FakeAuthRepository()..restoredUser = testUser;
    final session = SessionController(authRepository);
    await session.restore();
    final repository = FakeChatRepository()
      ..aiStatus = const AiImageStatus(
        enabled: false,
        configured: false,
        provider: 'OpenAI',
        configuredModel: 'gpt-image-2',
        connectionStatus: AiImageConnectionStatus.disabled,
        modelStatus: AiImageModelStatus.unknown,
        generationStatus: AiImageGenerationStatus.notVerified,
      );
    final chat = ChatController(
      repository: repository,
      realtime: FakeRealtime(),
      imagePicker: FakePicker(),
    );
    await chat.initialize(testUser.id);
    addTearDown(session.dispose);
    addTearDown(chat.dispose);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          sessionControllerProvider.overrideWithValue(session),
          chatControllerProvider.overrideWithValue(chat),
        ],
        child: const MaterialApp(
          home: ChatPage(conversationId: conversationId),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Generate AI image'));
    await tester.pumpAndSettle();
    expect(
      find.text('AI image generation is not configured on the server.'),
      findsOneWidget,
    );
    expect(repository.aiStatusCalls, 1);
    expect(repository.aiGenerationCalls, 0);

    repository.aiStatus = const AiImageStatus(
      enabled: true,
      configured: true,
      provider: 'OpenAI',
      configuredModel: 'gpt-image-2',
      connectionStatus: AiImageConnectionStatus.connected,
      modelStatus: AiImageModelStatus.available,
      generationStatus: AiImageGenerationStatus.notVerified,
    );
    await tester.tap(find.text('Retry connection'));
    await tester.pumpAndSettle();
    expect(repository.aiStatusCalls, 2);
    expect(repository.aiGenerationCalls, 0);
    expect(find.text('Retry connection'), findsNothing);
  });

  testWidgets('AI image diagnostics distinguish credentials and model access', (
    tester,
  ) async {
    final authRepository = FakeAuthRepository()..restoredUser = testUser;
    final session = SessionController(authRepository);
    await session.restore();
    final repository = FakeChatRepository()
      ..aiStatus = const AiImageStatus(
        enabled: true,
        configured: true,
        provider: 'OpenAI',
        configuredModel: 'gpt-image-2',
        connectionStatus: AiImageConnectionStatus.invalidCredential,
        modelStatus: AiImageModelStatus.unknown,
        generationStatus: AiImageGenerationStatus.notVerified,
      );
    final chat = ChatController(
      repository: repository,
      realtime: FakeRealtime(),
      imagePicker: FakePicker(),
    );
    await chat.initialize(testUser.id);
    addTearDown(session.dispose);
    addTearDown(chat.dispose);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          sessionControllerProvider.overrideWithValue(session),
          chatControllerProvider.overrideWithValue(chat),
        ],
        child: const MaterialApp(
          home: ChatPage(conversationId: conversationId),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Generate AI image'));
    await tester.pumpAndSettle();
    expect(
      find.text(
        'OpenAI authentication failed. Check the server configuration.',
      ),
      findsOneWidget,
    );

    Navigator.of(tester.element(find.text('Generate an AI image'))).pop();
    await tester.pumpAndSettle();
    repository.aiStatus = const AiImageStatus(
      enabled: true,
      configured: true,
      provider: 'OpenAI',
      configuredModel: 'gpt-image-2',
      connectionStatus: AiImageConnectionStatus.connected,
      modelStatus: AiImageModelStatus.unavailable,
      generationStatus: AiImageGenerationStatus.notVerified,
    );
    await tester.tap(find.byTooltip('Generate AI image'));
    await tester.pumpAndSettle();
    expect(
      find.text(
        'OpenAI connection succeeded, but the configured image model is not available to this project.',
      ),
      findsOneWidget,
    );
    expect(repository.aiStatusCalls, 2);
    expect(repository.aiGenerationCalls, 0);
  });

  testWidgets('AI generation maps quota and verification codes and keeps prompt', (
    tester,
  ) async {
    final authRepository = FakeAuthRepository()..restoredUser = testUser;
    final session = SessionController(authRepository);
    await session.restore();
    final repository = FakeChatRepository()
      ..generateAiError = const ApiFailure(
        message: 'Safe provider failure.',
        code: 'ai_image_quota_unavailable',
      );
    final chat = ChatController(
      repository: repository,
      realtime: FakeRealtime(),
      imagePicker: FakePicker(),
    );
    await chat.initialize(testUser.id);
    addTearDown(session.dispose);
    addTearDown(chat.dispose);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          sessionControllerProvider.overrideWithValue(session),
          chatControllerProvider.overrideWithValue(chat),
        ],
        child: const MaterialApp(
          home: ChatPage(conversationId: conversationId),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Generate AI image'));
    await tester.pumpAndSettle();
    final promptField = find.byWidgetPredicate(
      (widget) =>
          widget is TextField &&
          widget.decoration?.labelText == 'Describe the image',
    );
    await tester.enterText(promptField, 'friendly robot');
    await tester.pump();
    await tester.tap(find.widgetWithText(FilledButton, 'Generate'));
    await tester.pumpAndSettle();
    expect(
      find.text(
        'OpenAI connection succeeded, but this project has no available quota for image generation.',
      ),
      findsOneWidget,
    );
    expect(
      tester.widget<TextField>(promptField).controller?.text,
      'friendly robot',
    );

    repository.generateAiError = const ApiFailure(
      message: 'Safe provider failure.',
      code: 'ai_image_verification_required',
    );
    await tester.tap(find.widgetWithText(FilledButton, 'Generate'));
    await tester.pumpAndSettle();
    expect(
      find.text(
        'OpenAI connection succeeded, but this project is not currently authorized to generate images.',
      ),
      findsOneWidget,
    );
    expect(
      tester.widget<TextField>(promptField).controller?.text,
      'friendly robot',
    );
  });

  testWidgets('closing AI sheet ignores a late diagnostics completion', (
    tester,
  ) async {
    final authRepository = FakeAuthRepository()..restoredUser = testUser;
    final session = SessionController(authRepository);
    await session.restore();
    final diagnostics = Completer<AiImageStatus>();
    final repository = FakeChatRepository()
      ..aiStatusFuture = diagnostics.future;
    final chat = ChatController(
      repository: repository,
      realtime: FakeRealtime(),
      imagePicker: FakePicker(),
    );
    await chat.initialize(testUser.id);
    addTearDown(session.dispose);
    addTearDown(chat.dispose);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          sessionControllerProvider.overrideWithValue(session),
          chatControllerProvider.overrideWithValue(chat),
        ],
        child: const MaterialApp(
          home: ChatPage(conversationId: conversationId),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Generate AI image'));
    await tester.pump();
    expect(repository.aiStatusCalls, 1);
    Navigator.of(tester.element(find.text('Generate an AI image'))).pop();
    await tester.pumpAndSettle();
    expect(find.text('Generate an AI image'), findsNothing);
    diagnostics.complete(repository.aiStatus);
    await tester.pump();
    expect(tester.takeException(), isNull);
    expect(repository.aiStatusCalls, 1);
  });

  testWidgets('authenticated image bytes render through repository abstraction', (
    tester,
  ) async {
    final authRepository = FakeAuthRepository()..restoredUser = testUser;
    final session = SessionController(authRepository);
    await session.restore();
    final repository = FakeChatRepository()
      ..page = MessagePage(
        items: [
          message(
            type: MessageType.image,
            media: const MessageMedia(
              id: mediaId,
              originalFileName: 'photo.png',
              contentType: 'image/png',
              sizeBytes: 3,
              width: 1,
              height: 1,
              contentUrl: '/api/media/images/$mediaId/content',
            ),
          ),
          message(
            id: '88888888-8888-4888-8888-888888888888',
            type: MessageType.image,
            media: const MessageMedia(
              id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
              originalFileName: 'ai-generated.png',
              contentType: 'image/png',
              sizeBytes: 3,
              width: 1,
              height: 1,
              contentUrl:
                  '/api/media/images/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/content',
              mediaOrigin: 'AiGenerated',
              isAiGenerated: true,
            ),
          ),
        ],
        nextCursor: null,
        hasMore: false,
      );
    final chat = ChatController(
      repository: repository,
      realtime: FakeRealtime(),
      imagePicker: FakePicker(),
    );
    await chat.initialize(testUser.id);
    addTearDown(session.dispose);
    addTearDown(chat.dispose);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          sessionControllerProvider.overrideWithValue(session),
          chatControllerProvider.overrideWithValue(chat),
        ],
        child: const MaterialApp(
          home: ChatPage(conversationId: conversationId),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.byType(Image), findsNWidgets(2));
    expect(find.text('✨ AI-generated'), findsOneWidget);
  });

  testWidgets(
    'rename and add-member dialogs update safely without assertions',
    (tester) async {
      final authRepository = FakeAuthRepository()..restoredUser = testUser;
      final session = SessionController(authRepository);
      await session.restore();
      final repository = FakeChatRepository()
        ..users = const [
          UserSearchResult(
            id: thirdId,
            username: 'carol',
            email: 'carol@example.test',
          ),
        ];
      final chat = ChatController(
        repository: repository,
        realtime: FakeRealtime(),
        imagePicker: FakePicker(),
      );
      await chat.initialize(testUser.id);
      addTearDown(session.dispose);
      addTearDown(chat.dispose);

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            sessionControllerProvider.overrideWithValue(session),
            chatControllerProvider.overrideWithValue(chat),
          ],
          child: const MaterialApp(
            home: ChatPage(conversationId: conversationId),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Conversation information'));
      await tester.pumpAndSettle();

      await tester.tap(find.text('Rename'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).last, 'Renamed safely');
      await tester.tap(find.byTooltip('Save group name'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('Renamed safely'), findsWidgets);

      await tester.tap(find.text('Add member'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).last, 'carol');
      await tester.pumpAndSettle();
      await tester.tap(find.text('carol').last);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('carol'), findsOneWidget);
      expect(chat.selectedConversation?.activeMembers, hasLength(3));
      expect(chat.selectedConversation?.isOwner, isTrue);
    },
  );

  testWidgets('touch actions support reply, inline edit and confirmed delete', (
    tester,
  ) async {
    final authRepository = FakeAuthRepository()..restoredUser = testUser;
    final session = SessionController(authRepository);
    await session.restore();
    final repository = FakeChatRepository()
      ..page = MessagePage(
        items: [message(senderId: testUser.id, text: 'own text')],
        nextCursor: null,
        hasMore: false,
      );
    final chat = ChatController(
      repository: repository,
      realtime: FakeRealtime(),
      imagePicker: FakePicker(),
    );
    await chat.initialize(testUser.id);
    addTearDown(session.dispose);
    addTearDown(chat.dispose);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          sessionControllerProvider.overrideWithValue(session),
          chatControllerProvider.overrideWithValue(chat),
        ],
        child: const MaterialApp(
          home: ChatPage(conversationId: conversationId),
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.longPress(find.text('own text'));
    await tester.pumpAndSettle();
    expect(find.text('Reply'), findsOneWidget);
    expect(find.text('Edit'), findsOneWidget);
    expect(find.text('Delete'), findsOneWidget);
    await tester.tap(find.text('Edit'));
    await tester.pumpAndSettle();
    expect(find.byTooltip('Cancel message edit'), findsOneWidget);
    expect(find.byTooltip('Save edited message'), findsOneWidget);
    await tester.enterText(find.byType(TextField).first, 'edited text');
    await tester.tap(find.byTooltip('Save edited message'));
    await tester.pumpAndSettle();
    expect(chat.messages.single.editedAt, isNotNull);
    expect(find.text('edited text'), findsOneWidget);
    expect(find.text('Edited'), findsOneWidget);

    await tester.longPress(find.text('edited text'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Delete'));
    await tester.pumpAndSettle();
    expect(find.text('Delete this message?'), findsOneWidget);
    await tester.tap(find.text('Confirm'));
    await tester.pumpAndSettle();
    expect(find.text('Message deleted'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('system and deleted messages expose no actions', (tester) async {
    final authRepository = FakeAuthRepository()..restoredUser = testUser;
    final session = SessionController(authRepository);
    await session.restore();
    final repository = FakeChatRepository()
      ..page = MessagePage(
        items: [
          message(type: MessageType.system, text: 'Group updated'),
          message(id: thirdId, senderId: testUser.id, deleted: true),
        ],
        nextCursor: null,
        hasMore: false,
      );
    final chat = ChatController(
      repository: repository,
      realtime: FakeRealtime(),
      imagePicker: FakePicker(),
    );
    await chat.initialize(testUser.id);
    addTearDown(session.dispose);
    addTearDown(chat.dispose);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          sessionControllerProvider.overrideWithValue(session),
          chatControllerProvider.overrideWithValue(chat),
        ],
        child: const MaterialApp(
          home: ChatPage(conversationId: conversationId),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.longPress(find.text('Group updated'));
    await tester.pumpAndSettle();
    await tester.longPress(find.text('Message deleted'));
    await tester.pumpAndSettle();
    expect(find.text('Reply'), findsNothing);
    expect(find.text('Edit'), findsNothing);
    expect(find.text('Delete'), findsNothing);
  });

  testWidgets('reply to image renders composer and timeline previews', (
    tester,
  ) async {
    final authRepository = FakeAuthRepository()..restoredUser = testUser;
    final session = SessionController(authRepository);
    await session.restore();
    final repository = FakeChatRepository()
      ..page = MessagePage(
        items: [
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
        ],
        nextCursor: null,
        hasMore: false,
      );
    final chat = ChatController(
      repository: repository,
      realtime: FakeRealtime(),
      imagePicker: FakePicker(),
    );
    await chat.initialize(testUser.id);
    addTearDown(session.dispose);
    addTearDown(chat.dispose);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          sessionControllerProvider.overrideWithValue(session),
          chatControllerProvider.overrideWithValue(chat),
        ],
        child: const MaterialApp(
          home: ChatPage(conversationId: conversationId),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.longPress(find.text('caption'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Reply'));
    await tester.pumpAndSettle();
    expect(find.text('bob: Photo'), findsOneWidget);
    await tester.enterText(find.byType(TextField).last, 'image reply');
    await tester.tap(find.byTooltip('Send message'));
    await tester.pumpAndSettle();
    expect(find.text('image reply'), findsOneWidget);
    expect(find.text('bob: Photo'), findsOneWidget);
  });
}
