# ADR 0001: Modular Monolith with Clean Architecture

## Context

Realtime Chat spans web, mobile, realtime delivery, media, AI integrations, MCP, and automation. Phase 1 needs explicit boundaries while the product model and operational requirements are still evolving.

## Decision

Use a modular monolith for the ASP.NET Core backend. Organize code with Clean Architecture dependencies and feature-first Vertical Slices in Application. Deploy the core API as one unit while keeping Domain, Application, Contracts, Infrastructure, API, and MCP responsibilities explicit.

## Alternatives considered

### Single ASP.NET project with Controllers/Repositories/Services

This is initially smaller but encourages business logic to leak into controllers and infrastructure concerns, and makes feature ownership and dependency rules harder to enforce.

### Microservices

Microservices offer independent deployment but introduce distributed transactions, messaging, observability, deployment, and data-ownership costs before the domain and scaling needs justify them.

## Consequences

- One deployment and one source-of-truth database keep development and transactions straightforward.
- Project references make architectural boundaries visible and testable.
- Features can later be extracted if proven operational needs emerge.
- The team must actively preserve module boundaries inside the shared process and database.

## Rationale for the assignment

A modular monolith provides enough structure for multiple clients and integrations while keeping Phase 1 focused on a reliable foundation rather than distributed-systems overhead.
