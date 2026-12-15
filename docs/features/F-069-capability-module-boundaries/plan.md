# F-069 · T03.08 — Capability modules and dependency boundaries

[Task register](../../tasks.md#phase-03--project-foundation) · [Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #99](https://github.com/yildizib/codomain/issues/99) · `codomain-w4e`

Adopt [D26](../../architecture/adr/0005-domain-first-modules.md) on the verified [F-031 baseline](../F-031-verification-harness/delivery-record.md). Move existing reliable-job code to Operations, keep HTTP startup shared by API and MCP, and preserve the single migration chain and independent application builds. Introduce public business and application composition entry points; add future modules and the public contracts workspace only when they have concrete contents.

Check allowed imports and rejected layer, capability, application and cyclic dependencies. Rerun the full PostgreSQL/Redis baseline after the move. This delivery changes code organization and checks; product behavior and deployment approvals are unchanged.
