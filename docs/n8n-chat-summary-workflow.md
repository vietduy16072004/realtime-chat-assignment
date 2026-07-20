# n8n daily chat-summary workflow

## Purpose

Phase 5.3 adds a separate n8n automation that summarizes Realtime Chat activity from the previous 24 hours. It supports manual execution for review and a published daily schedule at 08:00 in `Asia/Ho_Chi_Minh`.

The import artifact is [realtime-chat-daily-summary.json](../automation/n8n/realtime-chat-daily-summary.json). It does not replace or modify the existing **Environment Smoke Test** or **Google Sheets Setup Test** workflows.

## Data flow

```mermaid
flowchart LR
    PostgreSQL[(PostgreSQL chat data)] --> Integration[Backend Integration API]
    Trigger[Manual or daily 08:00 trigger] --> Integration
    Integration --> Group[Group messages by conversation]
    Group --> ThreadAI[Ollama qwen3:4b thread summaries]
    ThreadAI --> OverallAI[Ollama qwen3:4b overall summary]
    OverallAI --> Sheets[Google Sheets]
    OverallAI --> Report[UTF-8 HTML report]
    Report --> Nginx[Local nginx report server]
```

All external calls are made by n8n HTTP Request nodes. Code nodes only validate and transform data because the n8n Code sandbox has no network access.

## Authoritative Backend contract

The workflow reuses the current Integration API without Backend changes:

- `GET /api/integration/conversations?limit=200&cursor=...`
- `GET /api/integration/messages?from=...&to=...&limit=500&cursor=...`
- Header: `X-Integration-Key`

The conversations response is `items`, `nextCursor`, and `hasMore`. The system message-range response has the same page shape; each message contains its safe `conversation` context. Both nodes follow opaque cursors until `hasMore` is false. The message endpoint receives one fixed UTC `from`/`to` window spanning exactly 24 hours.

The workflow sends only safe textual projections to Ollama. It excludes sender email addresses and never forwards `media.contentUrl`, private MinIO locations, credentials, request headers, or deleted content. Image messages become a simple image marker.

## Runtime configuration

Add these names to the existing Git-ignored `infra/n8n/.env` file:

```dotenv
CHAT_INTEGRATION_BASE_URL=http://host.docker.internal:5157
CHAT_INTEGRATION_KEY=use-the-existing-backend-integration-key
OLLAMA_BASE_URL=http://host.docker.internal:11434
OLLAMA_MODEL=qwen3:4b
GOOGLE_SHEETS_SPREADSHEET_ID=use-the-target-spreadsheet-id
REPORT_PUBLIC_URL=http://localhost:8088
REPORT_HOST_PORT=8088
```

The displayed values describe locations and value purposes only. Never copy a real Integration Key, credential JSON, private key, or spreadsheet identifier into tracked files or workflow parameters.

Apply Compose changes without deleting volumes:

```powershell
docker compose --project-directory infra/n8n -f infra/n8n/compose.yml config --quiet
docker compose --project-directory infra/n8n -f infra/n8n/compose.yml up -d
```

The Backend must be running and reachable from the n8n container at `CHAT_INTEGRATION_BASE_URL`. Ollama must expose `qwen3:4b` at the configured host URL.

## Google Sheets schema

The first row of each sheet must contain these exact headers:

| Sheet | Headers |
| --- | --- |
| `ThreadSummaries` | `GeneratedAt`, `ConversationId`, `ConversationName`, `ConversationType`, `MessageCount`, `LastMessageAt`, `Summary` |
| `DailySummary` | `GeneratedAt`, `WindowStart`, `WindowEnd`, `ConversationCount`, `MessageCount`, `OverallSummary`, `ReportUrl` |
| `WorkflowRuns` | `RunAt`, `Status`, `ConversationsProcessed`, `MessagesProcessed`, `Model`, `DurationSeconds`, `Error` |

The target spreadsheet must be shared with the service-account email configured in n8n.

## Runtime evidence

