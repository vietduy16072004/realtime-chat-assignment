# Realtime Chat Web

The web client is an Angular 21 standalone application. Phase 3.1 provides typed configuration,
the normal-user HTTP boundary, an in-memory access-token foundation, consistent API errors,
routing, and a responsive application shell. Product authentication and chat features are not
implemented yet.

## Architecture

Source is organized feature-first:

- `src/app/core/config`: typed application configuration and URL normalization.
- `src/app/core/http`: normal API URL construction, ProblemDetails, and API error mapping.
- `src/app/core/auth`: the in-memory access-token store and scoped Bearer interceptor.
- `src/app/core/layout`: the application-wide responsive shell.
- `src/app/features`: independently routed product feature slices. The current foundation page is
  only a routing/layout verification surface.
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

The access-token store is intentionally in-memory, so a browser reload clears it. The interceptor
attaches a Bearer token only when the request URL belongs to the configured normal API base. It does
not attach credentials to foreign origins, the realtime hub, object storage, or automation APIs.

Login, registration, logout, refresh-token rotation, route guards, and persistent sessions are
deferred to Phase 3.2. Session persistence will be selected only after its browser-security and UX
tradeoffs are documented. No refresh token is stored by the Phase 3.1 foundation.
