# F-033 · T03.06 — Delivery

[Plan](plan.md) · [Checklist](tasks.md) · [Issue #104](https://github.com/yildizib/codomain/issues/104)

Base `23dee56cb27438b8fc1e3969e887b7ce00f11290`. Regenerate the committed REST contract and web client types with `pnpm contracts:generate`. `pnpm check:contracts` compares both outputs without rewriting them.

The first validated path is `GET /api/v1/status`. `GET /api/v1/openapi.json` serves the contract generated from the same schema. The API and the web client depend on `@codomain/contracts`; application internals stay local.

## T03.06a local evidence

- The integration test starts the real Nest application on a disposable loopback port, calls it through the generated web client and verifies that the published OpenAPI document matches the committed artifact. An invalid status and undeclared response fields are rejected by the runtime schema.
- `pnpm check:contracts` returned exit `1` when each generated artifact was made stale individually. Regeneration restored passing checks without changing the validated schema.
- Build, format, lint, type checks, import boundaries, documentation links and all 52 tests passed. Changed executable production line coverage was **13/13 (100%)**. Generated type declarations are excluded; the changed-line gate scans both capability modules and public contracts.
- The dependency audit reported zero advisories. The HTTP application started by the test was closed in teardown.

[PR #106](https://github.com/yildizib/codomain/pull/106) merged into `develop` as `0d12e4564e428eac9682e4786f45f592ea92704b`. Reviewed head `203c62af730e30bc86b1fee4494702e12917e4c1` passed all four [CI checks](https://github.com/yildizib/codomain/actions/runs/49533723091). The merge tree matched the candidate, both delivery branches were removed, and `codomain-n15.1` was closed. T03.06b starts from this verified base.

## T03.06b

REST responses carry a server-generated correlation ID. Public errors use the English and Turkish catalogs, and raw exceptions stay out of responses and logs. The subscription route reads the same-origin panel cookie, scopes stream and replay requests to the recipient returned by the session adapter, and closes on revocation. This delivery tests the interface over real HTTP with injected session and event adapters. Without an adapter the public route fails closed; Redis-backed panel identity and product event sources are delivered by their respective tasks.

- Real HTTP tests verified localization and fallback, error and log redaction, foreign-origin and invalid-cursor rejection, scoped reconnection, two-account isolation and stream closure on revocation. A compiled API smoke check returned `200` for status and localized `401` for SSE without a configured adapter.
- All 56 tests passed; changed executable production coverage was **75/77 (97.40%)**. Build, format, lint, types, boundaries, contract drift, documentation links and the dependency audit passed. Started HTTP servers and event streams were closed after testing.

- The local Docker image served localized `401` with matching `X-Request-Id` and body `requestId` using the packaged catalog. Verification run `codomain-check-c07a3192e0cb4249abd0b31b2ceac3d1` exited `0` with verified cleanup.

[PR #107](https://github.com/yildizib/codomain/pull/107) merged into `develop` as `1c81466fb00e9e3fa5e417f9fd677b7a616c82cd`. Reviewed head `46b4982cf5c14a9b17938ceeaae456718d4fcd87` passed all four [CI checks](https://github.com/yildizib/codomain/actions/runs/49535042332). The merge tree matched the candidate and both implementation branches were removed. Production panel sessions and product event sources are separate deliveries.
