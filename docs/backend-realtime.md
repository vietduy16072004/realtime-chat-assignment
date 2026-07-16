# Backend SignalR realtime

Phase 2.5 exposes an authenticated SignalR hub at `/hubs/chat`. REST remains the only write path: Application handlers persist successfully, reload a safe response, then publish a best-effort realtime notification. The database remains the source of truth.

## Authentication and connections

Browser SignalR clients may provide the JWT through the `access_token` query key. Query-token authentication is accepted only when the request path starts with `/hubs/chat`; REST APIs continue to require the bearer `Authorization` header. Issuer, audience, lifetime, and signing-key validation are unchanged, and hub connections close when authentication expires.

The hub derives the user ID from authenticated claims and joins only the internal group `user:{userId:N}`. Clients cannot choose group names. `ChatHub` exposes no message, receipt, or conversation mutation methods.

## Events

| Event | Payload |
| --- | --- |
| `message.created` | `conversationId`, safe `message` |
| `message.updated` | `conversationId`, updated `message` |
| `message.deleted` | `conversationId`, `messageId`, `deletedAt`, safe deleted message |
| `message.receipt-updated` | conversation/message IDs, aggregate summary, actor and timestamps |
| `conversation.created` | conversation ID and detail |
| `conversation.updated` | conversation ID and detail |
| `conversation.removed` | conversation ID |
| `presence.changed` | user ID, online flag and UTC occurrence time |

Event names are centralized in `RealtimeEventNames`. Deleted message payloads never include deleted text. Idempotent duplicate send/delete/receipt/member operations do not produce duplicate events.

## Audience model

Each connection joins only its user group. Conversation event audiences are projected from active memberships in PostgreSQL; no client supplies recipients, no stale conversation groups are retained, and `Clients.All` is never used. Multiple tabs/devices for the same user all receive the same event.

Removed or departed members receive `conversation.removed`, while remaining active members receive `conversation.updated`. Subsequent message events are projected after the membership mutation, so removed users are excluded.

## Delivery and failure policy

Ordering is always:

1. Validate and authorize through the existing REST/Application flow.
2. Persist with `SaveChangesAsync`.
3. Project/reload the response and active recipients.
4. Publish through SignalR.
5. Return the REST result.

SignalR delivery is best-effort. A broadcast or audience-query failure is safely logged without message text, credentials, tokens, headers, signing keys, or connection strings; it does not roll back persisted data or convert an otherwise successful REST request into HTTP 500. There is no outbox in this phase. Reconnecting clients must use REST conversation/message endpoints to resynchronize.

## Presence

Presence is derived from the thread-safe in-memory connection tracker:

- First connection transitions the user online.
- Additional connections do not emit another online transition.
- Closing one of several connections keeps the user online.
- Closing the final connection transitions the user offline.
- Presence is sent only to users sharing an active conversation, plus the affected user when connected.

Presence is single-instance and in-memory. Multi-instance deployment requires a Redis/backplane or distributed presence store. Presence is not persisted and does not reuse the account `UserStatus` enum.

## Smoke test

After starting the API on port 5160:

```powershell
dotnet run --project "apps/backend/tools/RealtimeChat.RealtimeSmoke/RealtimeChat.RealtimeSmoke.csproj" -- `
  --base-url "http://localhost:5160"
```

The tool creates runtime users and calls only HTTP and SignalR. It does not access the database directly or print passwords, tokens, or authorization headers.

Frontend work, media/image support, Redis/backplane, typing indicators, reactions, forwarding, and search are outside this phase.