Reviewers can inspect the generated `ThreadSummaries`, `DailySummary`, and `WorkflowRuns` rows through the [public read-only Google Sheets evidence](https://docs.google.com/spreadsheets/d/1cDGyZVVe_jo4JZi6PDkPe3ksoMnDZ1O3TjqEvgEbgSg/edit?usp=sharing). This link is evidence from the validated runtime; the workflow still uses `GOOGLE_SHEETS_SPREADSHEET_ID` rather than embedding a deployment identifier.

## Import and credential selection

1. Open <http://localhost:5678> and choose **Import from File**.
2. Select `automation/n8n/realtime-chat-daily-summary.json`.
3. Open each Google Sheets node:
   - **Append ThreadSummaries**
   - **Append DailySummary**
   - **Append WorkflowRuns**
4. Select the existing Service Account credential named **Realtime Chat Google Sheets**.
5. Confirm the spreadsheet expression uses `GOOGLE_SHEETS_SPREADSHEET_ID` and that each node points to its matching sheet name.
6. Save the imported workflow. Leave it inactive until the manual test passes.

The workflow JSON references the credential name only. It contains no credential ID, client email, private key, Integration Key, or token.

The three append nodes carry a complete, portable `columns.schema` for Google Sheets node type version 4.7. The schema matches the headers above and does not require the editor to resolve the environment-based Spreadsheet ID before a manual execution.

## Manual test

1. Start the Backend, Ollama, n8n, and `report-server`.
2. Run the safe prerequisite check from the repository root:

   ```powershell
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\scripts\test-n8n-chat-summary-prerequisites.ps1"
   ```

3. In n8n, open **Realtime Chat - Daily 24h Summary** and select **Test workflow**.
4. Confirm both Integration API pagination nodes finish without an authentication or contract error.
5. Confirm Ollama thread summaries and the overall summary are concise Vietnamese text and contain no thinking section.
6. Confirm one row per conversation appears in `ThreadSummaries`, one row appears in `DailySummary`, and one terminal row appears in `WorkflowRuns`.
7. Open `REPORT_PUBLIC_URL` and verify the generated time, 24-hour window, counts, overall summary, and conversation summaries.
8. A conversation with no messages in the window must show zero messages and the explicit no-message summary.

After the manual execution passes, publish/activate the workflow. The Schedule Trigger then runs every day at 08:00 using the workflow timezone `Asia/Ho_Chi_Minh`.

## Ollama behavior

Both Ollama HTTP nodes call `/api/chat` with:

- `model` from `OLLAMA_MODEL` (`qwen3:4b` in the supplied example);
- `stream: false`;
- `think: false`;
- `keep_alive: 30m`, low temperature, and bounded context/output settings supported by Ollama 0.32.1;
- a 600-second response timeout;
- prompts requesting concise Vietnamese output and forbidding reasoning/thinking output.

Active threads pass through **Loop Over Threads** with batch size 1, so only one request is sent to an Ollama instance configured with `OLLAMA_NUM_PARALLEL=1`. The loop's `done` output collects every thread result before the overall summary begins.

Conversations with zero messages bypass Ollama and receive the deterministic summary `Không có tin nhắn trong 24 giờ gần nhất.`. They remain present in `ThreadSummaries` and the HTML report. A failure affecting only one active thread receives a safe fallback summary and sanitized warning, allowing the remaining summaries and overall report to complete. System-level failures that prevent the report still use the existing failure path.

The workflow strips any unexpected `<think>...</think>` block before writing summaries. It does not include deleted text, email addresses, private media URLs, request headers, or secrets in Ollama prompts or recorded errors.

## Report hosting

n8n writes UTF-8 HTML to `/reports/index.html`. User-controlled values are HTML-escaped before interpolation. The host directory `infra/n8n/reports` is mounted read-write only for n8n and read-only at `/usr/share/nginx/html` for `nginx:alpine`.

The default local report URL is <http://localhost:8088>. `REPORT_PUBLIC_URL` is written to `DailySummary`; it is configuration, not a hardcoded deployment claim.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Integration API returns 401 | `CHAT_INTEGRATION_KEY` does not match Backend `Integration:ApiKey` or the Backend configuration is disabled |
| Integration API is unavailable from n8n | Backend is stopped, bound only to loopback, or `CHAT_INTEGRATION_BASE_URL` is incorrect for Docker-to-host access |
| Ollama connection fails | Ollama is stopped or is not reachable at `host.docker.internal:11434` |
| Ollama reports model missing | `qwen3:4b` is not installed or `OLLAMA_MODEL` differs from the installed tag |
| Google Sheets append fails | Credential was not selected, spreadsheet was not shared with the service account, spreadsheet ID is wrong, or headers do not match |
| Report returns 404 | The workflow has not produced `/reports/index.html` yet or `report-server` is not running |
| Scheduled run does not occur | The workflow was saved but not published/activated |

Do not run `docker compose down -v`. It removes the named volumes containing n8n state.

## Safe validation commands

```powershell
docker compose --project-directory infra/n8n -f infra/n8n/compose.yml config --quiet
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\scripts\test-n8n-chat-summary-prerequisites.ps1"
```

The optional `-TestIntegrationApi` switch makes one authenticated `limit=1` request using environment variables from the current PowerShell process. It never prints the key or response content.

Reviewer navigation: [Setup and run](setup-and-run.md) · [Testing](testing.md) · [Automation screenshots](screenshots.md#infrastructure-and-automation) · [Assignment traceability](assignment-traceability.md)
