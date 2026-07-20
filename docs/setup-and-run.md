# Setup and run

This guide starts the complete local assignment without committing credentials. Run commands from the repository root unless a step changes directory.

## 1. Prerequisites

| Tool/service | Expected version or role |
| --- | --- |
| Git | Repository checkout |
| .NET SDK | 9.0.x (validated with 9.0.305) |
| Node.js / npm | Node 24; npm 11 (lockfile records 11.6.2) |
| Flutter / Dart | Flutter 3.44.6; Dart 3.12.2 |
| Docker Desktop | MinIO and n8n stacks |
| PostgreSQL | Backend application database |
| Ollama | Host installation with `qwen3:4b` for summaries |
| Android tooling | Emulator/device for Flutter Android |
| Xcode on macOS | Flutter iOS simulator/device |

## 2. Clone the repository

```powershell
git clone https://github.com/vietduy16072004/realtime-chat-assignment.git
Set-Location .\realtime-chat-assignment
```

Use the default branch unless reviewing a specific Pull Request.

## 3. Local configuration rules

Never place real credentials in a tracked file. Use .NET User Secrets, process environment variables, or ignored local `.env`/`.local` files. The repository example files document variable names only.

Backend configuration includes the PostgreSQL connection, JWT signing, MinIO, AI-provider, Chat Assistant, and Integration API settings. MCP needs its own bearer token plus the Backend Integration key. These must be different values.

Relevant Backend/MCP environment-variable names are:

```text
Integration__ApiKey
ChatAssistant__UserId
Mcp__BackendBaseUrl
Mcp__IntegrationKey
Mcp__ChatGptBotUserId
Mcp__Authentication__Enabled
Mcp__Authentication__AccessToken
AiImage__Enabled
AiImage__Provider
AiImage__OpenAI__ApiKey
AiImage__OpenAI__BaseUrl
AiImage__OpenAI__Model
AiImage__OpenAI__Size
AiImage__OpenAI__Quality
AiImage__OpenAI__OutputFormat
AiImage__OpenAI__TimeoutSeconds
```

The two assistant-user settings identify the same dedicated active user; they are identifiers, not secrets. Provider and authentication values remain server-side. Exact AI behavior and supported output are documented in [AI image messaging](ai-image-messaging.md).

The n8n stack uses the following environment-variable names:

```text
N8N_DB_PASSWORD
N8N_ENCRYPTION_KEY
N8N_HOST_PORT
CHAT_INTEGRATION_BASE_URL
CHAT_INTEGRATION_KEY
OLLAMA_BASE_URL
OLLAMA_MODEL
GOOGLE_SHEETS_SPREADSHEET_ID
REPORT_PUBLIC_URL
REPORT_HOST_PORT
```

For Docker Desktop, the expected Ollama URL is `http://host.docker.internal:11434` and the model is `qwen3:4b`. The Google Sheets credential is selected in n8n by the name `Realtime Chat Google Sheets`; its private key is never embedded in workflow JSON.

Copy `infra/media/.env.example` and `infra/n8n/.env.example` to their local `.env` names, then populate them privately. Root `.env`, infrastructure `.env`, `.local`, service-account JSON, logs, and generated reports are ignored and must not be staged. Store the Google private key only in n8n's credential store.

## 4. Restore and database migration

```powershell
dotnet restore RealtimeChat.sln

dotnet ef database update `
  --project apps/backend/src/RealtimeChat.Infrastructure/RealtimeChat.Infrastructure.csproj `
  --startup-project apps/backend/src/RealtimeChat.Api/RealtimeChat.Api.csproj `
  --context RealtimeChatDbContext
```

Apply migrations only after reviewing the target connection. The current sequence creates chat/identity state, direct-conversation uniqueness, image media, and AI-generated media metadata.

## 5. Private MinIO media storage

Copy the names from `infra/media/.env.example` into local environment configuration and supply non-default values. Then:

```powershell
Set-Location .\infra\media
docker compose config --quiet
docker compose up -d
Set-Location ..\..
```

- S3 API: <http://localhost:9000>
- Administration console: <http://localhost:9001>

MinIO is required for image upload/download and generated media. Text-only chat and the three MCP tools do not require MinIO.

## 6. Backend and MCP

The repository launcher reads ignored local configuration, starts the API and MCP, writes ignored logs, and waits for health readiness:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\scripts\run-mcp-local.ps1"
```

Default endpoints:

- Backend: <http://localhost:5157>
- Backend health: <http://localhost:5157/health/live> and <http://localhost:5157/health/ready>
- MCP: <http://localhost:5183/mcp>
- MCP health: <http://localhost:5183/health/live> and <http://localhost:5183/health/ready>

To run only the Backend explicitly:

```powershell
dotnet run --project apps/backend/src/RealtimeChat.Api/RealtimeChat.Api.csproj -- --urls http://localhost:5157
```

To stop the launcher-owned Backend/MCP processes:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\scripts\stop-mcp-local.ps1"
```

The stop script does not delete Docker volumes or database data.

## 7. Angular Web

```powershell
Set-Location .\apps\web
npm ci
npm start
```

Open <http://localhost:4200>. The development configuration calls the Backend at `http://localhost:5157`. Web code never receives the Integration key, MCP bearer token, MinIO credentials, or AI-provider key.

## 8. Flutter Mobile

