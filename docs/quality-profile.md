# Codomain quality profile

**V1 · 2026-12-15 · Planning draft.** Applies to `yildizib/codomain` in OpenCode. Architect verification is pending. Sources: [project rules](../AGENTS.md), [engineering requirements](product.md#16-engineering-and-release-requirements) and [verification matrix](architecture.md#11-verification-and-release-gates). Engineering Skills Lab supplies role responsibilities and gate order.

## Required checks

Use the repository root unless a package specifies another directory. Use pinned repository commands and report missing tools; never invent commands or claim unverifiable checks passed. Application manifests and CI workflows are not yet present. The phase 02 CI owner and phase 03 foundation owner must record actual commands and evidence here as they introduce them. Failed required checks block merge and deployment; skipped or unavailable applicable checks are missing evidence and block acceptance.

| Check | Method and scope | Required evidence |
| --- | --- | --- |
| Documentation | Render GFM and check links, anchors, whitespace, decision references and task dependencies locally and in CI | Reviewed diff, broken-link and inventory results, including new files |
| Build | Use pinned pnpm scripts for affected packages and full candidate; regenerate affected OpenAPI clients | Revision, environment, command, artifact identity and contract diff |
| Static analysis | Strict TypeScript, ESLint including unused imports, Prettier and dependency boundaries | Reject server imports in web, infrastructure imports in domain and hand-written SQL even in TypeORM migrations; review migration data preservation, concurrency and prior-release compatibility |
| Unit and integration | Jest/Vitest, Supertest, Testcontainers with real PostgreSQL and Redis where applicable | Critical paths, independent connections for races, clean install, upgrade, rollback and interruption |
| Regression and acceptance | Testing Library and Playwright plus real client journeys | Candidate-specific results, browser and seven AI client versions; Supertest/API contracts, regenerated clients as applicable, localized and accessible behavior |
| Coverage | Map changed executable TypeScript lines to original sources | Numerator, denominator, exclusions and unrounded result of at least 80% |
| Security | Secret scanning from the first PR; dependency vulnerability checks as dependencies appear | Findings and resolution for the candidate |
| Performance | Measure Caddy compressed bytes, simultaneous requests, disconnects and immediate quota enforcement | Measured behavior in phases 03 and 09; delayed logs alone are insufficient |
| Release | Validate NFS, backup chain, independent security state, migration compatibility and rollback | Rehearsal in phase 12; owner-authorized clean-VPS measurement in phase 14 against 24-hour RPO and 8-hour RTO |

## Phased CI (K19)

Set up GitHub Actions with the owner. Require documentation build, link, anchor, whitespace and basic security checks on PRs to `develop` from the first phase 02 PR. Add application builds, tests and applicable gates in the same phase 03 PR that introduces their inputs. Record application-only gates as not applicable while no application exists. A skipped required gate never counts as a pass. Preserve the candidate SHA, Tester pre-approval time, CI run and criterion-level results.

GitHub-hosted GitHub Actions runners are acceptable for the K19 checks; CI never runs on the production VPS.

## Documentation-only delivery gate

Owner-approved on 2026-12-15. A PR that changes no executable production code, build or CI configuration uses this sequence: fixed SHA with Developer checks (task and decision inventory, exact-case links and anchors, GFM rendering, whitespace and Gitleaks on the diff) → independent Reviewer PASS on the same SHA → PO acceptance → squash merge to `develop` → issue closure → verified local and remote cleanup. Separate documentation build, Tester and QA stages do not apply. Related documentation tasks may share one candidate while keeping their own IDs and records, for example F-024 with F-025 and F-026 with F-027. Any executable code or CI change uses the full gate sequence.

## Changed-line coverage

Compare the immutable candidate with its merge base against the intended target. For local estimates include pending changes and new files. Count each added or modified executable production line once, including unexecuted files missing from the report. Exclude tests, generated artifacts and non-executable text; justify other exclusions. A zero denominator is N/A, not 100%. Test critical behavior independently.

## Tools

- Basic Memory: `main`, `Projects/yildizib/codomain/` for all worktrees. OpenCode registered six Lab skills and six commands on 2026-12-15. The Execution PO verified access to the approved model note in this scope.
- F-023/PREP, 2026-12-15, primary Codomain checkout: Developer verified all shared-tool ignores and found no tracked or staged local-tool paths. Context Mode returned the exact checkout path; the approved Basic Memory note was readable; RTK recorded commands; Guard doctor/discover and offline OpenCode usage worked. RTK has no hook; offline pricing is incomplete. Serena activation could not be verified; use local `rtk rg` for documentation references. Beads resolved the project and read `codomain-jqs`, with an incomplete embedded Dolt directory warning. See the [delivery record](features/F-023-reconcile-baseline/delivery-record.md).
- F-022/T00.01, 2026-12-15, `codomain-80` task worktree: Developer verified tool directory exclusions with `git check-ignore --no-index`, the worktree path with Context Mode, RTK measurement, the main Beads database path, the approved Basic Memory note and offline OpenCode usage. Serena activation remains unverified; `rtk rg` verified documentation references in the task worktree. See the [delivery record](features/F-022-review-task-register/delivery-record.md).
- F-023/T00.02, 2026-12-15, `codomain-82-reconcile-approved-baseline`: Developer verified local-tool exclusions, no tracked tool data, exact Context Mode path, RTK measurement, the primary Beads database, project memory and offline usage reporting. Serena still pointed to the primary checkout; the Developer used `rtk rg` from the assigned worktree.

## Model decisions

Revision 2, approved by the owner on 2026-12-15 for `yildizib/codomain` in OpenCode. It replaces the earlier OpenAI profile after Developers stalled repeatedly at low effort on analysis-heavy F-023 decision mapping. Catalog support for the aliases and the `medium` variant is verified. Aliases may resolve to newer models; record the actual model and effort for each assignment, or mark it unknown. No alternate profiles are approved. Pricing and project-only usage are unknown. Memory: `main:Projects/yildizib/codomain/model-secimi.md`.

| Role | Model | Effort | Scope |
| --- | --- | --- | --- |
| Initial-planning PO | `claude-agent/opus` | medium | Product and dependency planning |
| Execution PO | `claude-agent/opus` | medium | Coordination and acceptance |
| Architect | `claude-agent/sonnet` | medium | Design and dependency risks |
| Reviewer | `claude-agent/haiku` | medium | Independent change assessment |
| Developer | `claude-agent/haiku` | medium | Implementation and tools |
| Tester | `claude-agent/haiku` | medium | Independent verification |
| QA | `claude-agent/haiku` | medium | Evidence and release risk |

The PO recommended Sonnet for Reviewer as the independent final code gate; the owner kept Haiku. Present any role change to the owner if a profile proves insufficient.

## Environments and evidence

Use isolated local fixtures and mail on the development laptop; no staging. Only authorized checks run on the production VPS. Record tool versions, capacity, concurrency, candidate and artifact IDs in the relevant `delivery-record.md`. Never treat a local simulation as client or production evidence.

For G05, apply cleanup after every test or build, including failure and cancellation. Isolate `TMPDIR`, `TMP` and `TEMP`, outputs, processes and Docker resources by task/run; track ownership and use unique Compose identifiers. Preserve diagnostics first, then stop owned processes and remove only run-owned temporary files, logs, builds, caches, coverage, screenshots, traces, containers, networks, disposable volumes and test images. Never sweep broad temp, Docker or Git paths or remove shared images, persistent data/volumes or release artifacts. Verify cleanup, report leftovers and retry only identified run-owned resources; never let cleanup hide a failed check.
