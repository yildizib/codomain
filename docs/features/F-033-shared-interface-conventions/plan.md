# F-033 · T03.06 — Shared interface conventions

[Task register](../../tasks.md#phase-03--project-foundation) · [Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #104](https://github.com/yildizib/codomain/issues/104) · `codomain-n15`

1. Establish the versioned REST baseline from the [public interface requirements](../../architecture.md#public-contracts). Keep validated public schemas, OpenAPI and generated web client types in `contracts/`. Publish the OpenAPI document through the API and use a minimal process status route to prove the browser-facing client over real HTTP. Check generated outputs before the application build.
2. Establish request correlation and localized, stable error responses. Prove session-scoped SSE reconnection, revocation and redaction without introducing a production authentication bypass. T04.01 owns the concrete panel identity implementation.

Do not introduce product data or expand the user-visible dashboard in this foundation task.
