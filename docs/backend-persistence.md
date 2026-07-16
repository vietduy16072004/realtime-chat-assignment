# Backend persistence foundation

`RealtimeChat.Infrastructure` owns the EF Core `RealtimeChatDbContext`, PostgreSQL provider configuration, entity mappings, and future migrations. Domain and Application remain independent of EF Core.

## Connection string

The API requires `ConnectionStrings:RealtimeChat` at startup. Keep the value outside committed configuration by using .NET User Secrets or the `ConnectionStrings__RealtimeChat` environment variable. Do not store database credentials in `appsettings.json` or source control.

Example User Secrets command (supply the value interactively in your own terminal and do not commit it):

```powershell
dotnet user-secrets set "ConnectionStrings:RealtimeChat" "<local-connection-string>" --project apps/backend/src/RealtimeChat.Api
```

## Manual migration commands

No migration is included or applied by this phase. When the schema is reviewed and a correctly scoped connection string is configured, create the initial migration manually:

```powershell
dotnet ef migrations add InitialChatSchema --project apps/backend/src/RealtimeChat.Infrastructure --startup-project apps/backend/src/RealtimeChat.Api --output-dir Persistence/Migrations
```

Database update is a separate, explicit operation:

```powershell
dotnet ef database update --project apps/backend/src/RealtimeChat.Infrastructure --startup-project apps/backend/src/RealtimeChat.Api
```

The migration assembly is `RealtimeChat.Infrastructure`; the startup project is `RealtimeChat.Api`. Review generated migrations before applying them to any PostgreSQL database.