```powershell
Set-Location .\apps\mobile
flutter pub get
flutter devices
flutter run -d <device-id>
```

The default API address is `http://10.0.2.2:5157` on an Android emulator and `http://127.0.0.1:5157` on iOS. For a physical device, pass a reachable host address:

```powershell
flutter run -d <device-id> --dart-define=API_BASE_URL=http://<host-address>:5157
```

`API_BASE_URL` is routing configuration, not a secret. Do not place credentials in `--dart-define`.

## 9. n8n, Ollama, Google Sheets, and report server

Create an ignored `infra/n8n/.env` from `infra/n8n/.env.example`, supplying runtime values without changing the example. Ensure the Backend Integration API is reachable from Docker and Ollama contains the model:

```powershell
ollama pull qwen3:4b

powershell.exe -NoProfile -ExecutionPolicy Bypass `
  -File ".\scripts\test-n8n-chat-summary-prerequisites.ps1"

Set-Location .\infra\n8n
docker compose config --quiet
docker compose up -d
Set-Location ..\..
```

Open n8n at <http://localhost:5678>. Import `automation/n8n/realtime-chat-daily-summary.json`, select `Realtime Chat Google Sheets` on each Sheets node, and run the Manual Trigger once. The schedule is daily at 08:00 in `Asia/Ho_Chi_Minh`.

In Google Cloud, create or select a Service Account with Sheets access, store its JSON credential in n8n, and share the target workbook with that account from the Google Sheets UI. Do not paste the Service Account email, credential identifier, or private key into repository files. The workbook must contain `ThreadSummaries`, `DailySummary`, and `WorkflowRuns` with the headers documented in the [n8n guide](n8n-chat-summary-workflow.md).

The generated report is served at <http://localhost:8088>. Never run `docker compose down -v` unless permanent volume deletion is explicitly intended.

## 10. Service endpoints and network context

| Service | Browser/host URL | Docker-to-host URL | Purpose |
| --- | --- | --- | --- |
| Angular | `http://localhost:4200` | Not used | Web client |
| Backend API | `http://localhost:5157` | configured `CHAT_INTEGRATION_BASE_URL` | REST API |
| SignalR | `http://localhost:5157/hubs/chat` | Not used by n8n | Realtime hub |
| MCP | `http://localhost:5183/mcp` | Not used | Streamable HTTP MCP |
| n8n | `http://localhost:5678` | Internal service network | Workflow editor/runtime |
| MinIO API | `http://localhost:9000` | Compose service address | Private object storage |
| MinIO console | `http://localhost:9001` | Not used | Storage inspection |
| Ollama | `http://localhost:11434` | `http://host.docker.internal:11434` | Local LLM |
| Report server | `http://localhost:8088` | Shared report volume | HTML daily summary |

The actual Docker Backend URL depends on the platform and environment file; use the validated value rather than assuming `localhost` from inside a container.

## 11. MCP client use

Use an HTTP-streamable MCP client pointed at `http://localhost:5183/mcp`. Supply the bearer token through the client's secure Authorization-header field, not in the URL. No additional client header is required; the MCP server supplies `X-Integration-Key` when it calls the Backend.

The safe repository smoke test is:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass `
  -File ".\scripts\test-mcp-local.ps1" `
  -AutoSelectGroup
```

Adding `-TestJoin` performs a real membership command. See [MCP integration](mcp-chatgpt-integration.md) before using the state-changing option.

## 12. Health checks

```powershell
Invoke-WebRequest http://localhost:5157/health/live -UseBasicParsing
Invoke-WebRequest http://localhost:5157/health/ready -UseBasicParsing
Invoke-WebRequest http://localhost:5183/health/live -UseBasicParsing
Invoke-WebRequest http://localhost:5183/health/ready -UseBasicParsing
Invoke-WebRequest http://localhost:8088 -UseBasicParsing
```

`live` confirms the process is running. `ready` additionally verifies required configuration/dependencies. A 503 readiness response is a configuration/dependency signal, not permission to expose secrets in logs.

## 13. Shutdown and restart

Stop foreground Angular/Flutter commands with `Ctrl+C`, then stop launcher-owned Backend/MCP processes with the provided stop script. Docker stacks may be stopped without deleting volumes:

```powershell
Set-Location .\infra\media
docker compose stop
Set-Location ..\n8n
docker compose stop
```

For verification commands and expected outcomes, continue with [Testing](testing.md).

## 14. Troubleshooting

| Symptom | Safe check |
| --- | --- |
| Backend readiness fails | Verify PostgreSQL reachability, applied migrations, and required configuration names |
| Images fail | Verify MinIO containers, bucket initialization, and private media configuration |
| Android cannot reach API | Use `10.0.2.2` for the emulator or a reachable LAN address for a physical device |
| MCP readiness returns 503 | Verify Backend URL, distinct MCP/Integration secrets, and configured active assistant user |
| Integration call returns 401 | Verify server-to-server Integration-key configuration without printing it |
| n8n cannot reach host services | Use Docker's `host.docker.internal` address where documented |
| Ollama model missing | Run `ollama list`, then pull `qwen3:4b` if absent |
| Sheets append fails | Re-select the named credential, confirm workbook sharing, ID, and exact headers |
| Report returns 404 | Run the workflow once and confirm report-server is mounted/running |

If configuration changes, restart only the affected service. Never use `docker compose down -v` as routine troubleshooting because it deletes named-volume data.
