# System architecture

## 1. System overview

Realtime Chat is a cross-platform chat system with an ASP.NET Core modular monolith, Angular web client, Flutter mobile client, a separate HTTP-based MCP server, and n8n automation.

```mermaid
flowchart LR
    WEB[Angular Web]
    MOBILE[Flutter Mobile]
    API[ASP.NET Core API]
    MCP[ASP.NET Core MCP Server]
    CHATGPT[ChatGPT]
    N8N[n8n]
    DB[(PostgreSQL)]
    REDIS[(Redis)]
    BLOB[Object Storage]
    AI[AI Image Provider]
    SHEETS[Google Sheets]

    WEB -->|REST + SignalR| API
    MOBILE -->|REST + SignalR| API
    CHATGPT -->|MCP| MCP
    MCP -->|HTTP| API
    N8N -->|Integration API| API
    API --> DB
    API --> REDIS
    API --> BLOB
    API --> AI
    N8N --> SHEETS
```

## 2. Technology boundaries

Angular and Flutter communicate only with `RealtimeChat.Api`. The MCP server and n8n call HTTP APIs and never access PostgreSQL directly. PostgreSQL is the source of truth; Redis is only for caching and future SignalR scale-out.

## 3. Modular Monolith

Business capabilities remain deployable as one backend while being separated by explicit module and project boundaries. This keeps transactions and operations simple without sacrificing internal modularity.

## 4. Clean Architecture dependency rules

Domain is independent. Application depends on Domain and defines ports. Infrastructure implements those ports. API composes Application, Infrastructure, and Contracts. Contracts contains public DTO shapes only. Dependencies never point inward from Domain to outer layers.

## 5. Vertical Slice strategy

Application use cases are grouped by feature. Each future slice owns its command or query, handler, and validator rather than organizing all handlers or validators globally.

## 6. Backend project responsibilities

- Domain: entities, value objects, domain events, enums, and rules.
- Application: use cases and abstractions for persistence, identity, storage, AI, and realtime notifications.
- Contracts: transport and integration DTOs.
- Infrastructure: persistence and external adapters.
- API: thin HTTP controllers and future connection-oriented hubs.
- MCP: protocol-facing host that uses a typed HTTP client to call the API.

## 7. Angular architecture

The standalone Angular application is feature-first. Components delegate API and state work to future `data-access` facades. Shared code never depends on a feature, and cross-cutting auth, HTTP, configuration, layout, and realtime code belongs in `core`.

## 8. Flutter architecture

Each Flutter feature has `data`, `domain`, and `presentation` layers. Repository interfaces belong to domain; implementations and data sources belong to data. Widgets invoke controllers, providers, or use cases and never call HTTP, SignalR, or secure storage directly.

## 9. MCP boundary

`RealtimeChat.Mcp` references only Contracts. It will use a typed `HttpClient` to call `RealtimeChat.Api`; it does not reference Infrastructure, Application, Domain, or API and never connects to the database.

## 10. n8n boundary

n8n invokes a dedicated integration API and may publish results to Google Sheets. It does not query or mutate PostgreSQL directly and workflow exports contain no credentials.

## 11. Realtime messaging lifecycle

The API validates and authorizes a message, executes the Application use case, persists it successfully in PostgreSQL, and only then broadcasts through SignalR. SignalR provides delivery, not durable storage.

## 12. Image storage strategy

Image bytes are stored in object/blob storage. PostgreSQL stores message linkage, metadata, storage keys, sizes, media types, and lifecycle state, but never the image bytes themselves.

## 13. Security boundary

Clients authenticate only with the API. Controllers and hubs stay thin; authorization and business policy execute in Application/Domain. Secrets remain in local or deployment-specific configuration and are excluded from source control.

## 14. Scaling considerations

Stateless API instances can scale horizontally. Redis can support cache and SignalR backplane duties but is never the source of truth. Object storage scales independently, while asynchronous integration and AI workloads can later move behind durable queues without splitting the core into premature microservices.
