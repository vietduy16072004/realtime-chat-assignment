# Realtime Chat

Realtime Chat is a production-style, cross-platform messaging assignment built with ASP.NET Core, Angular, and Flutter. It combines durable direct and group chat, realtime delivery, private image storage, AI-assisted image generation, an authenticated MCP assistant boundary, and a scheduled n8n reporting workflow.

## Quick navigation

- [Assignment coverage](#assignment-coverage)
- [Technology stack](#technology-stack)
- [Architecture](#architecture-at-a-glance)
- [n8n workflow](#n8n-automation-workflow)
- [Visual preview](#visual-preview)
- [Reviewer quick start](#reviewer-quick-start)
- [Validation](#validation-snapshot)
- [Documentation](#documentation-index)

## Assignment coverage

| Requirement | Implementation | Evidence/status |
| --- | --- | --- |
| PC chat client | Angular Web | PASS — tests, build, screenshots |
| Android client | Flutter | PASS — analyze, tests, APK build, screenshots |
| iOS target | Flutter iOS project | MANUAL VALIDATION REQUIRED — simulator CI build passed; runtime not claimed |
| Realtime messaging | REST persistence + SignalR notification + REST resync | PASS — automated and manual evidence |
| Authentication and groups | Backend vertical slices + Web/Mobile flows | PASS — tests and screenshots |
| Image messages | Authenticated API + private MinIO | PASS — tests and runtime evidence |
| AI image messages | Server-side provider workflow | PARTIAL — implementation tested; live quota unavailable |
| MCP | Streamable HTTP server and three tools | PASS locally — public HTTPS endpoint not deployed |
| n8n | 24-hour Ollama summaries, Sheets, HTML report | PASS locally — workflow and runtime evidence |
| Google Sheets | Thread, daily, and run outputs | PASS — [public reviewer evidence](https://docs.google.com/spreadsheets/d/1cDGyZVVe_jo4JZi6PDkPe3ksoMnDZ1O3TjqEvgEbgSg/edit?usp=sharing) |

## Capabilities

- Registration, login, session restoration, and password visibility controls.
- Direct conversations and owner-managed groups with rename, member, ownership, and leave actions.
- Paginated text and private image messaging, replies, sender-only edit/delete, receipts, unread state, and presence transitions.
- PostgreSQL persistence followed by SignalR notifications and authoritative REST resynchronization.
- Server-side AI image generation workflow with explicit preview, regenerate, send, and cancel actions.
- Authenticated MCP tools to list conversations, retrieve a thread, and join the configured assistant to a group without duplicates.
- n8n 24-hour per-thread and overall Vietnamese summaries through Ollama, Google Sheets audit rows, and a local HTML report.

## Technology stack

| Layer | Technology |
| --- | --- |
| Backend | .NET 9 / ASP.NET Core, EF Core 9.0.18, Npgsql 9.0.4, SignalR |
| Database | PostgreSQL; n8n Compose uses `postgres:18-alpine` |
| Web | Angular 21.1, TypeScript, RxJS, Vitest 4.0.8 |
| Mobile | Flutter 3.44.6 / Dart 3.12.2 |
| Media | MinIO SDK 7.0.0, private S3-compatible storage, ImageSharp 3.1.12 |
| MCP | ASP.NET Core host, Model Context Protocol SDK 1.4.1 |
| Automation | n8n 2.30.5, Ollama `qwen3:4b`, Google Sheets, nginx Alpine |
| Delivery | Docker Compose and GitHub Actions |

## Architecture at a glance

```mermaid
flowchart LR
    Web[Angular Web] -->|REST + SignalR| API[ASP.NET Core API]
    Mobile[Flutter Mobile] -->|REST + SignalR| API
    Client[ChatGPT / MCP client] -->|Bearer-authenticated MCP| MCP[RealtimeChat.Mcp]
    MCP -->|X-Integration-Key| API
    N8N[n8n] -->|X-Integration-Key| API
    API --> DB[(PostgreSQL)]
    API --> MinIO[(Private MinIO)]
    API --> AI[AI image provider]
    N8N --> Ollama[Ollama qwen3:4b]
    N8N --> Sheets[Google Sheets]
    N8N --> Report[Local HTML report]
```

Clients never access PostgreSQL, MinIO, provider credentials, or privileged Integration APIs directly. See the complete [architecture](docs/architecture.md) and [assignment traceability matrix](docs/assignment-traceability.md).

## n8n Automation Workflow

The importable n8n workflow is scheduled batch/pull automation rather than a per-message realtime hook. A **Manual Trigger** supports reviewer demos, while **Daily 08:00 Schedule** runs every day in `Asia/Ho_Chi_Minh`. Each run loads a fixed 24-hour chat window, produces concise Vietnamese thread and overall summaries with Ollama `qwen3:4b`, appends Google Sheets audit rows, and writes an escaped UTF-8 HTML report.

```mermaid
flowchart LR
    A[Manual Trigger] --> C[Initialize Window]
    B[Daily 08:00 Schedule] --> C
    C --> D[List and normalize 24h activity]
    D --> E[Build Thread Prompts]
    E --> F[Loop Over Threads batch 1]
    F --> G[Ollama or zero-message summary]
    G --> H[Collect thread summaries]
    H --> I[Ollama overall summary and report]
    I --> J[Append thread and daily rows]
    J --> K[Write HTML Report]
    K --> L[Append WorkflowRuns]
    C -. invalid configuration .-> X[Prepare Failed Run]
    D -. invalid API data .-> X
    H -. invalid summaries .-> X
    I -. invalid overall result .-> X
    X --> L
```

### Explore the workflow

- [View the importable workflow JSON](automation/n8n/realtime-chat-daily-summary.json)
- [Read the complete n8n setup and runtime guide](docs/n8n-chat-summary-workflow.md)
- [View the workflow canvas screenshots](docs/screenshots.md#n8n-workflow-automation)
- [Open the public Google Sheets output](https://docs.google.com/spreadsheets/d/1cDGyZVVe_jo4JZi6PDkPe3ksoMnDZ1O3TjqEvgEbgSg/edit?usp=sharing)

GitHub displays the workflow as JSON. Import the JSON into n8n to inspect and run the interactive canvas.

## Visual preview

| Angular Web | Flutter Mobile | n8n automation |
| --- | --- | --- |
| <img src="Images/web/HomePage_PC.png" alt="Angular Web conversation workspace" width="420"> | <img src="Images/flutter/BoxChat_Mobile.png" alt="Flutter Mobile chat thread" width="210"> | <img src="Images/n8n%20workflow/n8n_Workflow2.png" alt="Successful n8n workflow execution" width="420"> |

[View the full visual walkthrough](docs/screenshots.md).

## Reviewer quick start

1. Read [Setup and run](docs/setup-and-run.md) for prerequisites, local environment variables, migrations, and startup order.
2. Use [Testing](docs/testing.md) for exact automated and manual verification commands.
3. Review the [screenshots and visual evidence](docs/screenshots.md).
4. Follow the specialized guides for [MCP](docs/mcp-chatgpt-integration.md), [MCP end-user flow](docs/mcp-user-flow-and-ui.md), and [n8n automation](docs/n8n-chat-summary-workflow.md).

Typical local startup:

```powershell
# PostgreSQL must already be reachable.
Set-Location .\infra\media
docker compose up -d
Set-Location ..\..

powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\scripts\run-mcp-local.ps1"

# Separate terminal
Set-Location .\apps\web
npm ci
npm start

# Separate terminal, Android emulator
Set-Location .\apps\mobile
flutter pub get
flutter run
```

Main local endpoints:

| Service | URL |
| --- | --- |
| Angular | <http://localhost:4200> |
| Backend API | <http://localhost:5157> |
| MCP | <http://localhost:5183/mcp> |
| MinIO API / console | <http://localhost:9000> / <http://localhost:9001> |
| n8n | <http://localhost:5678> |
| Daily report | <http://localhost:8088> |

## MCP integration summary

`RealtimeChat.Mcp` exposes Streamable HTTP at `http://localhost:5183/mcp`. An authorized MCP client can discover `list_chat_conversations`, `get_chat_thread`, and `join_group_chat`. The MCP bearer token protects the protocol endpoint; a different Integration key protects MCP-to-Backend calls. Local health/smoke validation passed, while a public HTTPS address remains a deployment requirement. See the [MCP guide](docs/mcp-chatgpt-integration.md).

## Repository map

```text
.
├── apps
│   ├── backend          # Domain, Application, Infrastructure, API, MCP, tests
│   ├── web              # Angular standalone client
│   └── mobile           # Flutter Android/iOS client
├── automation/n8n       # Importable daily-summary workflow
├── infra                # MinIO and n8n/report Docker Compose stacks
├── docs                 # Setup, testing, architecture, and integration guides
├── scripts              # Safe local launch and smoke-test utilities
├── Images               # Committed submission screenshots
└── .github/workflows    # Backend, Web, and Mobile CI
```

## Validation snapshot

- Backend Release build: 0 warnings and 0 errors.
- Backend: 34 Domain + 83 Application + 72 Integration/MCP = **189/189 tests passed**.
- Angular: **521/521 tests passed**; production build passed with two non-blocking component-style budget warnings.
- Flutter: format check and analyze passed; **75/75 tests passed**; Android debug APK built successfully.
- iOS: latest unchanged-Mobile CI built the simulator target with `--no-codesign` successfully; device runtime remains manual.
- n8n: Compose configuration, workflow structure, environment references, JavaScript code nodes, running services, Ollama model, and report HTTP response passed local checks.
- MCP: local authentication, initialization, tool discovery, conversation listing, and thread retrieval passed. The state-changing join was not repeated during final documentation validation.

The full command log, caveats, and manual scenarios are in [docs/testing.md](docs/testing.md).

## Security and limitations

- Secrets belong in User Secrets, environment variables, or untracked local configuration. Example files contain names only.
- Operational secrets should be rotated through their owning platform and never copied into issue/PR logs.
- MCP bearer tokens and Backend Integration keys are different secrets and never belong in URLs.
- Workflow exports contain no Google private key or runtime credential data.
- The report server and MCP endpoint are locally validated; public HTTPS deployment is pending.
- Live AI image generation was not verified without provider billing/quota.
- Presence is held in memory per API instance; distributed presence/SignalR scale-out is not configured.
- PostgreSQL migrations are applied explicitly and are never run automatically by the clients.

## Documentation index

- [Setup and run](docs/setup-and-run.md)
- [Testing and validation](docs/testing.md)
- [Architecture](docs/architecture.md)
- [Assignment traceability](docs/assignment-traceability.md)
- [Screenshots](docs/screenshots.md)
- [MCP integration](docs/mcp-chatgpt-integration.md)
- [MCP user flow and UI](docs/mcp-user-flow-and-ui.md)
- [n8n daily summary workflow](docs/n8n-chat-summary-workflow.md)
- [AI image messaging](docs/ai-image-messaging.md)
- [Backend Integration API](docs/backend-integration.md)
- [Architecture decision record](docs/adr/0001-modular-monolith-clean-architecture.md)

## Reviewer notes and public evidence

The workflow writes reviewer-visible rows to the approved [Google Sheets workbook](https://docs.google.com/spreadsheets/d/1cDGyZVVe_jo4JZi6PDkPe3ksoMnDZ1O3TjqEvgEbgSg/edit?usp=sharing). The workbook is evidence only; no credential or private key is stored in this repository.
