# n8n local environment

> **Repository layout:** `infra/n8n` contains Docker runtime infrastructure. The [importable workflow source](../../automation/n8n/realtime-chat-daily-summary.json) lives in `automation/n8n`, while the [complete workflow guide](../../docs/n8n-chat-summary-workflow.md) documents import, nodes, validation, and operation.

This Compose project runs three isolated services:

- `n8n-db`: a private PostgreSQL database used only by n8n.
- `n8n`: workflow automation at <http://localhost:5678> by default.
- `report-server`: a lightweight nginx server for the generated HTML report at <http://localhost:8088> by default.

The named `n8n_db_data` and `n8n_data` volumes preserve workflows, credentials, execution metadata, and n8n database state. They are independent from the Realtime Chat PostgreSQL database.

## Configuration

Keep real values only in the Git-ignored `infra/n8n/.env` file. If that file already exists, add the new variables from `.env.example` without replacing the existing n8n database password or encryption key.

The daily summary workflow requires:

- `CHAT_INTEGRATION_BASE_URL`
- `CHAT_INTEGRATION_KEY`
- `OLLAMA_BASE_URL`
- `OLLAMA_MODEL`
- `GOOGLE_SHEETS_SPREADSHEET_ID`
- `REPORT_PUBLIC_URL`

`CHAT_INTEGRATION_BASE_URL` is resolved inside the n8n container. A Backend running on the Windows host normally uses `http://host.docker.internal:5157`; ensure the Backend listener is reachable from Docker rather than bound exclusively to a loopback interface.

## Start or update

From the repository root:

```powershell
docker compose --project-directory infra/n8n -f infra/n8n/compose.yml config --quiet
docker compose --project-directory infra/n8n -f infra/n8n/compose.yml up -d
docker compose --project-directory infra/n8n -f infra/n8n/compose.yml ps
```

Running `up -d` applies the new environment and report-server configuration while retaining the named volumes. Do not use `docker compose down -v`; it deletes n8n workflows, credentials, and database data.

The n8n container writes only `/reports/index.html`. The same host directory is mounted read-only into nginx. Generated HTML is ignored by Git; only the empty directory marker is tracked.

## Operations

```powershell
docker compose --project-directory infra/n8n -f infra/n8n/compose.yml logs -f n8n
docker compose --project-directory infra/n8n -f infra/n8n/compose.yml logs -f report-server
docker compose --project-directory infra/n8n -f infra/n8n/compose.yml stop
docker compose --project-directory infra/n8n -f infra/n8n/compose.yml start
```

See [the Phase 5.3 workflow guide](../../docs/n8n-chat-summary-workflow.md) before importing or activating the workflow.
For the full startup order and validation baseline, see [Setup and run](../../docs/setup-and-run.md) and [Testing](../../docs/testing.md).
