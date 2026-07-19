import 'package:flutter_test/flutter_test.dart';
import 'package:realtime_chat_mobile/features/auth/data/auth_models.dart';

void main() {
  test('maps the exact authentication token JSON response', () {
    final model = AuthTokenModel.fromJson({
      'user': {
        'id': '7a978dbe-95fb-45e6-9543-709f09973587',
        'email': 'person@example.com',
        'username': 'person',
        'status': 'Active',
        'createdAt': '2026-07-19T12:00:00Z',
      },
      'accessToken': 'access',
      'accessTokenExpiresAt': '2026-07-19T12:15:00Z',
      'refreshToken': 'refresh',
      'refreshTokenExpiresAt': '2026-08-19T12:00:00Z',
    });

    expect(model.user.username, 'person');
    expect(model.accessToken, 'access');
    expect(model.refreshToken, 'refresh');
    expect(model.toDomain().user.createdAt.isUtc, isTrue);
  });

  test('fails closed for a malformed authentication response', () {
    expect(
      () => AuthTokenModel.fromJson({'accessToken': 'access'}),
      throwsFormatException,
    );
  });
}
