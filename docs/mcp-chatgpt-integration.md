# ChatGPT MCP integration

Phase 5.2 exposes authoritative Realtime Chat data through a remote Model Context Protocol server.
For the reviewer-oriented natural-language workflow, UI presentation, security boundary, and
deployment status, see [MCP end-user flow and AI Assistant UI](mcp-user-flow-and-ui.md).
The MCP process never accesses PostgreSQL or MinIO and does not call OpenAI. Its only data path is:

```text
MCP client / ChatGPT
  -> HTTPS Streamable HTTP /mcp
  -> RealtimeChat.Mcp typed HttpClient
  -> X-Integration-Key Backend Integration API
  -> Application/domain rules, PostgreSQL transaction, existing SignalR events
```

The implementation uses the stable official `ModelContextProtocol.AspNetCore` 1.4.1 package,
stateless Streamable HTTP, and no legacy SSE endpoint. Server identity is `realtime-chat-mcp`; its
version comes from the MCP assembly.

## Tools

- `list_chat_conversations` is read-only and returns newest-active-first conversation pages. It
  supports an opaque cursor, a 1-100 limit (default 50), and an optional `Direct`/`Group` filter.
  Continue pagination when `hasMore` is true and the user asks for every conversation.
- `get_chat_thread` is read-only and returns conversation metadata plus authoritative message pages
  in oldest-to-newest order. Deleted contents and raw media URLs are omitted. Continue pagination
  for a complete summary. ChatGPT or the MCP client performs the natural-language summary; this
  server does not run a summarization model.
- `join_group_chat` is an additive, idempotent write. It adds only the configured ChatGPT Assistant
  account as a normal member. It rejects direct conversations, creates one normal system message,
  and publishes the existing `conversation.updated` and `message.created` notifications after the
  transaction commits. Clients that support write-action confirmation should ask the user first.

All tools set `destructiveHint: false`, `idempotentHint: true`, and `openWorldHint: false`. The two
read tools set `readOnlyHint: true`; the join tool sets it to `false`.

## Local configuration

Use environment variables or .NET user secrets. Values below are placeholders only:

```text
Mcp__BackendBaseUrl=http://localhost:5157
Mcp__IntegrationKey=<same-server-side-integration-key-as-backend>
Mcp__ChatGptBotUserId=<dedicated-user-uuid>
Mcp__Authentication__Enabled=true
Mcp__Authentication__AccessToken=<long-random-mcp-bearer-token>
```

The Backend separately requires `Integration__ApiKey` with the same Integration API key. The MCP
bearer token and Backend Integration Key are different credentials. Never put either secret in a
URL, source file, client-visible tool input/output, Git history, screenshot, or log.

Register a dedicated normal account such as **ChatGPT Assistant** through the existing registration
flow. Do not create it automatically at startup and do not store its password in this repository.
Sign in as that account once and read its user ID from the normal authenticated `/api/auth/me`
response, then configure only that UUID as `Mcp__ChatGptBotUserId`. Readiness validates that the UUID
and required server configuration are present; the join operation authoritatively verifies that the
active user exists.

The static bearer token is suitable only for controlled local/demo clients. A production HTTPS
deployment should replace this boundary with an appropriate OAuth/JWT provider while keeping tool
code and the separate Backend Integration Key unchanged. Authentication bypass is available only in
the explicit automated `Testing` environment with its dedicated test flag.

## Run locally

Start the already-configured Backend separately, then:

```powershell
dotnet run --project apps/backend/src/RealtimeChat.Api/RealtimeChat.Api.csproj -- --urls http://localhost:5157
dotnet run --project apps/backend/src/RealtimeChat.Mcp/RealtimeChat.Mcp.csproj -- --urls http://localhost:5183
```

Local addresses:

- MCP: `http://localhost:5183/mcp`
- Liveness: `http://localhost:5183/health/live`
- Readiness: `http://localhost:5183/health/ready`

