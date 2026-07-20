# System architecture

## 1. Context

Realtime Chat is a modular-monolith backend with two normal-user clients and two privileged integration consumers. PostgreSQL is the durable source of truth. SignalR carries change notifications after successful persistence; clients then reconcile through REST. Media bytes remain in private object storage.

```mermaid
flowchart LR
    User((User)) --> Web[Angular Web]
    User --> Mobile[Flutter Mobile]
    Reviewer((Reviewer)) --> ChatGPT[ChatGPT / MCP client]
    ChatGPT --> MCP[RealtimeChat.Mcp]
    Web --> API[RealtimeChat.Api]
    Mobile --> API
    MCP --> API
    N8N[n8n workflow] --> API
    API --> PG[(PostgreSQL)]
    API --> Object[(MinIO)]
    API --> ImageAI[AI image provider]
    N8N --> Ollama[Ollama]
    N8N --> Sheets[Google Sheets]
    N8N --> HTML[Local report]
```

Redis, a message broker, and direct client-to-storage access are not part of the current runtime.

## Architecture goals and technology choices

- **Correct canonical state:** PostgreSQL transactions complete before SignalR notifications; reconnecting clients can always recover through REST.
- **Secure integration boundaries:** normal clients, MCP, and automation have separate authentication paths and least-privilege DTOs.
- **Cross-platform delivery:** Angular provides a mature typed browser client while Flutter shares one presentation codebase across Android and iOS targets.
- **Operationally proportionate design:** a .NET modular monolith keeps deployment, transactions, and debugging simple for assignment scale while Clean Architecture boundaries preserve later extraction options.
- **Private scalable media:** MinIO provides an S3-compatible byte store without placing blobs in PostgreSQL or credentials in clients.
- **Auditable local automation:** n8n makes the daily batch visible/importable, Ollama keeps summary inference local, and Google Sheets/report output is easy for reviewers to inspect.

Microservices would add network failure modes, distributed transactions, deployment coordination, and observability overhead without a demonstrated scale requirement. Modules already isolate business capabilities, so a module can be extracted later if independent scaling or ownership justifies it.

## 2. Backend dependency model

```mermaid
flowchart TD
    Domain[Domain\nentities and rules]
    Application[Application\nuse cases and ports]
    Contracts[Contracts\ntransport DTOs]
    Infrastructure[Infrastructure\nEF Core, MinIO, AI, identity]
    API[API\nHTTP, SignalR, composition]
    MCP[MCP host\nprotocol and typed API client]

    Application --> Domain
    Infrastructure --> Application
    Infrastructure --> Domain
    API --> Application
    API --> Infrastructure
    API --> Contracts
    MCP --> Contracts
```

- **Domain** owns entities, value objects, enums, and invariant rules.
- **Application** groups vertical slices for authentication, conversations, groups, messages, media, integrations, and reporting. It defines external-service and persistence ports.
- **Contracts** contains normal and privileged API DTOs.
- **Infrastructure** implements EF Core persistence, PostgreSQL identity, private media storage, AI-provider access, and other adapters.
- **API** is the composition root. Controllers and hubs translate transport concerns and delegate policy to Application/Domain.
- **MCP** is a separate process. It does not reference Infrastructure or access PostgreSQL directly.

The deployment remains one API process rather than premature microservices, while project and feature boundaries keep business capabilities isolated and testable.

## 3. Normal chat lifecycle

```mermaid
sequenceDiagram
    participant C as Web / Mobile
    participant A as API
    participant U as Application use case
    participant D as PostgreSQL
    participant H as SignalR hub
    participant P as Peer client

    C->>A: Authenticated REST command
    A->>U: Validate identity and request
    U->>D: Persist transaction
    D-->>U: Committed canonical state
    U-->>A: DTO
    A-->>C: Success response
    A->>H: Publish change notification
    H-->>P: Event
    P->>A: REST resynchronization
    A-->>P: Canonical state
```

This ordering prevents realtime notifications from representing uncommitted data. Client-generated operation identifiers and REST reconciliation reduce duplicate display after retries or reconnects.

## 4. Authentication and authorization

Normal users register and sign in through the API. Short-lived access tokens authorize REST requests and SignalR negotiation. Refresh-session restoration is encapsulated by each client; passwords and access tokens are not persisted as application data.

Group authorization is evaluated server-side:

- members can read and participate in their conversations;
- owners can rename a group, add/remove members, and transfer ownership;
- a group owner must transfer ownership before leaving;
- message edit/delete actions are restricted to the sender and supported message state.

MCP and n8n use a separate Integration API boundary. Their shared Integration key is not a normal-user token and is never exposed to Angular or Flutter.

## 5. Realtime client model

Angular uses feature-first standalone components, facades/data-access services, typed configuration, and SignalR notifications followed by REST refresh. Flutter separates feature `data`, `domain`, and `presentation` responsibilities; widgets delegate HTTP, secure storage, and realtime transport to controllers/repositories.

