# Backend Integration API

`/api/integration` is a privileged server-to-server HTTP API for future MCP and n8n automation. It performs no AI summarization and never exposes database access.

## Authentication

Every integration request requires `X-Integration-Key`. The configured key name is `Integration:ApiKey`; values belong in User Secrets or environment variables. If it is absent, integration authentication remains disabled while normal JWT APIs continue to start and operate.

The key is header-only, SHA-256 hashed and compared with fixed-time comparison. JWT does not grant integration access, and the integration key does not grant access to normal user endpoints. Do not send this key from Angular or Flutter.

## Reads

- `GET /api/integration/conversations?cursor=&limit=100&updatedSince=&conversationType=`
- `GET /api/integration/conversations/{conversationId}`
- `GET /api/integration/conversations/{conversationId}/messages?cursor=&limit=100&from=&to=`
- `GET /api/integration/messages?from=&to=&cursor=&limit=200`

All pagination is opaque keyset pagination. Conversations sort by last-message descending, null last,
then creation descending and ID, and may filter by `Direct` or `Group`. Conversation summaries include
a safe last-message preview/type and AI-image marker without a media URL. Messages sort by
`(createdAt, id)` ascending. System-wide ranges are limited to 31 days. Reads project safe metadata
directly and never load MinIO objects.

Deleted messages contain no text/caption/media. Image messages contain only safe media metadata and the authorized API content URL.

## Mutations

- `POST /api/integration/conversations/{conversationId}/join`
- `POST /api/integration/conversations/{conversationId}/messages`

Join is a privileged system capability and does not require group-owner approval. It supports groups
only, reactivates a left membership as `Member`, and returns `joined` or `alreadyMember`. A changed
membership creates one system message in the same transaction and then publishes the existing
`conversation.updated` and `message.created` notifications. Repeated active-member joins create no
duplicate membership, message, or realtime event.

Integration send supports text only. The actor must exist, be active and be an active conversation member. It uses normal message validation, reply rules and sender/client-message idempotency. Database persistence completes before best-effort SignalR publication.

## Smoke

Set `REALTIMECHAT_INTEGRATION_KEY` in the current process without printing it, then run:

```powershell
dotnet run --project apps/backend/tools/RealtimeChat.IntegrationSmoke/RealtimeChat.IntegrationSmoke.csproj -- --base-url http://localhost:5160
```

Or run all backend suites with `scripts/test-backend-smoke.ps1` after PostgreSQL, migrations, MinIO and the API are ready.
