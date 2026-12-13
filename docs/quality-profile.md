# Codomain project quality profile

Scope: `yildizib/codomain` in OpenCode. Sources: [roadmap](PLAN.md), [Git workflow](git-flow.md), `package.json`, `Dockerfile`, and the [F-006 delivery record](features/F-006-approved-publication/teslim-kaydi.md). Updated 2026-12-13. T11 confirmed the #72 commands and environments.

| Check | Command or environment | Required evidence |
| --- | --- | --- |
| Build | `npm run build` from the candidate root; the Dockerfile targets Node 22.14.0 Alpine | Targeted Developer results and a full build or valid artifact for the same fixed revision after Review PASS. |
| Type checks and formatting | `npm run lint`, `npm run format:check` | Passing checks on the fixed revision. `lint` runs TypeScript without emitting output. |
| Tests | `npm test` plus focused PostgreSQL/Caddy regression and independent browser acceptance with trusted fixture TLS | Report passes and skips, including opt-in `PUBLICATION_TEST_CADDY`, `F016_INTEGRATION`, and `F005_REAL_CLAMAV` evidence where applicable. Validate the adapted Caddy configuration and effective Compose wiring separately. |
| Changed production line coverage | On the built candidate run `npm exec -- c8 --all --src build --include='build/**/*.js' --exclude-after-remap=false --reporter=json --reporter=lcov npm test`. Intersect remapped results with new-side production TypeScript lines in the zero-context diff from the reviewed base. Reconcile executable continuations and missing mappings; capture separate app runtime coverage from the same build where needed. | Report executed/total changed executable lines and unrounded percentage against the existing F-006 80% gate. This does not measure Caddy behavior. |
| CI | F-006 recorded no application workflow on its accepted local candidate | Developer verifies current candidate and target requirements before any operation that could start CI. |
| Release and public environment | [Roadmap](PLAN.md) and [F-006/T10](features/F-006-approved-publication/tasks-prev1.md) | Local acceptance does not establish public DNS, public CA issuance, separate-host ingress, or VPS readiness. |

## Tools

Basic Memory: project `main`, folder `Projects/yildizib/codomain`. The 2026-12-13 F-006/P1 Developer reports verified local data protection, Serena, Context Mode, RTK, Beads, Basic Memory, and offline ccusage in the current clone. The Beads database remains local; a backup entry points within ignored `.beads/`. `tasks.md` is authoritative. Verify each subsequent worktree separately.

## Model decisions

Approved on 2026-12-12 for this repository in OpenCode. The execution PO verified active Sol `medium` on 2026-12-13 and took ownership of #72. Per-assignment actual profiles belong in the delivery record. Unmeasured cost and token figures are unknown.

| Role | Model | Reasoning effort | Approved alternative |
| --- | --- | --- | --- |
| Planning and execution PO | `openai/gpt-6.2-sol` | `medium` | — |
| Architect | `openai/gpt-6.2-sol` | `medium` | — |
| Developer | `openai/gpt-6.1-terra` | `low` | Luna `low` for record-only updates; Sol `high` for concurrency fixes. |
| Reviewer | `openai/gpt-6.1-terra` | `medium` | Sol `high` for Worker locking, retries, or data consistency findings. |
| Tester | `openai/gpt-6.1-terra` | `low` | Terra `medium` for conflicting evidence or rebuilding the scenario. |
| QA | `openai/gpt-6.1-terra` | `low` | Terra `medium` for missing or conflicting release evidence. |

Source: [approved model decision](memory://main/projects/yildizib/codomain/model-secimi).
