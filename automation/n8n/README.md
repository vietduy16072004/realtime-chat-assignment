# n8n workflow source

## Quick navigation

- [Importable workflow JSON](realtime-chat-daily-summary.json)
- [Root project README](../../README.md#n8n-automation-workflow)
- [Complete setup and runtime guide](../../docs/n8n-chat-summary-workflow.md)
- [Workflow screenshots](../../docs/screenshots.md#n8n-workflow-automation)
- [Public Google Sheets evidence](https://docs.google.com/spreadsheets/d/1cDGyZVVe_jo4JZi6PDkPe3ksoMnDZ1O3TjqEvgEbgSg/edit?usp=sharing)

`realtime-chat-daily-summary.json` is the portable, importable source for **Realtime Chat - Daily 24h Summary**. It contains nodes, positions, Sticky Notes, parameters, explicit Sheets schemas, connections, and workflow settings. It contains no credential ID or credential value; runtime endpoints and identifiers are environment expressions.

GitHub displays the artifact as JSON. Import it into n8n to inspect and run the interactive canvas.

## Import in n8n

1. Open n8n and create or open a blank workflow.
2. Choose **Import from File**.
3. Select `automation/n8n/realtime-chat-daily-summary.json`.
4. Re-select the Google Service Account credential on the three Google Sheets nodes.
5. Confirm the required environment variables are available to n8n.
6. Save the workflow and run **Manual Trigger**.
7. Activate the daily schedule only after the manual run succeeds.

The workflow retrieves all conversations and 24-hour messages, summarizes each thread and the overall window with Ollama, writes `ThreadSummaries`, `DailySummary`, and `WorkflowRuns`, and publishes an escaped HTML report. Complete configuration, schemas, failure behavior, and validation are deliberately kept in the [n8n workflow guide](../../docs/n8n-chat-summary-workflow.md).

## Source-control process

The current n8n instance uses official CLI export followed by portable sanitization/comparison and a normal Git Pull Request. Ignored runtime backups, runtime workflow/version metadata, credential IDs, executions, and pinned data are not committed.
