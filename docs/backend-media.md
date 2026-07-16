# Backend media and image messages

## Architecture

PostgreSQL stores `MediaAsset` metadata and message relationships only. Normalized image bytes are stored under a server-generated key in a private MinIO bucket. `IMediaObjectStorage` and `IImageProcessor` keep Application independent of MinIO and ImageSharp.

Flow: authenticated upload → decode/normalize → private object upload → metadata persistence → image-message REST command → database commit → `message.created` SignalR event. Upload alone does not broadcast.

## Formats and limits

- JPEG and PNG only; SVG, GIF, animated images, video and audio are rejected.
- Maximum request image size: 10 MiB.
- Maximum dimensions: 8192 × 8192.
- Images are decoded, auto-oriented, stripped of EXIF/XMP/ICC/IPTC metadata and re-encoded. JPEG quality is 90; PNG remains lossless.
- SHA-256 is calculated over the normalized stored bytes.

## API

- `POST /api/media/images` — multipart field `file`, creates an unattached asset.
- `POST /api/conversations/{conversationId}/messages/image` — atomically attaches the caller-owned asset and creates an image message.
- `GET /api/media/images/{mediaAssetId}/content` — authenticated API-proxied content.
- `DELETE /api/media/images/{mediaAssetId}` — owner-only, unattached assets only.

Unattached assets are visible only to their owner. Attached assets are visible only to active members of the containing conversation. Deleted assets/messages return not found. No object key, bucket, endpoint, credential, public URL, or presigned URL is exposed.

Image send uses `(senderId, clientMessageId)` idempotency. Equivalent retries return the existing message without a second SignalR event. A media asset can belong to at most one message.

Message and asset soft deletion commit before best-effort object deletion. Failed storage cleanup does not roll back database state and requires a future retry/cleanup worker. Realtime delivery remains best-effort; reconnecting clients resync through REST.

## Local MinIO

```powershell
cd D:\MyP\RealtimeChat\infra\media
Copy-Item .env.example .env
# Replace placeholders locally, then:
docker compose up -d
```

Configure these key names with API User Secrets; do not put real values in appsettings or Git:

```text
MediaStorage:Endpoint
MediaStorage:AccessKey
MediaStorage:SecretKey
MediaStorage:BucketName
MediaStorage:UseSsl
```

Apply the generated migration manually when ready:

```powershell
dotnet ef database update --project apps/backend/src/RealtimeChat.Infrastructure/RealtimeChat.Infrastructure.csproj --startup-project apps/backend/src/RealtimeChat.Api/RealtimeChat.Api.csproj --context RealtimeChatDbContext
```

Then run:

```powershell
dotnet run --project apps/backend/tools/RealtimeChat.MediaSmoke/RealtimeChat.MediaSmoke.csproj -- --base-url http://localhost:5160
```

The smoke test requires MinIO, storage configuration, and the migration to already be available. Phase 2.6 does not include frontend work or AI image generation.
