# ADR-0002 — PostgreSQL authority and disposable execution state

**Status:** Accepted (2026-12-15)

**Context.** Accepted work must survive a crash or loss of Redis.

**Decision.** PostgreSQL holds business state and critical intent. A change commits its operation and dispatch record together, then submits to BullMQ; a reconciler resubmits. Redis is never backed up.

**Not chosen.** PostgreSQL as a second work queue; restoring Redis.

**Consequences.** Processors are idempotent and recheck authority; uncertain external effects are not repeated; full recovery requires fresh sign-in.

See [background work](../../architecture.md#8-background-work-and-events).
