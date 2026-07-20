# Assignment traceability

Status values are conservative: **PASS**, **PARTIAL**, **MANUAL VALIDATION REQUIRED**, or **NOT AVAILABLE**.

| Assignment requirement | Implementation | Source/docs | Automated evidence | Runtime evidence | Status |
| --- | --- | --- | --- | --- | --- |
| PC chat client | Angular standalone Web client | `apps/web`; [Web README](../apps/web/README.md) | 521/521 tests; production build | Web screenshots and two-client checklist | PASS |
| Android client | Flutter Mobile client | `apps/mobile`; [Mobile README](../apps/mobile/README.md) | Analyze; 75/75 tests; APK build | Mobile screenshots | PASS |
| iOS target | Flutter iOS project | `apps/mobile/ios`; [Testing](testing.md) | macOS CI simulator build | Physical-device runtime not exercised | MANUAL VALIDATION REQUIRED |
| Technology and architecture | .NET modular monolith, Angular, Flutter, integrations | [Architecture](architecture.md); ADR | Project boundaries and full suites | Local multi-service runtime | PASS |
| Registration/authentication | Access/refresh flow and normal-user UIs | Authentication slices and client auth features | Backend and client auth tests | Login/register screenshots | PASS |
| Direct chat | Direct-conversation uniqueness and client flows | Conversation slices; client features | Backend/Application/client tests | Two-account checklist | PASS |
| Group chat | Group create, rename, member, owner, leave rules | Conversation slices; [screenshots](screenshots.md) | Integration/client tests | Web/Mobile group evidence | PASS |
| Realtime messages | Persist by REST, notify by SignalR, reconcile by REST | [Architecture](architecture.md#3-normal-chat-lifecycle) | Integration/client tests | Two-client reconnect checklist | PASS |
| Reply/edit/delete | Message vertical slices and client actions | Message slices; client conversation features | Backend and client tests | Manual E2E checklist | PASS |
| Receipts/unread/presence | Durable receipts/unread plus transition presence | Backend realtime/message features | Backend/client tests | Two-account checklist | PASS |
| Image sending/receiving | Authenticated Media API and private MinIO | [Media](backend-media.md); [AI/media flow](architecture.md#6-media-and-ai-image-lifecycle) | Backend/client tests | MinIO and client screenshots | PASS |
| AI-assisted image messaging | Server provider adapter; preview/regenerate/send/cancel | [AI image guide](ai-image-messaging.md) | Contract and client UI tests | Live provider billing/quota unavailable | PARTIAL |
| MCP server address | Streamable HTTP MCP at local address | [MCP guide](mcp-chatgpt-integration.md) | MCP/Integration tests | `http://localhost:5183/mcp` validated | PASS |
| MCP list conversations | `list_chat_conversations` | MCP tool and Integration API | MCP/Integration tests | Current local smoke | PASS |
| MCP retrieve/summarize thread | `get_chat_thread`; client performs summary | [MCP user flow](mcp-user-flow-and-ui.md) | MCP/Integration tests | Current local smoke | PASS |
| MCP join group | `join_group_chat` with active assistant | [MCP guide](mcp-chatgpt-integration.md) | Idempotency tests | Earlier local join validation | PASS |
| MCP public HTTPS | Deployment boundary | [MCP limitations](mcp-chatgpt-integration.md#chatgpt-runtime-limitations) | Not applicable | Local endpoint only | NOT AVAILABLE |
| n8n retrieve threads | Privileged paginated Integration API calls | Workflow JSON; [n8n guide](n8n-chat-summary-workflow.md) | JSON/Code-node checks | Successful workflow evidence | PASS |
| n8n per-thread summaries | 24-hour filter and sequential Ollama `/api/chat` | [n8n guide](n8n-chat-summary-workflow.md) | Prerequisite and JS syntax checks | `ThreadSummaries` evidence | PASS |
| n8n overall 24-hour summary | Aggregation and second Ollama summary | Workflow JSON; n8n guide | Workflow structure checks | `DailySummary` evidence | PASS |
| Web report publication | Escaped UTF-8 HTML and read-only nginx mount | `infra/n8n`; n8n guide | Compose and source checks | Local report HTTP 200 | PASS |
| Public report deployment | External hosting | [Known checks](testing.md#known-manual-or-unavailable-checks) | Not applicable | Localhost only | NOT AVAILABLE |
| Google Sheets | Thread, daily, and run audit outputs | n8n guide; [public workbook](https://docs.google.com/spreadsheets/d/1cDGyZVVe_jo4JZi6PDkPe3ksoMnDZ1O3TjqEvgEbgSg/edit?usp=sharing) | Credential-name/header checks | Reviewer-visible rows | PASS |
| Complete repository | Backend, clients, automation, infrastructure, docs | [Repository map](../README.md#repository-map) | CI and documented local suites | Local services/screenshots | PASS |
| README/setup instructions | Reviewer navigation and ordered startup | [README](../README.md); [Setup](setup-and-run.md) | Link/path validation | Commands checked against source | PASS |
| Dedicated testing evidence | Exact commands, totals, warnings, limitations | [Testing](testing.md) | Final validation rerun | Runtime smoke evidence | PASS |
| Development history | Feature and integration commits/PRs retained | Git history | Non-rewritten history | Reviewer can inspect repository log | PASS |
| Secret handling | Ignored local config, server-only credentials, private media | [Security](../README.md#security-and-limitations) | Staged secret/path scan | No credential shown in evidence | PASS |

## Reviewer route

1. Start with [Setup and run](setup-and-run.md).
2. Execute or inspect [Testing and validation](testing.md).
3. Review the [visual evidence](screenshots.md).
4. Inspect [Architecture](architecture.md), [MCP](mcp-chatgpt-integration.md), and [n8n](n8n-chat-summary-workflow.md) for security and contract details.
