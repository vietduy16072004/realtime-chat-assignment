# Realtime Chat Mobile

Flutter Android/iOS client. Bundle 1 contains the application foundation,
secure authentication/session lifecycle, routing, login, registration, logout,
and an authenticated shell. Conversations and messaging are intentionally left
for Bundle 2.

## Requirements

- Flutter `3.44.6`
- Dart `3.12.2`
- RealtimeChat API running locally or at a reachable HTTPS address

## Setup and checks

```powershell
cd D:\MyP\RealtimeChat\apps\mobile
flutter pub get
dart format --output=none --set-exit-if-changed lib test
flutter analyze
flutter test
flutter build apk --debug
```

## API configuration

The client reads `API_BASE_URL` using `--dart-define`. No secret belongs in this
value.

Defaults:

- Android emulator: `http://10.0.2.2:5157`
- iOS simulator: `http://127.0.0.1:5157`

Run Android debug against the default emulator address:

```powershell
flutter run -d <android-device-id>
```

Override the endpoint for a physical device or another environment:

```powershell
flutter run -d <device-id> --dart-define=API_BASE_URL=https://api.example.com
```

Local cleartext HTTP is enabled only by Android's debug manifest. Release
networking is not weakened and should use HTTPS. The mobile client only calls
normal-user API routes; it does not call the Integration API or MinIO directly.

## Platform status

The debug Android APK can be built on Windows. Bundle 1 has not claimed iOS
runtime verification: an iOS build and simulator/device smoke test require
macOS with Xcode.
