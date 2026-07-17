# Realtime Chat Web

The web client is an Angular 21 standalone application. It provides typed configuration, a
normal-user HTTP boundary, authentication and session restoration, consistent API errors, guarded
routing, and a responsive application shell. Conversation and realtime product features are not
implemented yet.

## Architecture

Source is organized feature-first:

- `src/app/core/config`: typed application configuration and URL normalization.
- `src/app/core/http`: normal API URL construction, ProblemDetails, and API error mapping.
- `src/app/core/auth`: in-memory access-token state, refresh-session storage abstraction, session
  coordinator, and the scoped token/refresh interceptors.
- `src/app/core/guards`: initialization-aware auth/guest guards and safe internal return URLs.
- `src/app/core/layout`: the application-wide responsive shell.
- `src/app/features/auth`: normal-user API data access, facade, transport models, and standalone
  login, registration, and authenticated placeholder pages.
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
cd D:\MyP\RealtimeChat\apps\web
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

The backend must be started separately. Angular does not start the API, PostgreSQL, MinIO, Docker,
or n8n.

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
- `/app`, available only to an authenticated user.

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
