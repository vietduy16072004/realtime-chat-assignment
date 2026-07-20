# Realtime Chat Web

The web client is an Angular 21 standalone application. It provides authentication and session
restoration, direct and group conversations, canonical conversation URLs, text and image messaging,
SignalR realtime delivery, read/unread receipts, and responsive desktop/mobile layouts.

## Features

- Normal-user registration, login, refresh-session restoration, and logout.
- Direct-conversation search/create, multi-member group creation, and owner-only member addition
  from the conversation Information drawer.
- Refresh-safe `/app/conversations/:conversationId` navigation with browser Back/Forward support.
- Cursor-based message history, text sending, Enter-to-send, and Shift+Enter newline behavior.
- Authenticated SignalR notifications followed by REST resynchronization for server truth.
- Delivered/read receipt handling, sidebar previews, timestamps, and unread badges.
- JPEG/PNG selection, validation, local preview, backend upload, image sending, and full preview.
- AI-assisted image generation with authenticated preview, explicit regenerate/send/cancel, and
  `AI-generated` message labels; a non-generating status check distinguishes provider connectivity,
  model visibility, and not-yet-verified generation capability while credentials remain server-only.
- Responsive conversation list, timeline, composer, dialogs, and information drawer.

## Architecture

Source is organized feature-first:

- `src/app/core/config`: typed application configuration and URL normalization.
- `src/app/core/http`: normal API URL construction, ProblemDetails, and API error mapping.
- `src/app/core/auth`: in-memory access-token state, refresh-session storage abstraction, session
  coordinator, and the scoped token/refresh interceptors.
- `src/app/core/guards`: initialization-aware auth/guest guards and safe internal return URLs.
- `src/app/core/layout`: the application-wide responsive shell.
- `src/app/features/auth`: normal-user API data access, facade, transport models, login, and
  registration pages.
- `src/app/features/conversations`: conversation/message models, REST data access, feature state,
  canonical routing, SignalR notifications, and presentational workspace components.
- `src/environments`: build-time development and production values. Components must not import
  these files directly; configuration is consumed through Angular dependency injection.

Feature `data-access` services may inject `HttpClient` and use the central URL builder. Components
and pages must not call `HttpClient`, token storage, or realtime transports directly. They delegate
work to feature facades or data-access services. The browser calls only the normal Realtime Chat API;
it never calls privileged automation endpoints or object storage directly.

## Prerequisites and install

- Node.js 24
- npm 11 (the repository records npm 11.6.2)

Install the exact locked dependency tree from this directory:

```powershell
Set-Location .\apps\web
npm ci
```

Do not commit generated `node_modules`, `.angular`, or `dist` directories.

## Development

Start the Angular development server:

```powershell
npm start
```

Development endpoints:

- Angular: <http://localhost:4200>
- Normal API: <http://localhost:5157>
- Health: <http://localhost:5157/api/health>
- SignalR hub: <http://localhost:5157/hubs/chat>

The backend must be started separately at `http://localhost:5157`. PostgreSQL is required for API
state. Image features also require private MinIO storage; its local S3 endpoint is
`http://localhost:9000` and console is `http://localhost:9001`. Angular does not start the API,
PostgreSQL, MinIO, Docker, or n8n.

## Build and test

```powershell
npm run build
npm test -- --watch=false
```

The production build uses relative `/api` and `/hubs/chat` URLs. This assumes the web client and API
are deployed behind the same origin or reverse proxy. Phase 3.1 intentionally uses build-time
configuration; a runtime JSON configuration loader is not included.

## Authentication boundary

Normal-user authentication routes are:

- `/auth/login` and `/auth/register`, available only to anonymous users.
- `/app`, the authenticated conversation workspace with no selected conversation.
- `/app/conversations/:conversationId`, the canonical authenticated conversation URL.

The guards wait for startup restoration. An anonymous request for a protected route is redirected
to login with a validated internal `returnUrl`; external, protocol-relative, malformed, and auth-loop
targets fall back to `/app`.

