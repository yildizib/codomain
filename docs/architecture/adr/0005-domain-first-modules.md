# ADR-0005 — Domain-first module boundaries

**Status:** Accepted by the owner (2026-12-15) · [Issue #97](https://github.com/yildizib/codomain/issues/97)

**Context.** The original target layout grouped shared server code into repository-wide `domain`, `application` and `infrastructure` packages. A capability change could span all three packages, and the layout did not make capability ownership or allowed cross-capability access explicit.

**Decision.** Keep the [modular monolith and shared use cases](0001-shared-use-cases.md). Organize shared server code under `modules/<capability>/` and apply Clean Architecture within each module. The module exposes an explicit entry point; its domain, application and infrastructure code are organized inside it. `apps/` contains Web, API, MCP and Worker and their application-specific code. Root `contracts/` contains public wire schemas, types and the generated REST client. Keep one pnpm workspace and lockfile and the four independent application builds.

**Alternatives.** Repository-wide layer packages group code by technology or role at the expense of capability ownership. Putting all business rules inside API would add an API runtime dependency for MCP or require another copy of the same rules. The chosen layout keeps the shared rules with their business owner and preserves the runtime topology.

**Consequences.** Modules may depend on one another through explicit interfaces without cycles. Each capability owns its rules and persistence; multi-capability operations can still share one transaction. The layout does not create new services, databases or pre-approved module boundaries.

**Adoption.** This decision replaces the documented target layout. Existing package paths, checked-in tooling and prior delivery evidence describe the current implementation. Adopt the new layout with static boundary enforcement before introducing the first business capability under `modules/`. See [code boundaries](../../architecture.md#2-code-boundaries) and the [Phase 03 task register](../../tasks.md#phase-03--project-foundation).
