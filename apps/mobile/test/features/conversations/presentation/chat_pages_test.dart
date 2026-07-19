import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:realtime_chat_mobile/app/providers.dart';
import 'package:realtime_chat_mobile/features/auth/presentation/authenticated_shell.dart';
import 'package:realtime_chat_mobile/features/auth/presentation/session_controller.dart';
import 'package:realtime_chat_mobile/features/conversations/domain/chat_models.dart';
import 'package:realtime_chat_mobile/features/conversations/presentation/chat_controller.dart';
import 'package:realtime_chat_mobile/features/conversations/presentation/chat_page.dart';

import '../../../support/auth_fakes.dart';
import '../../../support/chat_fakes.dart';

void main() {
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

  testWidgets(
    'authenticated image bytes render through repository abstraction',
    (tester) async {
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
      expect(find.byType(Image), findsOneWidget);
    },
  );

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
