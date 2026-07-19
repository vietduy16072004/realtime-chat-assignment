# RealtimeChat.Mcp

Remote, stateless Streamable HTTP MCP server at `/mcp`. It exposes exactly
`list_chat_conversations`, `get_chat_thread`, and `join_group_chat`, and calls only the authenticated
Backend Integration API through a typed `HttpClient`.

Configuration, security, local addresses, Inspector steps, and current ChatGPT limitations are
documented in [`docs/mcp-chatgpt-integration.md`](../../../../docs/mcp-chatgpt-integration.md).

```powershell
dotnet run --project apps/backend/src/RealtimeChat.Mcp/RealtimeChat.Mcp.csproj -- --urls http://localhost:5183
```

- MCP: `http://localhost:5183/mcp`
- Liveness: `http://localhost:5183/health/live`
- Readiness: `http://localhost:5183/health/ready`

Never put the MCP bearer token or Backend Integration Key in source, URLs, tool arguments, or logs.
