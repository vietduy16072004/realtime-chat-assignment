import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:realtime_chat_mobile/app/app.dart';
import 'package:realtime_chat_mobile/app/providers.dart';

import '../../../support/auth_fakes.dart';

void main() {
  testWidgets('login validates input and opens the authenticated shell', (
    tester,
  ) async {
    final repository = FakeAuthRepository();
    await _pumpApp(tester, repository);

    await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
    await tester.pump();
    expect(find.text('This field is required.'), findsNWidgets(2));

    await tester.enterText(
      find.widgetWithText(TextFormField, 'Email or username'),
      ' test-user ',
    );
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Password'),
      'Password1',
    );
    await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
    await tester.pumpAndSettle();

    expect(repository.loginCalls, 1);
    expect(find.text('Signed in as test-user'), findsOneWidget);
    expect(
      find.text('Conversations and messaging arrive in Bundle 2.'),
      findsOneWidget,
    );
  });

  testWidgets('registration validates password and creates a session', (
    tester,
  ) async {
    final repository = FakeAuthRepository();
    await _pumpApp(tester, repository);
    await tester.tap(find.text('Create an account'));
    await tester.pumpAndSettle();

    expect(find.text('Create your account'), findsOneWidget);
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Email'),
      'person@example.com',
    );
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Username'),
      'person',
    );
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Password'),
      'weak',
    );
    await tester.tap(find.widgetWithText(FilledButton, 'Create account'));
    await tester.pump();
    expect(
      find.text('Use 8+ characters with lower, upper, and a number.'),
      findsOneWidget,
    );
    expect(repository.registerCalls, 0);

    await tester.enterText(
      find.widgetWithText(TextFormField, 'Password'),
      'Password1',
    );
    await tester.tap(find.widgetWithText(FilledButton, 'Create account'));
    await tester.pumpAndSettle();

    expect(repository.registerCalls, 1);
    expect(find.text('Signed in as test-user'), findsOneWidget);
  });
}

Future<void> _pumpApp(
  WidgetTester tester,
  FakeAuthRepository repository,
) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [authRepositoryProvider.overrideWithValue(repository)],
      child: const RealtimeChatApp(),
    ),
  );
  await tester.pumpAndSettle();
  expect(find.text('Welcome back'), findsOneWidget);
}
