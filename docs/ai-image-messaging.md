# AI-assisted image messaging

Phase 5.1 keeps provider access behind the authenticated normal-user API. Web and Mobile call
`POST /api/ai-images/generations`; the Application use case calls `IAiImageGenerator`; the
Infrastructure OpenAI provider decodes one PNG and stores it as an unattached, user-owned private
`MediaAsset` in MinIO. Preview uses the authenticated media-content endpoint. Sending uses the
existing image-message endpoint, PostgreSQL transaction, and `message.created` SignalR event.

Web and Mobile never receive the OpenAI key, never call OpenAI or MinIO directly, and never use
`/api/integration/**` or `X-Integration-Key`. SignalR remains notification-only; REST is the source
of truth.

Authenticated clients call `GET /api/ai-images/status` when the generation UI opens and only again
after an explicit **Retry connection** action. This diagnostic may verify provider connectivity and
configured-model visibility, but it never calls the image-generation endpoint and is therefore not
a billable generation probe. A successful connection/model lookup is deliberately reported as
`generationStatus: notVerified`; actual quota and image-generation authorization are known only
after the user explicitly chooses **Generate**.

## Server configuration

AI generation is disabled by default and the API still starts without a provider key. Configure
production secrets outside source control with .NET hierarchical environment variables:

```text
AiImage__Enabled=true
AiImage__Provider=OpenAI
AiImage__OpenAI__ApiKey=<provider-secret>
AiImage__OpenAI__BaseUrl=https://api.openai.com/v1
AiImage__OpenAI__Model=gpt-image-2
AiImage__OpenAI__Size=1024x1024
AiImage__OpenAI__Quality=low
AiImage__OpenAI__OutputFormat=png
AiImage__OpenAI__TimeoutSeconds=180
```

Set `AiImage__Enabled=false` to disable the endpoint. Supported Phase 5.1 output is exactly one
`1024x1024` PNG per request; quality may be `low`, `medium`, or `high`. PostgreSQL and private MinIO
must be available. Never place a real key in `appsettings.json`, `.env`, client configuration, logs,
test fixtures, CI output, Git history, Web/Mobile code, or screenshots. Local development must use a
placeholder in documentation and inject the real value only through an environment variable or
.NET user secrets.

Safe client errors cover disabled/unconfigured generation, provider authentication/authorization,
rate limiting, timeout, invalid/empty responses, and provider unavailability. Raw provider bodies,
Authorization headers, and base64 image payloads are not returned or logged. Generation is never
automatically retried because every explicit **Generate** or **Regenerate** action can create a
billable provider request.

The status response exposes only safe fields: enabled/configured flags, provider name, configured
model, connection/model/generation statuses, and server-owned explanatory text. Generation failures
use stable ProblemDetails codes such as `ai_image_invalid_credential`,
`ai_image_verification_required`, `ai_image_model_unavailable`, `ai_image_quota_unavailable`,
`ai_image_rate_limited`, and `ai_image_provider_unavailable`. Provider response bodies and secrets
must never be copied into these messages.

## Expected no-billing result

Without billing or prepaid credits, OpenAI authentication may still succeed and the configured model
may still be visible. The status endpoint truthfully leaves generation as `notVerified`. If the user
then explicitly chooses **Generate**, OpenAI may return insufficient quota; the client reports this
as `quotaUnavailable` rather than incorrectly treating it as an authentication or connection
failure. No diagnostic check is used to infer billing state.

## Media lifecycle

- Generate creates an unattached `AiGenerated` asset owned by the signed-in user.
- Preview downloads through `/api/media/images/{id}/content` with normal authorization.
- Regenerate keeps the old preview if generation fails and cleans it only after replacement exists.
- Cancel performs best-effort authorized cleanup; the normal orphan cleanup policy is the fallback.
- Send attaches the asset through the existing image-message transaction.
- A send failure preserves the preview for a retry without another billable generation.
- REST history and the existing SignalR message payload expose `mediaOrigin` and `isAiGenerated`.
  Existing rows default to `UserUpload` and normal uploads remain unlabeled.

## Manual runtime verification

1. Apply the generated EF migration in a disposable/local environment and start PostgreSQL, MinIO,
   and the Backend with placeholder configuration replaced by a secret supplied outside the repo.
2. Sign in with two normal accounts in separate Web/Mobile clients and open the same conversation.
3. Generate, preview, send, cancel, and explicitly regenerate; verify cancel removes unattached media
   and a failed send keeps its preview.
4. Verify both clients render the `AI-generated` label from REST history and realtime delivery while
   ordinary uploaded images remain unchanged.
5. Exercise reply, delete, reconnect, logout, authorization loss, and navigation cleanup.
6. Disable AI or remove the key and confirm the diagnostics UI reports the safe unavailable state
   while normal chat continues. Also exercise invalid credentials, unavailable model, rate limiting,
   quota exhaustion, and project-verification restrictions without exposing provider response text.

Automated tests use fakes and local HTTP handlers only. They must never make a live OpenAI request.
