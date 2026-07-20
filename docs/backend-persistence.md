# Backend persistence

`RealtimeChat.Infrastructure` owns the EF Core `RealtimeChatDbContext`, PostgreSQL provider configuration, entity mappings, and migrations. Domain and Application remain independent of EF Core.

## Connection string

The API requires `ConnectionStrings:RealtimeChat` at startup. Keep its value outside committed configuration through .NET User Secrets or the `ConnectionStrings__RealtimeChat` environment variable. Never store database credentials in `appsettings.json` or source control.

## Current migrations

The tracked migration sequence is:

1. `20260716082837_InitialChatSchema`
2. `20260716111317_AddConversationDirectKey`
3. `20260716130658_AddMediaAssetsAndImageMessages`
4. `20260719195349_AddAiGeneratedMediaMetadata`

The model snapshot is tracked beside these migrations. Review the target connection and migration SQL before applying any update.

```powershell
dotnet ef migrations list `
  --project apps/backend/src/RealtimeChat.Infrastructure/RealtimeChat.Infrastructure.csproj `
  --startup-project apps/backend/src/RealtimeChat.Api/RealtimeChat.Api.csproj `
  --context RealtimeChatDbContext

dotnet ef database update `
  --project apps/backend/src/RealtimeChat.Infrastructure/RealtimeChat.Infrastructure.csproj `
  --startup-project apps/backend/src/RealtimeChat.Api/RealtimeChat.Api.csproj `
  --context RealtimeChatDbContext
```

Migration execution is an explicit operator action. Angular, Flutter, MCP, and n8n never apply migrations or connect to PostgreSQL directly.
