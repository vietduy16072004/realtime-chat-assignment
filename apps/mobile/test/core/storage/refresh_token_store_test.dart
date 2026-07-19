import 'package:flutter_test/flutter_test.dart';

import '../../support/auth_fakes.dart';

void main() {
  test(
    'refresh token abstraction can be exercised without platform channels',
    () async {
      final store = FakeRefreshTokenStore();

      expect(await store.read(), isNull);
      await store.write('rotated-token');
      expect(await store.read(), 'rotated-token');
      await store.clear();
      expect(await store.read(), isNull);
      expect(store.writeCount, 1);
      expect(store.clearCount, 1);
    },
  );
}
