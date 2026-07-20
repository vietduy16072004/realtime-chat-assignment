# Realtime Chat Mobile

Flutter Android/iOS client. Bundle 2 adds normal-user conversation search and
creation, direct/group chat, group management, paginated messages, replies,
edit/delete, authenticated gallery images, receipts, presence, and SignalR
notifications with REST resynchronization. Authentication remains the secure
Bundle 1 implementation.

The composer also supports server-side AI image generation with explicit
Generate/Regenerate, authenticated preview, Send/Cancel lifecycle, and an
`AI-generated` message label. The provider key is never present in the app;
each explicit generation may be billable.

Opening the AI sheet performs one authenticated, non-generating provider status
check. Connection success and model visibility do not imply available quota or
generation authorization, so capability remains **not verified** until an
explicit Generate succeeds or returns a stable safe error. Status and generation
requests are retried only after an explicit user action; the app never receives
the provider key or raw provider error body.

## Requirements

- Flutter `3.44.6` / Dart `3.12.2`
- RealtimeChat API and PostgreSQL running
- MinIO running when testing image messages
- Android emulator/device, or macOS with Xcode for iOS

The client reads `API_BASE_URL` with `--dart-define`; this value is not a
secret. Defaults are `http://10.0.2.2:5157` for Android and
`http://127.0.0.1:5157` for iOS. A physical device must use a host address it
can reach, for example:

```powershell
flutter run -d <device-id> --dart-define=API_BASE_URL=http://192.168.1.20:5157
```

Android emulator setup: start an API on host port 5157, create/start an AVD,
then run from `apps/mobile`:

```powershell
flutter pub get
flutter run -d <android-device-id>
flutter build apk --debug
```

On macOS, validate iOS compatibility without signing:

```bash
flutter pub get
flutter build ios --simulator --no-codesign
```

Gallery selection requests the iOS photo-library permission only when used.
No camera permission or broad Android storage permission is requested. Image
upload/download uses the authenticated normal API; the app never contacts
MinIO directly.

## Two-account runtime check

1. Start the API, PostgreSQL, and MinIO; run the mobile app on two devices.
2. Sign in with different active accounts.
3. Create/open a direct chat and a group; verify list/detail and group actions.
4. Send text, replies, and gallery images in both directions.
5. Verify immediate messages, presence, receipts, unread changes, edit/delete,
   reconnect resync, and removed-member authorization cleanup.
6. Disable/re-enable networking and confirm REST state is restored without
   duplicates after SignalR reconnects.

Automated Android build verification runs on Windows/Linux. iOS compilation is
configured in macOS CI, but iOS simulator runtime behavior remains a manual
macOS check until it is exercised on an actual simulator.

For the complete repository startup and current validation baseline, see
[Setup and run](../../docs/setup-and-run.md) and [Testing](../../docs/testing.md).