The access token is held only by `AccessTokenStore` in memory. The token interceptor preserves a
caller-provided Authorization header and otherwise attaches Bearer authentication only to the
configured normal API base. It never attaches credentials to foreign origins, the realtime hub,
object storage, or the `/api/integration` automation subtree.

The refresh token and its expiry are held behind `RefreshTokenStore`. The browser implementation
uses `sessionStorage`; components, pages, guards, and facades do not access browser storage directly.
Startup reads and validates that record, performs one token rotation, and restores the user from the
typed refresh response. Missing, expired, corrupt, inaccessible, or rejected records produce a
normal anonymous startup instead of blocking application bootstrap.
Startup restoration is time-bounded so an unresponsive refresh endpoint cannot hold application
bootstrap indefinitely.

Concurrent authenticated requests that receive 401 share one in-flight refresh operation. A
successful rotation replaces both tokens and retries each original request once. A failed rotation
clears access-token, refresh-token, and current-user state. Login, registration, refresh, logout,
caller-authorized requests, and foreign-origin requests cannot trigger this automatic flow. Local
logout clears the session immediately; server-side refresh-token revocation is best-effort and does
not prevent navigation when the network fails or stalls.
Clearing a session invalidates and cancels any refresh already in flight, preventing a late refresh
response from authenticating the user again. Server-side logout is also time-bounded so its
best-effort subscription is always released.

`sessionStorage` permits restoration only within the same browser tab/session and loses the refresh
token when that session ends. It is not protection against XSS: script executing in the page could
read the refresh token. A secure HttpOnly-cookie or BFF design requires backend changes and is
outside this phase. The application does not use `localStorage`, store passwords or access tokens in
browser storage, call the Integration API, or access MinIO directly.

## Realtime and media verification

Use two separate browser profiles and two normal accounts. Open the same direct or group
conversation, send text and image messages in both directions, and verify immediate timeline,
sidebar, and unread updates without refreshing. Briefly disconnect one browser and reconnect it to
confirm that REST resynchronization restores missed messages without duplicates.

JPEG and PNG uploads go to `POST /api/media/images`; rendered image bytes are loaded from the
authenticated `/api/media/images/{mediaAssetId}/content` endpoint. PostgreSQL stores message/media
metadata while MinIO stores normalized image bytes. The browser never calls MinIO directly and must
never receive storage credentials, object keys, or privileged Integration API headers.

Opening the AI image dialog performs one authenticated `GET /api/ai-images/status` check. It does
not generate an image, consume generation quota, or prove that generation is authorized. A healthy
connection and visible model therefore display generation as not verified until the user explicitly
selects Generate. Failed checks retry only through **Retry connection**, and failed generations are
never retried automatically. Provider keys and raw provider error bodies remain server-only.

## Conversation product lifecycle

The workspace supports owner group rename/add/remove/transfer operations and member leave, replies
to text or image messages, sender-only text editing, sender-only soft deletion of text/images, and
receipt summaries sourced from REST. SignalR events are notifications only: message, receipt, group,
and reconnect events coalesce into authoritative REST resynchronization.

Presence has no snapshot endpoint. Every peer starts as **Status unknown**; transition-only
`presence.changed` events set Online or Offline, and reconnect/logout/user switch clears observed
state back to Unknown. Multi-tab status follows the backend first-connection/final-disconnect rules.
The current presence registry is single-instance and in-memory, so it is not a distributed presence
guarantee.

Cancelled uploaded-but-unattached images are deleted best-effort through the normal authenticated
API. A timeout after send remains retryable with the same client message identity; an attached-media
conflict triggers REST resynchronization instead of a destructive retry. Runtime verification should
cover two-browser reply/edit/delete/receipt updates, group rename and rejoin, reconnect recovery,
responsive keyboard/focus behavior, and media cancellation without direct storage traffic.

For the complete repository startup and current validation baseline, see
[Setup and run](../../docs/setup-and-run.md) and [Testing](../../docs/testing.md).
