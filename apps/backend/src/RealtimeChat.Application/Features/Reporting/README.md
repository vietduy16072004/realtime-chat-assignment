# Reporting feature boundary

The current daily report is orchestrated by n8n through the privileged Integration API. No reporting workflow connects to PostgreSQL directly; future in-process reporting slices belong here only when they represent backend use cases.