Use HTTPS for every remote deployment. ChatGPT cannot connect directly to a localhost MCP URL.

### Local Development launcher (Windows PowerShell 5.1)

These PowerShell scripts are developer smoke-test and local-development utilities. Final users do
not run them; they interact in natural language through ChatGPT or another authorized MCP client,
which discovers and invokes the tools.

The local launcher starts Backend and MCP together, generates two different cryptographically random
credentials on first run, and stores them with the bot user UUID in the Git-ignored
`.local/mcp-local.json` file. It passes credentials only to the appropriate child processes, writes
service output under `.local/logs`, waits for all four health checks, and runs the non-mutating MCP
smoke test automatically. Use the UUID returned as `user.id` by registration or as `id` by
`GET /api/auth/me` for the dedicated active ChatGPT Assistant account.

First run:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\run-mcp-local.ps1 -BotUserId "<BOT_USER_UUID>"
```

Later runs reuse the local credentials and bot UUID:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\run-mcp-local.ps1
```

Stop only the two processes recorded by the launcher:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\stop-mcp-local.ps1
```

Run the same read-only MCP smoke test without restarting either service:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\test-mcp-local.ps1
```

Supplying `-ConversationId` additionally tests `get_chat_thread`. Supplying both
`-ConversationId` and `-TestJoin` calls `join_group_chat` twice and verifies that the second response
is `alreadyMember`; this option changes database membership and prints a warning before doing so.

## Inspector and client verification

1. Start the local Backend and MCP processes with secrets supplied outside source control.
2. Open an MCP Inspector or another standards-compliant client.
3. Select Streamable HTTP and enter `http://localhost:5183/mcp`.
4. Add `Authorization: Bearer <MCP_ACCESS_TOKEN>` as a header, never as a query parameter.
5. Initialize, inspect the three tool schemas/annotations, exercise pagination, and confirm the join
   write before invoking it.

Example prompts:

- “Show all chat conversations.”
- “Summarize the conversation with ID …”
- “Join the group conversation with ID …”

## AI Assistant presentation in Web and Mobile

MCP operations are invoked only by an authorized external MCP client. When the configured assistant
joins a group or sends a message, the Backend marks its public member and sender DTOs with the
non-sensitive `isAiAssistant` boolean. Angular Web and Flutter Mobile use that marker to display the
assistant badge and robot avatar, group-row robot indicator, active chip and information dialog,
message marker, and distinct persisted join system message. SignalR notifications cause both clients
to refresh canonical REST state without a page refresh, and duplicate events are coalesced.

Web and Mobile contain no MCP bearer token, Integration Key, or direct MCP/Integration API client.
The AI Assistant indicator and its information dialog are presentation-only and never invoke an MCP
tool. Existing REST responses remain authoritative, while SignalR notifications trigger the normal
deduplicated state reconciliation.

## ChatGPT runtime limitations

Local Inspector/client tests prove MCP protocol behavior but do not prove ChatGPT UI compatibility.
ChatGPT connects to remote MCP servers, so direct localhost testing is not supported; use a supported
secure tunnel or an HTTPS deployment without exposing secrets. As of July 2026, OpenAI documents
full custom-MCP write support as a beta for Business and Enterprise/Edu workspaces, controlled by
workspace admins/developer mode. Pro custom MCP behavior is more limited for read/fetch use, and
agent mode does not use custom apps. Plan availability, UI, permissions, approval behavior, and
accepted authentication methods can change. Verify the current official documentation before a
deployment:

- <https://help.openai.com/en/articles/12584461-developer-mode-and-full-mcp-connectors-in-chatgpt-beta>
- <https://help.openai.com/en/articles/11487775-connectors-in>

No OpenAI API key is required by `RealtimeChat.Mcp`.

Reviewer navigation: [Setup and run](setup-and-run.md) · [Testing](testing.md) · [MCP user flow and UI](mcp-user-flow-and-ui.md) · [Assignment traceability](assignment-traceability.md)