Presence is transition-based and held in memory by the current API instance. A reconnect clears client observations to Unknown until another server transition arrives. Horizontal scale would require a distributed presence registry and SignalR backplane, neither of which is claimed here.

## 6. Media and AI image lifecycle

```mermaid
flowchart LR
    Client[Web / Mobile] -->|authenticated upload| API[Media API]
    API -->|metadata| DB[(PostgreSQL)]
    API -->|normalized bytes| MinIO[(private MinIO bucket)]
    Client -->|authenticated content request| API
    API --> MinIO
    Client -->|explicit generate| AIAPI[AI image endpoint]
    AIAPI --> Provider[AI image provider]
    Provider --> AIAPI
    AIAPI --> DB
    AIAPI --> MinIO
```

PostgreSQL stores media identity, message linkage, content metadata, storage keys, sizes, origin, and AI-generation metadata. It does not store image bytes. MinIO is private; clients never receive its credentials or direct object URLs. Provider keys and raw provider failures remain server-side. Generation is an explicit potentially billable action, separate from the non-generating status check.

The schema is represented by these EF Core migrations:

1. `InitialChatSchema`
2. `AddConversationDirectKey`
3. `AddMediaAssetsAndImageMessages`
4. `AddAiGeneratedMediaMetadata`

## 7. MCP assistant boundary

```mermaid
sequenceDiagram
    participant C as ChatGPT / MCP client
    participant M as RealtimeChat.Mcp
    participant A as Integration API
    participant D as PostgreSQL
    participant R as SignalR clients

    C->>M: Authorization: Bearer token
    M->>M: Authenticate MCP request
    C->>M: tools/list or tools/call
    M->>A: X-Integration-Key
    A->>D: Authorized query/command
    D-->>A: Canonical data
    A-->>M: Safe integration DTO
    M-->>C: MCP result
    A-->>R: Membership/system-message notification
```

Available tools are `list_chat_conversations`, `get_chat_thread`, and `join_group_chat`. The configured assistant is a real active user. A repeated join returns `alreadyMember` and must not create a second membership or system message. MCP bearer authentication and the Backend Integration key must be different secrets; neither may appear in a URL.

## 8. n8n daily-summary flow

```mermaid
flowchart TD
    Trigger[Manual or daily 08:00\nAsia/Ho_Chi_Minh] --> Conversations[List conversations]
    Conversations --> Threads[Retrieve each thread]
    Threads --> Window[Filter to last 24 hours]
    Window --> PerThread[Ollama Vietnamese summary]
    PerThread --> ThreadSheet[ThreadSummaries rows]
    PerThread --> Overall[Aggregate activity]
    Overall --> OverallAI[Ollama overall summary]
    OverallAI --> DailySheet[DailySummary row]
    OverallAI --> Report[Escaped UTF-8 HTML report]
    Report --> Nginx[read-only nginx mount]
    ThreadSheet --> Run[WorkflowRuns audit row]
    DailySheet --> Run
```

The importable workflow references environment variables and the n8n credential name `Realtime Chat Google Sheets`; exported JSON contains no private key. n8n calls the Integration API, Ollama, Google Sheets, and the report volume. It never queries PostgreSQL or MinIO directly.

## 9. Runtime topology

| Process/service | Default local endpoint | Required for |
| --- | --- | --- |
| RealtimeChat.Api | `http://localhost:5157` | All product operations |
| RealtimeChat.Mcp | `http://localhost:5183/mcp` | MCP client tools |
| Angular | `http://localhost:4200` | Web UI |
| PostgreSQL | deployment/local configuration | Durable chat and identity data |
| MinIO | `http://localhost:9000` | Image upload/download and generated media |
| MinIO console | `http://localhost:9001` | Local storage administration |
| n8n | `http://localhost:5678` | Daily automation |
| Ollama | host `http://localhost:11434` | Local summary model |
| Report server | `http://localhost:8088` | Generated daily report |

## 10. Security properties

- Tracked files contain example variable names, not operational secret values.
- Normal clients cannot call privileged Integration routes through their authentication path.
- MCP rejects missing/invalid bearer tokens before tool execution.
- Integration requests require the configured `X-Integration-Key` behavior.
- Media delivery remains authenticated through the API.
- HTML report values are escaped before rendering.
- Google Service Account data stays inside n8n credential storage.

## 11. Deployment and scaling limits

The repository is fully runnable locally, but no public HTTPS MCP/report endpoint is claimed. Production deployment should terminate TLS, provide managed secret injection, durable PostgreSQL and object storage, backups, observability, and explicit retention rules. Multi-instance realtime scale requires a SignalR backplane and distributed presence state. Long-running AI/automation workloads may later move behind durable queues without changing the core client boundaries.

See [Setup and run](setup-and-run.md), [Testing](testing.md), and [Assignment traceability](assignment-traceability.md).
