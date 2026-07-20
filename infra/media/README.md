# Local private MinIO

MinIO stores normalized image bytes in a private bucket. PostgreSQL stores only media metadata. The API proxies authorized downloads; clients never receive MinIO credentials, object keys, or direct storage URLs.

## Setup

1. Copy `.env.example` to `.env` and choose local-only credentials.
2. Start MinIO: `docker compose up -d`.
3. The `minio-init` service creates `${MINIO_BUCKET}` and explicitly disables anonymous access.
4. Store the corresponding API configuration in .NET User Secrets using the keys documented in `docs/backend-media.md`.
5. Apply `AddMediaAssetsAndImageMessages` manually.
6. Start the API and run the media smoke tool.

Console: `http://localhost:9001`. S3 endpoint: `http://localhost:9000`.

Useful commands:

```powershell
docker compose ps
docker compose logs minio
docker compose stop
docker compose start
docker compose down
```

Do not use `docker compose down -v` unless the local media objects should be permanently deleted. This repository does not contain `infra/media/.env`.

For the full startup order and validation baseline, see [Setup and run](../../docs/setup-and-run.md) and [Testing](../../docs/testing.md).
