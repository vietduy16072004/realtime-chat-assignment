import 'package:flutter_test/flutter_test.dart';
import 'package:realtime_chat_mobile/app/app.dart';

void main() {
  testWidgets('renders the phase one app shell', (tester) async {
    await tester.pumpWidget(const RealtimeChatApp());

    expect(find.text('Realtime Chat'), findsOneWidget);
    expect(find.text('Environment ready'), findsOneWidget);
  });
}
