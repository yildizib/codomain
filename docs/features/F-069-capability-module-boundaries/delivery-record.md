# F-069 · T03.08 — Delivery

[Plan](plan.md) · [Checklist](tasks.md) · [Issue #99](https://github.com/yildizib/codomain/issues/99)

Base `000a84d14f8497dae7a1a34e6948c5a78eda6d2f`. Operations now contains the existing application policies and adapters. The migration retains its class and schema; the local Compose entry point follows its relocated runner. The default module entry point exposes application APIs, with adapters exposed separately for application composition.

## Local evidence

- Builds, type checks, lint, formatting, dependency checks and all 49 tests passed. Boundary cases cover public and composition imports, app and layer isolation, deep imports, public contracts and a cycle across module interfaces. The dependency audit reported zero advisories.
- Git detected the migration file as a byte-for-byte rename; the migration blob is `8c0cab9b5b6d649ad33b654664a990203a70acc8` on both sides. The real Compose migration command ran on disposable PostgreSQL before the fixture, which verified there were no pending migrations.
- Docker run `codomain-check-6c7379789ecb487dbdaec672986a5e80` passed rollback, interrupted dispatch, durable acknowledgement, uncertain-effect handling and Redis restart. Exit `0`; cleanup verified.
- The changed-line gate reported `0/0` executable production lines (N/A). The coverage check follows file renames, keeps checking edited lines on renames, and includes Operations and public contract source paths. The moved executable code was exercised again by the existing tests and real-service fixture.

## Final acceptance

[PR #101](https://github.com/yildizib/codomain/pull/101) merged as `be570a6eec475ec9b24a7677ef85eff15579413a`. The reviewed head `1d08bb6c0dae68dad0e5f4fca67c43bf6e5df564` passed all four [CI jobs](https://github.com/yildizib/codomain/actions/runs/49531217103); the merge tree matched. GitHub issue and Beads records were closed, local `develop` was fast-forwarded and both delivery branches were removed.
