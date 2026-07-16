# Backend conversations and groups

Phase 2.3 adds authenticated user search plus direct and group conversation lifecycle APIs. Business rules remain in Domain and Application handlers; controllers only map HTTP requests and responses.

## Endpoints

| Method | Route | Behavior |
| --- | --- | --- |
| `GET` | `/api/users/search?query={query}&limit={limit}` | Search active users, excluding the caller |
| `POST` | `/api/conversations/direct` | Create a direct conversation (`201`) or return the existing one (`200`) |
| `POST` | `/api/conversations/groups` | Create a group with the caller as owner (`201`) |
| `GET` | `/api/conversations` | List conversations where the caller is an active member |
| `GET` | `/api/conversations/{id}` | Read detail as an active member |
| `PATCH` | `/api/conversations/{id}/title` | Update title as group owner |
| `POST` | `/api/conversations/{id}/members` | Add/rejoin a member as group owner |
| `DELETE` | `/api/conversations/{id}/members/{userId}` | Soft-remove a member as group owner (`204`) |
| `POST` | `/api/conversations/{id}/transfer-ownership` | Atomically transfer ownership (`204`) |
| `POST` | `/api/conversations/{id}/leave` | Leave as a non-owner group member (`204`) |

All routes require bearer authentication. API DTOs expose only public user/conversation data; they do not expose normalized identity fields, hashes, or the internal direct-conversation key.

## Rules

Direct conversations use a canonical, order-independent key built from both user IDs. A filtered unique database index makes one conversation per pair authoritative under concurrent requests. Repeated calls and reversed user order return the same conversation; a unique-key race is translated into the winning conversation rather than HTTP 500. Direct membership is immutable through group-management endpoints.

A group starts with exactly one owner. Only that owner can rename it, add/remove members, or transfer ownership. Transfer changes the former owner to `Member` and the target active member to `Owner` in one save. The owner must transfer ownership before leaving.

Membership records are retained. Removal/leave sets `LeftAt`; re-adding a former member reactivates that record as `Member`. Active add and repeated leave/remove operations are idempotent. Default list/detail responses contain active members only.

## Migration

From the repository root, create the migration (already generated in this branch) with:

```powershell
dotnet tool run dotnet-ef migrations add AddConversationDirectKey `
  --project apps/backend/src/RealtimeChat.Infrastructure/RealtimeChat.Infrastructure.csproj `
  --startup-project apps/backend/src/RealtimeChat.Api/RealtimeChat.Api.csproj `
  --context RealtimeChatDbContext `
  --output-dir Persistence/Migrations
```

Review the migration and configure local User Secrets before applying it manually. The application never stores credentials in this repository.

```powershell
dotnet tool run dotnet-ef database update `
  --project apps/backend/src/RealtimeChat.Infrastructure/RealtimeChat.Infrastructure.csproj `
  --startup-project apps/backend/src/RealtimeChat.Api/RealtimeChat.Api.csproj `
  --context RealtimeChatDbContext
```

This phase does not run the database-update command automatically.

## Manual API checks

Placeholder-only examples are in `apps/backend/http/conversations.http`.

After PostgreSQL is running, local User Secrets are configured, the migration is manually applied, and the API is running:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/test-conversations-smoke.ps1 `
  -BaseUrl http://localhost:5157
```

The smoke script creates four uniquely named runtime users and prints only safe test status information. It does not print passwords, access/refresh tokens, or authorization headers, and it never runs migrations.
