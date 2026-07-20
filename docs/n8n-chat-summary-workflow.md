# n8n daily chat-summary workflow

## Purpose

Phase 5.3 adds a separate n8n automation that summarizes Realtime Chat activity from the previous 24 hours. It supports manual execution for review and a published daily schedule at 08:00 in `Asia/Ho_Chi_Minh`.

The import artifact is [realtime-chat-daily-summary.json](../automation/n8n/realtime-chat-daily-summary.json). It does not replace or modify the existing **Environment Smoke Test** or **Google Sheets Setup Test** workflows.

## Where are the n8n nodes?

Reviewers have three complementary views of the same workflow:

- **Importable source:** [realtime-chat-daily-summary.json](../automation/n8n/realtime-chat-daily-summary.json)
- **Static canvas evidence:** [workflow screenshots](screenshots.md#n8n-workflow-automation) from `Images/n8n workflow/`
- **Interactive canvas:** import the JSON into n8n 2.30.5 and open **Realtime Chat - Daily 24h Summary**

GitHub can display and diff the JSON, but it cannot render an interactive n8n canvas. The repository artifact is intentionally inactive after import and contains credential names only; select the local Google Sheets credential before a manual run.

## Full workflow node map

This map follows the executable nodes and connections in the portable JSON. Validation and failure edges converge on the same sanitized run-log output.

```mermaid
flowchart TD
    subgraph Triggers
        MT[Manual Trigger]
        ST[Daily 08:00 Schedule]
    end

    subgraph Initialization
        IW[Initialize Window]
        CV{Config Valid?}
    end

    subgraph Data_Collection[Data Collection]
        LC[List All Conversations]
        NC[Normalize Conversations]
        COV{Conversations Valid?}
        LM[List Messages In Window]
        NA[Normalize 24h Activity]
        AV{Activity Valid?}
        HC{Has Conversations?}
    end

    subgraph Thread_Summaries[Thread Summaries]
        BP[Build Thread Prompts]
        LOOP[Loop Over Threads]
        NEED{Thread Needs Ollama?}
        TO[Summarize Threads With Ollama]
        NR[Normalize Thread Response]
        ZM[Prepare Zero Message Summary]
        NS[Normalize Thread Summaries]
        TSV{Thread Summaries Valid?}
        NONE[No Thread Summaries]
    end

    subgraph Overall_Summary[Overall Summary]
        OP[Prepare Overall Prompt]
        OO[Summarize Overall With Ollama]
        FR[Finalize Report]
        OV{Overall Summary Valid?}
    end

    subgraph Outputs
        HR{Has Thread Rows?}
        SR[Split Thread Rows]
        ATS[Append ThreadSummaries]
        DR[Prepare Daily Row]
        ADS[Append DailySummary]
        RF[Prepare Report File]
        WH[Write HTML Report]
        DONE[Prepare Completed Run]
        RUNS[Append WorkflowRuns]
    end

    subgraph Failure_Handling[Failure Handling]
        FAIL[Prepare Failed Run]
    end

    MT --> IW
    ST --> IW
    IW --> CV
    CV -->|valid| LC
    CV -. invalid .-> FAIL
    LC --> NC --> COV
    COV -->|valid| LM
    COV -. invalid .-> FAIL
    LM --> NA --> AV
    AV -->|valid| HC
    AV -. invalid .-> FAIL
    HC -->|yes| BP --> LOOP
    HC -->|no| NONE --> OP
    LOOP -->|next item| NEED
    NEED -->|yes| TO --> NR --> LOOP
    NEED -->|no| ZM --> LOOP
    LOOP -->|done| NS --> TSV
    TSV -->|valid| OP
    TSV -. invalid .-> FAIL
    OP --> OO --> FR --> OV
    OV -->|valid| HR
    OV -. invalid .-> FAIL
    HR -->|yes| SR --> ATS --> DR
    HR -->|no| DR
    DR --> ADS --> RF --> WH --> DONE --> RUNS
    FAIL --> RUNS
```

All external calls are made by n8n HTTP Request nodes. Code nodes only validate and transform data because the n8n Code sandbox has no network access.

## Workflow node inventory

The portable workflow contains **34 executable nodes**, **5 Sticky Notes**, **42 connection edges**, **2 triggers**, **3 Google Sheets nodes**, **2 Ollama HTTP Request nodes**, and **15 Code nodes**. Counts are calculated from the current JSON; Sticky Notes are excluded from the executable-node total.

<details>
<summary><strong>View the complete workflow node inventory</strong></summary>

| Stage | Node name | Node type | Purpose |
| --- | --- | --- | --- |
| Triggers | Manual Trigger | `n8n-nodes-base.manualTrigger` | Starts an explicit reviewer/developer run. |
| Triggers | Daily 08:00 Schedule | `n8n-nodes-base.scheduleTrigger` | Starts the daily run in the workflow timezone. |
| Initialization | Initialize Window | `n8n-nodes-base.code` | Fixes run timestamps, the 24-hour UTC window, configuration, and safe run state. |
| Initialization | Config Valid? | `n8n-nodes-base.if` | Routes missing/invalid configuration to sanitized failure logging. |
| Data collection | List All Conversations | `n8n-nodes-base.httpRequest` | Pages through the Integration API conversation list. |
| Data collection | Normalize Conversations | `n8n-nodes-base.code` | Validates and aggregates opaque-cursor conversation pages. |
| Data collection | Conversations Valid? | `n8n-nodes-base.if` | Stops invalid conversation responses before message retrieval. |
| Data collection | List Messages In Window | `n8n-nodes-base.httpRequest` | Pages through messages for the fixed UTC window. |
| Data collection | Normalize 24h Activity | `n8n-nodes-base.code` | Validates pages and groups safe message projections by conversation. |
| Data collection | Activity Valid? | `n8n-nodes-base.if` | Routes invalid activity data to the failure branch. |
| Data collection | Has Conversations? | `n8n-nodes-base.if` | Selects normal thread work or the empty-run summary path. |
| Thread summaries | Build Thread Prompts | `n8n-nodes-base.code` | Creates one concise Vietnamese prompt/work item per conversation. |
| Thread summaries | Loop Over Threads | `n8n-nodes-base.splitInBatches` | Processes work items sequentially with batch size 1. |
| Thread summaries | Thread Needs Ollama? | `n8n-nodes-base.if` | Bypasses Ollama for zero-message conversations. |
| Thread summaries | Summarize Threads With Ollama | `n8n-nodes-base.httpRequest` | Calls `/api/chat` for one thread summary. |
| Thread summaries | Normalize Thread Response | `n8n-nodes-base.code` | Removes thinking output and returns a safe thread result. |
| Thread summaries | Prepare Zero Message Summary | `n8n-nodes-base.code` | Produces the deterministic empty-thread summary. |
| Thread summaries | Normalize Thread Summaries | `n8n-nodes-base.code` | Collects loop results and preserves safe warnings. |
| Thread summaries | Thread Summaries Valid? | `n8n-nodes-base.if` | Validates the complete thread-summary collection. |
| Thread summaries | No Thread Summaries | `n8n-nodes-base.code` | Creates a valid empty collection when no conversations exist. |
| Overall summary | Prepare Overall Prompt | `n8n-nodes-base.code` | Builds totals and the overall Vietnamese summary prompt. |
| Overall summary | Summarize Overall With Ollama | `n8n-nodes-base.httpRequest` | Calls `/api/chat` once for the overall 24-hour summary. |
| Overall summary | Finalize Report | `n8n-nodes-base.code` | Normalizes the overall response and renders escaped HTML content. |
| Overall summary | Overall Summary Valid? | `n8n-nodes-base.if` | Prevents invalid overall output from reaching success outputs. |
| Outputs | Has Thread Rows? | `n8n-nodes-base.if` | Skips the per-thread append loop when no rows exist. |
| Outputs | Split Thread Rows | `n8n-nodes-base.code` | Emits one item per `ThreadSummaries` row. |
| Outputs | Append ThreadSummaries | `n8n-nodes-base.googleSheets` | Appends the per-conversation output schema. |
| Outputs | Prepare Daily Row | `n8n-nodes-base.code` | Projects totals and report URL for `DailySummary`. |
| Outputs | Append DailySummary | `n8n-nodes-base.googleSheets` | Appends one daily aggregate row. |
| Outputs | Prepare Report File | `n8n-nodes-base.code` | Converts the escaped HTML into the file payload. |
| Outputs | Write HTML Report | `n8n-nodes-base.readWriteFile` | Writes `/reports/index.html` for nginx. |
| Outputs | Prepare Completed Run | `n8n-nodes-base.code` | Builds the successful `WorkflowRuns` audit row. |
| Failure handling | Prepare Failed Run | `n8n-nodes-base.code` | Sanitizes a terminal error and builds the failed audit row. |
| Outputs/failure | Append WorkflowRuns | `n8n-nodes-base.googleSheets` | Appends the single terminal success/failure row. |

Sticky Notes in the canvas: **Workflow Overview**, **Ollama Processing**, **Outputs and Safety**, **Import and Validation**, and **Google Sheets Output**.

</details>

## How the workflow executes

1. **Triggers:** **Manual Trigger** and **Daily 08:00 Schedule** both enter **Initialize Window**; the schedule uses `Asia/Ho_Chi_Minh`.
2. **Fixed UTC window:** **Initialize Window** captures one `windowStart`/`windowEnd` pair exactly 24 hours apart and reuses it throughout the run.
3. **Conversation pagination:** **List All Conversations** follows opaque cursors; **Normalize Conversations** aggregates pages before **Conversations Valid?** permits the next stage.
4. **Message pagination and filtering:** **List Messages In Window** sends the fixed window and follows message cursors. **Normalize 24h Activity** validates the response and retains only safe in-window projections.
5. **Grouping:** **Normalize 24h Activity** joins message activity to conversations, producing one canonical work record per conversation.
6. **Zero-message conversations:** **Thread Needs Ollama?** routes empty threads to **Prepare Zero Message Summary**; an entirely empty conversation list uses **No Thread Summaries**.
7. **Sequential Ollama processing:** **Loop Over Threads** has batch size 1. Active threads pass through **Summarize Threads With Ollama** and **Normalize Thread Response** before returning to the loop.
8. **Collection:** the loop's done output enters **Normalize Thread Summaries** and **Thread Summaries Valid?**.
9. **Overall summary:** **Prepare Overall Prompt**, **Summarize Overall With Ollama**, and **Finalize Report** calculate totals, normalize the model response, and prepare escaped HTML.
10. **Google Sheets:** **Append ThreadSummaries**, **Append DailySummary**, and **Append WorkflowRuns** write their explicit portable schemas.
11. **HTML report:** **Prepare Report File** and **Write HTML Report** publish `/reports/index.html` to the shared report volume.
12. **Sanitized failure logging:** configuration, Integration API, thread-collection, or overall validation failures converge on **Prepare Failed Run**, then append one safe terminal row through **Append WorkflowRuns**.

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

## Canvas evidence

<details>
<summary><strong>View the n8n workflow canvas</strong></summary>
<br/>
<img
  src="../Images/n8n%20workflow/n8n_Workflow1.png"
  alt="Realtime Chat daily summary workflow in the n8n editor"
  width="100%"
/>
<br/>
<sub>The editor canvas shows the manual/scheduled flow, Integration API collection, sequential Ollama processing, outputs, and failure path.</sub>
</details>

<details>
<summary><strong>View successful execution evidence</strong></summary>
<br/>
<img
  src="../Images/n8n%20workflow/n8n_Workflow2.png"
  alt="n8n execution history showing a successful Realtime Chat daily summary run"
  width="100%"
/>
<br/>
<sub>The execution history visibly records a completed successful local run.</sub>
</details>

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

## Source-control approach

The validated n8n 2.30.5 instance does not expose an Environments/Source Control capability through its public settings. No license, repository integration, deploy key, PAT, or instance setting was changed. This project therefore uses a portable Community-compatible workflow:

```text
n8n saved workflow
  -> official CLI export to an ignored backup
  -> remove runtime metadata and credential IDs
  -> compare portable nodes/settings/connections
  -> standard Git branch and Pull Request
```

The latest runtime export and repository JSON have equivalent portable `name`, `nodes`, `connections`, and `settings`. The repository artifact already omits credential IDs and runtime version/project metadata, so it remains the current source-controlled artifact without a formatting-only rewrite.

## Safe validation commands

```powershell
docker compose --project-directory infra/n8n -f infra/n8n/compose.yml config --quiet
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\scripts\test-n8n-chat-summary-prerequisites.ps1"
```

The optional `-TestIntegrationApi` switch makes one authenticated `limit=1` request using environment variables from the current PowerShell process. It never prints the key or response content.

Reviewer navigation: [Setup and run](setup-and-run.md) · [Testing](testing.md) · [Automation screenshots](screenshots.md#n8n-workflow-automation) · [Assignment traceability](assignment-traceability.md)
