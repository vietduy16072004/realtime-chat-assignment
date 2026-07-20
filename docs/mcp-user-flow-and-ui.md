# MCP end-user flow and AI Assistant UI

## Overview

Realtime Chat exposes an authenticated MCP Server so an authorized ChatGPT or MCP client can interact with the realtime chat system. The final user experience is a natural-language conversation in that client, for example:

- Show all chat conversations.
- Summarize the conversation named Hey all.
- Join the group named Hey all.

The authorized client discovers the relevant tool, invokes it, and presents the result. Local PowerShell scripts support development and smoke testing; they are not the final user experience.

## Assignment requirement mapping

| Assignment requirement | Implementation |
| --- | --- |
| Provide an MCP server address | Streamable HTTP MCP endpoint at `/mcp` |
| Display all conversations | `list_chat_conversations` |
| Summarize a selected thread | `get_chat_thread` provides the canonical thread; the authorized AI client summarizes it |
| Join a group chat | `join_group_chat` |
| Reflect the result in chat clients | REST source of truth plus SignalR notifications |
| PC, iOS and Android visibility | Angular Web and Flutter Mobile AI Assistant presentation |

## End-user flow

```mermaid
sequenceDiagram
    actor User
    participant Client as ChatGPT or MCP Client
    participant MCP as RealtimeChat MCP Server
    participant API as Backend Integration API
    participant DB as PostgreSQL
    participant Hub as SignalR
    participant Web as Angular Web
    participant Mobile as Flutter Mobile
    User->>Client: Send a natural-language request
    Client->>MCP: Discover and call an MCP tool
    MCP->>MCP: Validate Bearer authentication
    MCP->>API: Call secured Integration API
    API->>DB: Read or update canonical state
    DB-->>API: Return committed state
    API-->>MCP: Return safe tool data
    MCP-->>Client: Return MCP result
    Client-->>User: Present or summarize result
    opt State changed by group join
        API->>Hub: Emit realtime notifications
        Hub-->>Web: conversation.updated / message.created
        Hub-->>Mobile: conversation.updated / message.created
        Web->>API: Refresh canonical state through public REST
        Mobile->>API: Refresh canonical state through public REST
        API-->>Web: Membership and persisted system message
        API-->>Mobile: Membership and persisted system message
    end
```

## Tool descriptions

### `list_chat_conversations`

- Supports cursor-based pagination and `Direct` or `Group` filtering.
- Returns safe conversation previews.
- Does not expose raw private-media URLs.

### `get_chat_thread`

- Returns canonical conversation metadata and messages.
- Orders messages from oldest to newest.
- Keeps deleted content hidden.
- Does not expose internal MinIO URLs in image data.
- Provides the data that an authorized AI client can summarize; the MCP Server itself does not perform the natural-language summary.

### `join_group_chat`

- Supports group conversations only and joins the configured assistant account.
- Is idempotent; repeated calls return `alreadyMember`.
- Creates one persisted system message on the first successful join.
- Emits `conversation.updated` and `message.created` notifications.
- Does not duplicate members or messages.

## Web and Mobile presentation

Angular Web and Flutter Mobile show a robot indicator in group rows, an **AI Assistant active** chip, an informational dialog, a robot avatar and **AI Assistant** member badge, a marker beside assistant messages, and a distinct presentation for the persisted assistant-join system message. SignalR updates the UI without a page refresh, while duplicate events are coalesced and canonical state is refreshed through REST.

These controls are informational. Web and Mobile do not invoke MCP tools.

## Security boundary

| Component | Allowed |
| --- | --- |
| ChatGPT or authorized MCP client | Calls `/mcp` with MCP Bearer token |
| MCP Server | Holds Integration Key and configured bot identity |
| Backend | Validates Integration Key, applies domain rules, persists data |
| Angular Web | Uses public REST and SignalR only |
| Flutter Mobile | Uses public REST and SignalR only |

- The MCP Access Token is never sent to Web or Mobile.
- The Integration Key is never sent to Web or Mobile.
- Browser and mobile clients never send `X-Integration-Key`.
- Browser and mobile clients never call the Integration API.
- Local secrets are stored only in Git-ignored `.local` files.
- No secret values are committed to Git.

## Developer testing versus end-user use

Developer and local verification use:

- `scripts/run-mcp-local.ps1`
- `scripts/test-mcp-local.ps1`
- `scripts/stop-mcp-local.ps1`

These scripts are smoke-test and local-development utilities only. In the final end-user flow, the user writes a natural-language request in ChatGPT or another authorized MCP client, the client invokes the MCP tools automatically, and the user does not run PowerShell commands.

## Current deployment status

The MCP implementation is fully validated locally at `http://127.0.0.1:5183/mcp`. This loopback address is not accessible from an external ChatGPT client. Final submission requires an HTTPS-accessible deployed MCP endpoint, and its public URL must be inserted into the README after deployment. No public MCP deployment is claimed at this time.

## Validation evidence

- Backend: 189/189 tests passed.
- Angular: 521/521 tests passed; production build passed with two non-blocking component-style budget warnings.
- Flutter: 75/75 tests passed; analyze passed; Android debug build passed.
- Runtime: all three MCP tools passed.
- Idempotency: repeated join returned `alreadyMember` without duplicates.

## Reviewer walkthrough

1. Start the required infrastructure.
2. Start Backend and MCP using the local launcher.
3. Start Angular and Flutter.
4. Use the MCP smoke-test script locally, or connect an authorized MCP client.
5. Request the conversation listing.
6. Request a thread and ask the authorized client to summarize it.
7. Join a group.
8. Observe the AI Assistant membership and persisted system message on Web and Mobile.

Implementation configuration and protocol details are documented in the [MCP integration guide](mcp-chatgpt-integration.md).
Repository-wide startup and validation are documented in [Setup and run](setup-and-run.md) and [Testing](testing.md).
