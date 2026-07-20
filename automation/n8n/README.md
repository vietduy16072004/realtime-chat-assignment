# n8n workflow exports

This directory contains importable n8n workflow JSON. Credentials, tokens, and other secrets must never be stored here.

`realtime-chat-daily-summary.json` implements the Phase 5.3 daily chat-summary workflow. It:

1. Retrieve all chat threads.
2. Summarize each thread.
3. Generate an overall summary for the last 24 hours.
4. Publish the summary to a web page.
5. Update Google Sheets.

The workflow references the Google Service Account credential named **Realtime Chat Google Sheets** but contains no credential data. Runtime endpoints, model selection, spreadsheet ID, report URL, and Integration Key come from environment variables documented in `infra/n8n/.env.example`.

See [the workflow guide](../../docs/n8n-chat-summary-workflow.md) for import, configuration, testing, and troubleshooting instructions.
Repository-wide startup and evidence are in [Setup and run](../../docs/setup-and-run.md), [Testing](../../docs/testing.md), and [Screenshots](../../docs/screenshots.md).
