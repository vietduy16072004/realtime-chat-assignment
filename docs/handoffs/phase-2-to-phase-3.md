# Phase 2 → Phase 3 official handoff

## 1. Project mission

Build a secure realtime chat system for web and mobile, with private image messaging and future AI/MCP/n8n automation. PostgreSQL remains authoritative and automation accesses the backend only through HTTP APIs.

Repository: `D:\MyP\RealtimeChat`  
GitHub: `https://github.com/vietduy16072004/realtime-chat-assignment`

## 2. Assignment requirements

The system supports authentication, users, direct/group conversations, text/image messages, replies, soft deletion, delivery/read receipts, SignalR events, private media access, and privileged integration reads/mutations. Frontends must keep business logic out of components/widgets.

## 3. Official six phases

1. Phase 1 — Foundation
2. Phase 2 — Backend & Realtime
3. Phase 3 — Angular Web
4. Phase 4 — Flutter Mobile
5. Phase 5 — AI Image, MCP & n8n
6. Phase 6 — Final testing, deployment & handover

## 4. Technology stack

- .NET SDK 9.0.305, ASP.NET Core 9, EF Core 9, SignalR 9
- PostgreSQL 18 for local container examples; Npgsql EF provider 9
- MinIO SDK 7 and ImageSharp 3
- Angular CLI 21, Node.js 24, npm 11
- Flutter 3.44 and Dart 3.12
- n8n local runtime with its own PostgreSQL container

## 5. Architecture decisions and dependency rules

- Modular Monolith + Clean Architecture + vertical slices.
- Domain has no infrastructure dependencies.
- Application depends only on Domain and Contracts; no ASP.NET, EF, SignalR implementation, MinIO or Npgsql.
- Infrastructure implements persistence/storage abstractions.
- API owns controllers, authentication handlers and SignalR hub.
- No generic repository, MediatR, AutoMapper or business logic in controllers/hubs.
- REST/database persistence completes before best-effort SignalR publication.

## 6. Database and migrations

Core tables: users, refresh tokens, conversations, conversation members, messages, message receipts and media assets. Image bytes are never database columns.

Migrations:

1. `InitialChatSchema`
2. `AddConversationDirectKey`
3. `AddMediaAssetsAndImageMessages`

## 7. Authentication and users

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/refresh`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `GET /api/users/search`

Normal user APIs use JWT Bearer. SignalR accepts query `access_token` only on `/hubs/chat`.

## 8. Conversations and groups

- `POST /api/conversations/direct`
- `POST /api/conversations/groups`
- `GET /api/conversations`
- `GET /api/conversations/{id}`
- group title/member/remove/leave/ownership endpoints under `/api/conversations/{id}`

Direct creation and membership mutations are idempotent where documented.

## 9. Messages and receipts

- `POST /api/conversations/{id}/messages`
- `POST /api/conversations/{id}/messages/image`
- `GET /api/conversations/{id}/messages`
- `PATCH/DELETE /api/conversations/{id}/messages/{messageId}`
- `POST .../{messageId}/delivered`
- `POST .../{messageId}/read`

Client message ID plus sender provides idempotency. Deleted content is suppressed.

## 10. SignalR

Hub: `/hubs/chat`. Each authenticated connection joins only `user:{userId:N}`.

Events:

- `message.created`, `message.updated`, `message.deleted`, `message.receipt-updated`
- `conversation.created`, `conversation.updated`, `conversation.removed`
- `presence.changed`

Presence is in-memory and single-instance. Reconnecting clients must REST resync.

## 11. Media and MinIO

- `POST /api/media/images`
- `GET /api/media/images/{mediaAssetId}/content`
- `DELETE /api/media/images/{mediaAssetId}`

JPEG/PNG only, 10 MiB, maximum 8192×8192. Images are decoded, auto-oriented, stripped of metadata, re-encoded and stored privately. PostgreSQL stores safe metadata only. Downloads are authorized and proxied by the API.

## 12. Integration API

All endpoints require header `X-Integration-Key`; JWT alone has no integration privilege.

- `GET /api/integration/conversations`
- `GET /api/integration/conversations/{id}`
- `GET /api/integration/conversations/{id}/messages`
- `GET /api/integration/messages`
- `POST /api/integration/conversations/{id}/join`
- `POST /api/integration/conversations/{id}/messages`

Reads are privileged and membership-independent. Join is a privileged system capability and intentionally does not require owner approval. It supports groups only. Integration send supports text only and requires the active actor membership.

## 13. Configuration key names

Values belong in User Secrets or environment variables, never this document:

- `ConnectionStrings:RealtimeChat`
- `Jwt:Issuer`, `Jwt:Audience`, `Jwt:SigningKey`, `Jwt:AccessTokenMinutes`, `Jwt:RefreshTokenDays`
- `MediaStorage:Endpoint`, `MediaStorage:AccessKey`, `MediaStorage:SecretKey`, `MediaStorage:BucketName`, `MediaStorage:UseSsl`
- `Integration:ApiKey`
- `Cors:AllowedOrigins`
- Smoke process environment: `REALTIMECHAT_INTEGRATION_KEY`

## 14. Local services and ports

- API convention: `5160`
- Angular development: `4200`
- MinIO S3: `9000`; console: `9001`
- n8n: `5678` or the local override documented in `infra/n8n/.env`
- n8n PostgreSQL is internal-only and separate from application PostgreSQL

## 15. Build, migration and smoke commands

```powershell
dotnet restore RealtimeChat.sln
dotnet build RealtimeChat.sln --no-restore
dotnet test RealtimeChat.sln --no-build

