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

2026-12-14 · F-017/T3 Developer verified local data protection, Context Mode, and RTK for `.worktrees/f-017-working-drafts`, and verified the isolated Beads mirror, Basic Memory, and offline ccusage. Serena initialized against the main checkout; the available client tools could not activate the assigned worktree. For this worktree, use repository search scoped to its absolute path for symbol and reference lookup, as permitted by the shared tools guide. Fixture connectivity and effective Caddy configuration still require technical evidence.

2026-12-14 · F-017/T13 preparation confirmed a clean candidate worktree and Docker client/server 29.5.2. A fresh Linux probe verified a read-only mount of T12's candidate, Node 22.14.0, all 88 build hashes, PostgreSQL connectivity, ClamAV readiness, and Caddy 2.10.2 availability. The independent Tester verifies candidate identity, fixture CA trust, and application-specific wiring in its own fixture. The Developer reported an untracked `.srl` in the main checkout, with contents unopened; confirm its origin and handling before sharing. [Preparation record](features/F-017-working-drafts/delivery-record.md#current-handoff-note).

## Model decisions

The current OpenCode allocation follows the approved project memory. The execution PO verified active Sol `medium` for the F-017 resumption on 2026-12-14. Per-assignment actual profiles belong in the delivery record. Unmeasured cost and token figures are unknown.

| Role | Model | Reasoning effort |
| --- | --- | --- |
| Planning and execution PO | `openai/gpt-6.2-sol` | `medium` |
| Architect | `openai/gpt-6.1-terra` | `medium` |
| Developer, including CI/CD and delivery | `openai/gpt-6-luna` | `low`; `medium` when needed |
| Reviewer | `openai/gpt-6-luna` | `low`; `medium` when needed |
| Independent Tester | `openai/gpt-6-luna` | `low`; `medium` when needed |
| QA | `openai/gpt-6-luna` | `low`; `medium` when needed |

Source: [approved model decision](memory://main/projects/yildizib/codomain/model-secimi).
