# Backend authentication

The Chat API supports registration, login, JWT access tokens, refresh-token rotation, logout, and the authenticated current-user endpoint. Passwords are handled by ASP.NET Core's `PasswordHasher<User>`; raw refresh tokens are returned once and only their SHA-256 hashes are persisted.

## Local secret configuration

Do not store JWT signing keys or database credentials in source control. Configure these values with .NET User Secrets for the API project:

```powershell
dotnet user-secrets set "Jwt:Issuer" "<local-issuer>" --project apps/backend/src/RealtimeChat.Api
dotnet user-secrets set "Jwt:Audience" "<local-audience>" --project apps/backend/src/RealtimeChat.Api
dotnet user-secrets set "Jwt:SigningKey" "<generate-a-random-secret-at-least-32-bytes>" --project apps/backend/src/RealtimeChat.Api
dotnet user-secrets set "Jwt:AccessTokenMinutes" "<positive-number-of-minutes>" --project apps/backend/src/RealtimeChat.Api
dotnet user-secrets set "Jwt:RefreshTokenDays" "<days-longer-than-access-token-duration>" --project apps/backend/src/RealtimeChat.Api
```

Equivalent deployment configuration may use environment variables:

- `Jwt__Issuer`
- `Jwt__Audience`
- `Jwt__SigningKey`
- `Jwt__AccessTokenMinutes`
- `Jwt__RefreshTokenDays`

The signing key must contain at least 32 UTF-8 bytes. Never run commands that print User Secrets in shared logs.

## Endpoints

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/refresh`
- `POST /api/auth/logout`
- `GET /api/auth/me`

See `apps/backend/http/auth.http` for placeholder-only request samples.

## Automated local smoke test

The API and PostgreSQL must already be running, and the API User Secrets must be configured. The script creates a new test user in the local database and exercises registration, current-user lookup, login, refresh-token rotation, logout, and expected failure responses.

```powershell
powershell -ExecutionPolicy Bypass -File scripts/test-auth-smoke.ps1 -BaseUrl "http://localhost:5157"
```

The script never displays access tokens, refresh tokens, Authorization headers, or the runtime-only test password.