dotnet ef migrations has-pending-model-changes --project apps/backend/src/RealtimeChat.Infrastructure/RealtimeChat.Infrastructure.csproj --startup-project apps/backend/src/RealtimeChat.Api/RealtimeChat.Api.csproj --context RealtimeChatDbContext

./scripts/test-backend-smoke.ps1 -BaseUrl http://localhost:5160
```

The orchestrator never starts Docker/API or applies migrations. CI runs restore/build/test without external services or secrets.

## 16. Current test baseline

Phase 2.6 baseline was 119 tests. Phase 2.7 adds integration authentication, read/mutation, cursor and health coverage; use the latest `dotnet test` result in the completion report as the authoritative count.

## 17. Known limitations and unfinished work

- No Angular or Flutter feature UI yet.
- No MCP tools, n8n workflows, AI summarization or AI image generation.
- Realtime delivery has no outbox and remains best-effort.
- Presence has no distributed store/backplane.
- Media cleanup has no background retry worker.
- Runtime smoke requires manually prepared PostgreSQL, migrations, MinIO, API secrets and integration environment key.

## 18. Phase 3 objectives

Build the Angular web application with feature-first architecture: authentication, conversation list/detail, text/image composition, receipts, realtime reconnect/resync, secure media rendering, error/loading states and route guards.

Immediate first task: implement the Angular API/auth foundation—environment configuration, typed contracts, JWT token lifecycle, auth interceptor, route guard and an authenticated shell—without putting business logic in components.

## 19. Master prompt for a new Phase 3 chat

```text
Work in D:\MyP\RealtimeChat on the dedicated Phase 3 branch. Read docs/handoffs/phase-2-to-phase-3.md and the existing Angular source before editing. Implement Phase 3 Angular Web using feature-first architecture and typed backend contracts. Preserve the modular monolith and all backend public behavior. PostgreSQL remains the source of truth; image bytes remain in MinIO; all writes use REST and SignalR is notification-only after persistence. MCP/n8n may call only HTTP APIs. Do not expose or print secrets, do not access PostgreSQL directly from clients, do not add business logic to Angular components, and do not commit/push unless explicitly requested. Run backend regression tests plus npm build/tests and report exact results.
```

## 20. Rules that must not change

- Keep the Modular Monolith; do not split microservices.
- PostgreSQL is the source of truth.
- MinIO contains image bytes; PostgreSQL contains metadata only.
- REST persists before SignalR broadcasts.
- MCP and n8n call APIs only and never query PostgreSQL directly.
- Never expose secrets, storage object keys, hashes or internal entities.
