# F-033 · T03.06 — Delivery

[Plan](plan.md) · [Checklist](tasks.md) · [Issue #104](https://github.com/yildizib/codomain/issues/104)

Base `23dee56cb27438b8fc1e3969e887b7ce00f11290`. Regenerate the committed REST contract and web client types with `pnpm contracts:generate`. `pnpm check:contracts` compares both outputs without rewriting them.

The first validated path is `GET /api/v1/status`. `GET /api/v1/openapi.json` serves the contract generated from the same schema. The API and the web client depend on `@codomain/contracts`; application internals stay local.

## T03.06a local evidence

- The integration test starts the real Nest application on a disposable loopback port, calls it through the generated web client and verifies that the published OpenAPI document matches the committed artifact. An invalid status and undeclared response fields are rejected by the runtime schema.
- `pnpm check:contracts` returned exit `1` when each generated artifact was made stale individually. Regeneration restored passing checks without changing the validated schema.
- Build, format, lint, type checks, import boundaries, documentation links and all 52 tests passed. Changed executable production line coverage was **13/13 (100%)**. Generated type declarations are excluded; the changed-line gate scans both capability modules and public contracts.
- The dependency audit reported zero advisories. The HTTP application started by the test was closed in teardown.

Fixed-candidate CI is pending. T03.06b remains open.
