# Codomain quality profile

**V1 · 2026-12-15.** Applies to `yildizib/codomain` in OpenCode. Sources: [project rules](../AGENTS.md), [engineering requirements](product.md#16-engineering-and-release-requirements) and [verification matrix](architecture.md#11-verification-and-release-gates). Engineering Skills Lab supplies role responsibilities and gate order.

**Single-agent delivery (owner decision, 2026-12-15).** While multi-agent assignments are suspended, use a separate verification pass on the fixed candidate and mandatory CI instead of an independent agent assignment. Record the actual checks and findings as single-agent verification, never as independent approval. This changes who performs the checks, not the coverage, security, architecture, evidence or release requirements. Required GitHub reviews still apply. Historical independent reports remain unchanged.

## Required checks

Use the repository root unless a package specifies another directory. Use pinned repository commands and report unavailable checks. [`pr-checks.yml`](#phased-ci-k19) verifies documentation, secrets and the application workspace. Failed, skipped or unavailable required checks block acceptance.

| Check | Method and scope | Required evidence |
| --- | --- | --- |
| Documentation | Render GFM and check links, anchors and whitespace locally and in CI; check decision references and task dependencies locally only (moving them to CI is a separate candidate, [F-026 decisions](features/F-026-pr-checks/plan.md#decisions)) | Reviewed diff, broken-link and inventory results, including new files |
| Build | Use pinned pnpm scripts for affected packages and full candidate; regenerate affected OpenAPI clients | Revision, environment, command, artifact identity and contract diff |
| Static analysis | Strict TypeScript, ESLint including unused imports, Prettier and dependency boundaries | Reject server imports in web, infrastructure imports in domain and hand-written SQL even in TypeORM migrations; review migration data preservation, concurrency and prior-release compatibility |
| Unit and integration | Jest/Vitest, Supertest, Testcontainers with real PostgreSQL and Redis where applicable | Critical paths, independent connections for races, clean install, upgrade, rollback and interruption |
| Regression and acceptance | Testing Library and Playwright plus real client journeys | Candidate-specific results, browser and scripted MCP client results; Supertest/API contracts, regenerated clients as applicable, localized and accessible behavior |
| Coverage | Map changed executable TypeScript lines to original sources | Numerator, denominator, exclusions and unrounded result of at least 80% |
| Security | Secret scanning from the first PR; dependency vulnerability checks as dependencies appear | Findings and resolution for the candidate |
| Performance | Measure Caddy compressed bytes, simultaneous requests, disconnects and immediate quota enforcement | Measured behavior in phases 03 and 09; delayed logs alone are insufficient |
| Release | Validate NFS, backup chain, independent security state, migration compatibility and rollback | Rehearsal in phase 12; owner-authorized clean-VPS measurement in phase 14 against 24-hour RPO and 8-hour RTO |

## Phased CI (K19)

Set up GitHub Actions with the owner. Require documentation build, link, anchor, whitespace and basic security checks on PRs to `develop` from the first phase 02 PR. Add application builds, tests and applicable gates in the same phase 03 PR that introduces their inputs. Record application-only gates as not applicable while no application exists. A skipped required gate never counts as a pass. Preserve the candidate SHA, Tester pre-approval time, CI run and criterion-level results.

**Workflow.** `.github/workflows/pr-checks.yml` runs on every PR to `develop`, on GitHub-hosted runners with read-only permissions.

| Job | Runs |
| --- | --- |
| `Documentation checks` | The checker's own tests; the link and anchor check `scripts/check-doc-links.mjs`; a Pandoc GFM render of each Markdown file; `git diff --check` on the PR range |
| `PR secret scan` | Gitleaks on the PR range |
| `Application checks` | Frozen install, `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm check:boundaries`, `pnpm test`, `pnpm check:coverage` and `pnpm check:dependencies` |
| `Local infrastructure checks` | Validate Compose and build the pinned workspace and scanner images. Verify durable job dispatch, interrupted execution and ordinary restart with disposable real PostgreSQL and Redis. Exercise other changed service readiness and persistence locally. |

**Required now:** all four jobs. Pandoc shows that each file renders; it does not reject malformed Markdown. The checker's limits are listed in the [F-026 plan](features/F-026-pr-checks/plan.md#known-limits).

**Not applicable yet.** The following check has no inputs. The linked phase introduces the check in the same PR as its inputs.

| Check | Introduced by |
| --- | --- |
| Generated web client drift | `pnpm check:contracts` verifies committed OpenAPI and client types against validated schemas before the application build (T03.06a). |

A missing or skipped required check is a failure, never a pass. A check is marked not applicable only in this table, with its reason and the task that introduces it.

**Where results are recorded.** Each run and any skipped check appear on the PR, and the candidate SHA, run links and skipped checks are copied into the feature's `delivery-record.md`.

**Branch protection.** As of 2026-12-15 the owner has not enabled branch protection on `develop`, so verify that all required jobs passed on the accepted commit before merging.

**Script exception.** The link checker is a dependency-free `.mjs` script, an owner-approved exception to the strict TypeScript rule for this script only, and changed-line coverage does not apply to it. Its own tests run in CI. See the [F-026 decisions](features/F-026-pr-checks/plan.md#decisions).

Owner decision, 2026-12-15: GitHub-hosted GitHub Actions runners are acceptable for the K19 checks, and CI never runs on the production VPS. This settles the CI placement question deferred in #78.

## Documentation-only delivery gate

Owner-approved on 2026-12-15. A PR that changes no executable production code, build or CI configuration uses this sequence: fixed SHA with Developer checks (task and decision inventory, exact-case links and anchors, GFM rendering, whitespace and Gitleaks on the diff) → independent Reviewer PASS on the same SHA → PO acceptance → squash merge to `develop` → issue closure → verified local and remote cleanup. Separate documentation build, Tester and QA stages do not apply. Related documentation tasks may share one candidate while keeping their own IDs and records, for example F-024 with F-025 and F-026 with F-027. Any executable code or CI change uses the full gate sequence.

## Changed-line coverage

Compare the immutable candidate with its merge base against the intended target. For local estimates include pending changes and new files. Count each added or modified executable production line once, including unexecuted files missing from the report. Exclude tests, generated artifacts and non-executable text; justify other exclusions. A zero denominator is N/A, not 100%. Test critical behavior independently.

## Engineering gates

One approved set of gates, collected from rules that already exist; this section adds no number, threshold or policy. Failed required checks block merge and deployment ([verification and release gates](architecture.md#11-verification-and-release-gates)). The gate order and the Reviewer, Tester and QA responsibilities come from Engineering Skills Lab.

| Gate | Rule and source | Who runs it | Evidence recorded | Blocks | CI now or later |
| --- | --- | --- | --- | --- | --- |
| Changed-line coverage | At least 80% of changed executable production lines, and direct tests of critical behavior regardless of the percentage ([AGENTS.md](../AGENTS.md), [changed-line coverage](#changed-line-coverage), [exit evidence](plan.md#phase-02--engineering-standards-and-quality)). Details below. | Developer locally; Reviewer and Tester repeat on the fixed candidate | Numerator, denominator, exclusions and unrounded result ([Required checks](#required-checks)) | Acceptance and merge | Not enforced. No application code yet; T03.01b adds the measurement |
| Dependency boundaries | Enforce the [code boundaries](architecture.md#2-code-boundaries): inward layer dependencies, framework-free domain, no server internals in Web or public contracts, no imports between apps or from modules into apps, no cross-module internal imports and no cycles. Review persistence ownership. | Developer locally; verification pass checks the diff and CI output | Passing allowed dependency cases and rejection of prohibited imports and a cycle; ownership review for persistence changes | Merge | `pnpm check:boundaries` checks tracked application, module, contract and technical package source files as a single import graph. |
| Dependency vulnerabilities | `pnpm check:dependencies` reports all advisories ([Security row](#required-checks), [section 11](architecture.md#11-verification-and-release-gates)) | Local and CI | Findings and their resolution for the candidate | Merge on high, critical or unavailable audit | Application checks, introduced in T03.01b |
| SQL restrictions | TypeORM only, including migrations; no hand-written SQL, raw predicates or SQL strings in migrations; no production schema synchronization ([AGENTS.md](../AGENTS.md), [D08](architecture.md#4-data-ownership), [TypeORM and concurrency](architecture.md#typeorm-and-concurrency)) | Developer locally; Reviewer checks migrations for data preservation, concurrency and prior-release compatibility ([Static analysis row](#required-checks)) | Check output; T03.01b must show that raw SQL fails, including in a migration | Merge | Not enforced. T03.01b |
| Cleanup evidence | Clean only run-owned resources after preserving diagnostics, verify the result and report leftovers ([G05 in AGENTS.md](../AGENTS.md), [Environments and evidence](#environments-and-evidence)) | Developer after every test or build; Reviewer verifies before acceptance | In the feature's `delivery-record.md`: resources removed, leftovers, diagnostics kept | Acceptance and issue closure | Not enforced. T03.04a and T03.04b build and verify the harness |
| Review requirements | Independent Reviewer PASS on the same SHA, green required checks, squash merge ([G02 in AGENTS.md](../AGENTS.md)); documentation-only or full sequence ([gate](#documentation-only-delivery-gate)); a Reviewer inspects every change to `.github/` and the checker, because a PR runs its own copy ([F-026 decisions](features/F-026-pr-checks/plan.md#decisions)) | Reviewer; PO accepts | Reviewed SHA, PASS, check results in the delivery record | Merge | Not enforced. `develop` has no branch protection, so the PO verifies the SHA and both jobs ([Phased CI](#phased-ci-k19)) |

**Changed-line coverage details.**

- **Baseline.** The merge base of the immutable candidate against the intended target. Local estimates include pending changes and new files.
- **Executable lines.** Added or modified lines of TypeScript production code that the coverage report marks as executable in the original source, counted once. A file missing from the report counts all its executable lines as unexecuted. Which tool produces the numbers is chosen in T03.01b; until then no application code exists to measure.
- **Exclusions.** Tests, generated artifacts and non-executable text are excluded by rule. Any other exclusion needs a written reason in the delivery record. The Reviewer assesses the reason and the PO accepts it. An unapproved exclusion counts as uncovered.
- **Not applicable.** A zero denominator is N/A, not 100%. The `.mjs` link checker is N/A by owner decision ([Phased CI](#phased-ci-k19)).

**Dependency audit decision.** Under the owner's autonomous delivery direction, high and critical findings block merge. Lower-severity findings remain visible in the report. A missing or invalid result blocks merge ([F-027 plan](features/F-027-engineering-gates/plan.md#decisions)).

## Tools

- Basic Memory: `main`, `Projects/yildizib/codomain/` for all worktrees. OpenCode registered six Lab skills and six commands on 2026-12-15. The Execution PO verified access to the approved model note in this scope.
- F-023/PREP, 2026-12-15, primary Codomain checkout: Developer verified all shared-tool ignores and found no tracked or staged local-tool paths. Context Mode returned the exact checkout path; the approved Basic Memory note was readable; RTK recorded commands; Guard doctor/discover and offline OpenCode usage worked. RTK has no hook; offline pricing is incomplete. Serena activation could not be verified; use local `rtk rg` for documentation references. Beads resolved the project and read `codomain-jqs`, with an incomplete embedded Dolt directory warning. See the [delivery record](features/F-023-reconcile-baseline/delivery-record.md).
- F-022/T00.01, 2026-12-15, `codomain-80` task worktree: Developer verified tool directory exclusions with `git check-ignore --no-index`, the worktree path with Context Mode, RTK measurement, the main Beads database path, the approved Basic Memory note and offline OpenCode usage. Serena activation remains unverified; `rtk rg` verified documentation references in the task worktree. See the [delivery record](features/F-022-review-task-register/delivery-record.md).
- F-023/T00.02, 2026-12-15, `codomain-82-reconcile-approved-baseline`: Developer verified local-tool exclusions, no tracked tool data, exact Context Mode path, RTK measurement, the primary Beads database, project memory and offline usage reporting. Serena still pointed to the primary checkout; the Developer used `rtk rg` from the assigned worktree.

## Model decisions

Approved by the owner on 2026-12-15 for `yildizib/codomain` in OpenCode. Catalog support verified; actual effort must be checked at handoff. The pre-selection bootstrap session used Astra, not the approved execution profile. No alternate profiles approved. Pricing and project-only usage are unknown. Memory: `main:Projects/yildizib/codomain/model-secimi.md`.

| Role | Model | Effort | Scope |
| --- | --- | --- | --- |
| Initial-planning PO | `openai/gpt-6.2-sol` | medium | Product and dependency planning |
| Execution PO | `openai/gpt-6.2-sol` | medium | Coordination and acceptance |
| Architect | `openai/gpt-6.1-terra` | medium | Design and dependency risks |
| Reviewer | `openai/gpt-6.1-terra` | medium | Independent change assessment |
| Developer | `openai/gpt-6-luna` | low | Implementation and tools |
| Tester | `openai/gpt-6-luna` | low | Independent verification |
| QA | `openai/gpt-6-luna` | low | Evidence and release risk |

## Environments and evidence

Use isolated local fixtures and mail on the development laptop; no staging. Only authorized checks run on the production VPS. Record tool versions, capacity, concurrency, candidate and artifact IDs in the relevant `delivery-record.md`. Never treat a local simulation as client or production evidence.

**Verification order (owner decision, 2026-12-16).** Complete the roadmap's implementation and local acceptance in dependency order using disposable Docker fixtures, local Android emulation where applicable, and the required CI on each exact candidate. Physical Android, real VPS and real external-service checks are grouped in [#162](https://github.com/yildizib/codomain/issues/162) for final acceptance after the local work. Keep that evidence pending until it exists; local implementation items can close with their verified local evidence. The six MCP-client integrations and production deployment authorization retain their separate gates.

For G05, apply cleanup after every test or build, including failure and cancellation. Isolate `TMPDIR`, `TMP` and `TEMP`, outputs, processes and Docker resources by task/run; track ownership and use unique Compose identifiers. Preserve diagnostics first, then stop owned processes and remove only run-owned temporary files, logs, builds, caches, coverage, screenshots, traces, containers, networks, disposable volumes and test images. Never sweep broad temp, Docker or Git paths or remove shared images, persistent data/volumes or release artifacts. Verify cleanup, report leftovers and retry only identified run-owned resources; never let cleanup hide a failed check.
