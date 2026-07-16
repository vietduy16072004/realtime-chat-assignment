# Realtime Chat

Realtime Chat is a cross-platform messaging system built as a Clean Architecture modular monolith. The ASP.NET Core backend provides JWT authentication, direct/group conversations, text and image messages, receipts, SignalR realtime delivery, private MinIO media storage, and a privileged HTTP Integration API for future MCP/n8n automation.

## Architecture

- PostgreSQL is the source of truth; REST commands persist before SignalR broadcasts.
- Image metadata is stored in PostgreSQL and normalized bytes in a private MinIO bucket.
- Angular, Flutter, MCP and n8n communicate through HTTP/SignalR APIs and never access the database directly.
- Controllers, hubs, components and widgets remain thin; business rules live in Application/Domain.

See [architecture](docs/architecture.md), [ADR 0001](docs/adr/0001-modular-monolith-clean-architecture.md), and the official [Phase 2 → Phase 3 handoff](docs/handoffs/phase-2-to-phase-3.md).

## Local backend

Prerequisites: .NET SDK 9, PostgreSQL, and MinIO when testing media features. Configure connection, JWT, media and integration values with User Secrets or environment variables.

```powershell
dotnet restore RealtimeChat.sln
dotnet build RealtimeChat.sln --no-restore
dotnet test RealtimeChat.sln --no-build

dotnet ef database update --project apps/backend/src/RealtimeChat.Infrastructure/RealtimeChat.Infrastructure.csproj --startup-project apps/backend/src/RealtimeChat.Api/RealtimeChat.Api.csproj --context RealtimeChatDbContext

dotnet run --project apps/backend/src/RealtimeChat.Api/RealtimeChat.Api.csproj -- --urls http://localhost:5160
```

Local MinIO is documented in [infra/media/README.md](infra/media/README.md):

```powershell
cd infra/media
docker compose up -d
```

When the API, PostgreSQL, MinIO, migrations and process environment are ready:

```powershell
./scripts/test-backend-smoke.ps1 -BaseUrl http://localhost:5160
```

Local n8n setup remains in [infra/n8n/README.md](infra/n8n/README.md). No local `.env`, token, password, connection string or storage credential is committed.
