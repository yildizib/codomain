# ADR 0001: Application runtime and PostgreSQL

**Status:** Accepted

## Context

The first release runs on one VPS. Dashboard operations, MCP requests and asynchronous file processing have different entry points and failure modes. State changes and transition history must commit together.

## Options considered

- Run one process for all responsibilities or run Web, MCP and Worker separately from the same application image.
- Store jobs in PostgreSQL or introduce a separate queue service.

## Decision

Build one versioned image with separate NestJS entry points for Web, MCP and Worker. Use TypeORM with a shared PostgreSQL schema. PostgreSQL owns durable jobs, business state and history. Use globally unique positive `BIGINT` identifiers internally and decimal strings at JSON boundaries. Store product settings in PostgreSQL. Interested instances load settings at startup, refresh after a committed notification and reload after reconnecting. Enforce hostname allocation and account quota transactionally.

## Consequences

Processes can restart independently and share the same domain rules. Schema changes follow one gated migration path. PostgreSQL job claims and ownership checks are part of the application contract. The settings cache does not remove the transactional allocation requirement.

[ADR 0016](0016-durable-domain-purchase-and-reconciliation.md) applies PostgreSQL durability to a separate domain purchase workflow, with external reconciliation distinct from retries.
