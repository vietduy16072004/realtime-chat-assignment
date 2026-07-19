import 'package:flutter_test/flutter_test.dart';
import 'package:realtime_chat_mobile/features/auth/presentation/session_controller.dart';

import '../../../support/auth_fakes.dart';

void main() {
  test('restores a session and reacts to refresh invalidation', () async {
    final repository = FakeAuthRepository()..restoredUser = testUser;
    final controller = SessionController(repository);
    addTearDown(controller.dispose);

    await controller.restore();
    expect(controller.state.status, SessionStatus.authenticated);
    expect(controller.state.user, testUser);

    repository.invalidateSession();
    await Future<void>.delayed(Duration.zero);
    expect(controller.state.status, SessionStatus.unauthenticated);
    expect(controller.state.user, isNull);
  });
}
