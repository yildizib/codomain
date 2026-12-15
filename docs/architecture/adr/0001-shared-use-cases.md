# ADR-0001 — Modular monolith with shared use cases

**Status:** Accepted (2026-12-15)

**Context.** Browser, assistant and background work must apply the same publishing and authorization rules.

**Decision.** Web, API, MCP and Worker are built and deployed separately. API, MCP and Worker run the same domain and application code and coordinate through committed state and jobs.

**Not chosen.** MCP calling the public REST API; splitting one business operation into network calls.

**Consequences.** One authorization and transaction boundary; one schema and migration chain; releases stay compatible across processes; static checks must guard the boundaries. Revisit if a capability needs its own host or scaling.

See [code boundaries](../../architecture.md#2-code-boundaries).
