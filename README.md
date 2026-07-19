# Realtime Chat

Realtime Chat is a cross-platform messaging system built as a Clean Architecture modular monolith. The ASP.NET Core backend provides JWT authentication, direct/group conversations, text and image messages, receipts, SignalR realtime delivery, private MinIO media storage, and a privileged HTTP Integration API. A separate authenticated Streamable HTTP MCP server exposes safe conversation listing/thread retrieval and configured-assistant group join tools through that Integration API.

## Architecture

- PostgreSQL is the source of truth; REST commands persist before SignalR broadcasts.
- Image metadata is stored in PostgreSQL and normalized bytes in a private MinIO bucket.
- Angular, Flutter, MCP and n8n communicate through HTTP/SignalR APIs and never access the database directly.
- MCP setup, tools, security boundaries, local URLs, and current ChatGPT limitations are documented
  in `docs/mcp-chatgpt-integration.md`.
- Controllers, hubs, components and widgets remain thin; business rules live in Application/Domain.

See [architecture](docs/architecture.md), [ADR 0001](docs/adr/0001-modular-monolith-clean-architecture.md), and the official [Phase 2 → Phase 3 handoff](docs/handoffs/phase-2-to-phase-3.md).

## Local backend

Prerequisites: .NET SDK 9, PostgreSQL, and MinIO when testing media features. Configure connection, JWT, media and integration values with User Secrets or environment variables.

```powershell
dotnet restore RealtimeChat.sln
dotnet build RealtimeChat.sln --no-restore
dotnet test RealtimeChat.sln --no-build

dotnet ef database update --project apps/backend/src/RealtimeChat.Infrastructure/RealtimeChat.Infrastructure.csproj --startup-project apps/backend/src/RealtimeChat.Api/RealtimeChat.Api.csproj --context RealtimeChatDbContext

dotnet run --project apps/backend/src/RealtimeChat.Api/RealtimeChat.Api.csproj -- --urls http://localhost:5157
```

Local MinIO is documented in [infra/media/README.md](infra/media/README.md):

```powershell
cd infra/media
docker compose up -d
```

When the API, PostgreSQL, MinIO, migrations and process environment are ready:

```powershell
./scripts/test-backend-smoke.ps1 -BaseUrl http://localhost:5157
```

The local MinIO S3 endpoint is `http://localhost:9000`; its administration console is
`http://localhost:9001`. Credentials remain in local environment configuration and must not be
committed.

## Local Angular web

The Angular client supports authentication, direct and group conversations, canonical conversation
URLs, text and image messaging, SignalR delivery, read/unread receipts, and responsive desktop/mobile
layouts. Start it separately from the API:

```powershell
cd D:\MyP\RealtimeChat\apps\web
npm ci
npm start
```

- Web: <http://localhost:4200>
- API: <http://localhost:5157>
- SignalR hub: <http://localhost:5157/hubs/chat>

Run its verification with `npm test -- --watch=false` and `npm run build`. For a realtime smoke
test, sign in with two browser profiles, open the same conversation, and verify that text/image
messages and unread state update without refreshing either browser. Image bytes travel only through
the authenticated backend API; the browser never receives MinIO credentials or direct object URLs.

The Phase 3 web workspace also supports full owner group management (rename, add/remove members,
ownership transfer, and leave), text/image replies, sender-only text editing, sender-only soft
deletion of text/images, and server-backed delivery/read summaries. Presence is change-event based:
peers begin as **Unknown**, observed transitions show Online/Offline, and reconnect resets known
states to Unknown until another server transition arrives. The current backend presence registry is
single-instance and in-memory. Uploaded images that are cancelled before attachment are cleaned up
best-effort through the authenticated API; ambiguous sends retain their operation identity for a
safe retry. Verify these lifecycles with two browser profiles before release.

Local n8n setup remains in [infra/n8n/README.md](infra/n8n/README.md). No local `.env`, token, password, connection string or storage credential is committed.
