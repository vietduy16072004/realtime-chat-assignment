# Realtime Chat

Realtime Chat is a Phase 1 foundation for a cross-platform messaging system. It combines an ASP.NET Core modular monolith, Angular web application, Flutter Android/iOS application, an API-backed MCP host, and local n8n automation.

## Architecture summary

The backend follows Clean Architecture with feature-first Vertical Slices inside a modular monolith. Web and mobile clients communicate only with `RealtimeChat.Api`. MCP and n8n use HTTP APIs and never access PostgreSQL directly. Messages must be persisted before SignalR broadcast, and image bytes belong in object storage rather than PostgreSQL.

See [System architecture](docs/architecture.md) and [ADR 0001](docs/adr/0001-modular-monolith-clean-architecture.md).

## Technology stack

- .NET SDK 9.0.305 / ASP.NET Core 9
- Angular CLI 21.1.0, Node.js 24.12.0, npm 11.6.2
- Flutter 3.44.6 and Dart 3.12.2
- PostgreSQL, SignalR, object storage, and future AI image provider integrations
- n8n local automation

## Monorepo structure

```text
apps/backend/   .NET source and tests
apps/web/       Angular application
apps/mobile/    Flutter Android/iOS application
automation/n8n/ Versionable n8n workflow exports
docs/           Architecture, ADRs, and roadmap
infra/n8n/      Local n8n Docker Compose environment
scripts/        Repository verification scripts
```

## Prerequisites

Install .NET 9, Node.js/npm, Angular CLI, Flutter/Dart, and the Android/iOS platform toolchains needed for the target platform. Docker Desktop is required only when running local n8n.

## Backend

```powershell
dotnet restore RealtimeChat.sln
dotnet build RealtimeChat.sln --no-restore
dotnet test RealtimeChat.sln --no-build
```

## Angular

```powershell
cd apps/web
npm ci
npm run build
```

## Flutter

```powershell
cd apps/mobile
flutter pub get
flutter analyze
flutter test
```

## n8n

The existing local runtime is documented in [`infra/n8n/README.md`](infra/n8n/README.md). From that directory, start it with `docker compose up -d`. Local environment secrets remain untracked.

## Current status

Phase 1 provides project boundaries, app shells, health endpoints, marker tests, architecture documentation, and repeatable verification. Authentication, chat business features, realtime delivery, persistence, media, AI, and MCP tools are intentionally deferred.

See the [development roadmap](docs/development-roadmap.md) for the six planned phases.
