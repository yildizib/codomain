# Delivery record · F-009

**Item:** Version retention · **Phase:** 2 · **Status:** Accepted for develop integration · [Issue #36](https://github.com/yildizib/codomain/issues/36)
**Product Owner:** primary agent · [Main task](../../TASKS-prev1.md#phase-2) · [Scope](plan-prev1.md) · [Tasks](tasks-prev1.md)

| Criterion | Expected result | Evidence and candidate | Result |
| --- | --- | --- | --- |
| K1 | Count the newest 50 retained versions per site and protect the selected version and valid unresolved rollback targets. | `3d33f0f`: boundary, protection, and pin release on the next successful write passed. | PASS |
| K2 | Allow eligible active-owner listing and deletion. Preserve verified inactive dashboard read access and deny cross-account writes. | `3d33f0f`: dashboard and MCP tests and independent before/after reads for denied writes passed. | PASS |
| K3 | Prune atomically and preserve history and referenced content. | `3d33f0f`: populated migration, rollback, fault and retry kept expected persisted state, live bytes and earlier preview bytes. | PASS |
| K4 | Exercise the exact 50-to-51 transition, shared site, protection and interruption. | `3d33f0f`: both queued orders passed and offlining both linked hostnames preserved the selected pointer and deletion guard. | PASS |

## Current handoff

2026-12-04 · Planned for Phase 2. Progress: 0 / 7 leaf tasks complete. Next: Developer takes F-009/T1 once the listed prerequisites are satisfied. PO defines counting and manual deletion for older live versions before pruning is implemented. No candidate, task branch, worktree, PR or delivery evidence has been assigned.

2026-12-05 · Progress: 0 / 9 leaf tasks complete. F-007 and F-008 are integrated. The Product Owner accepted per-site latest-50 retention plus selected and unresolved rollback protections. Architect records the contract in ADR-0010 on `codex/feature/version-retention-36` in `.worktrees/f-009`, based on `e95aaa26594fbf87919c61b5f754d13da86585a0`. Developer assignment follows once the ADR is ready.

2026-12-05 · Progress: 1 / 9 leaf tasks complete. [ADR-0010](../../architecture/adr/0010-site-version-retention.md) is accepted. Developer `f009_developer` owns T2–T4 in the same branch and worktree. Next is the dashboard, MCP and retention transaction implementation followed by a frozen integrated candidate.

2026-12-05 · Progress: 1 / 9 leaf tasks complete. The Developer's first migration, pruning and protection cases passed. The candidate remains in development while dashboard and MCP role checks, both concurrent write orders and live-byte preservation are verified.

2026-12-05 · Progress: 4 / 9 leaf tasks complete. The Developer verified the dashboard and MCP owner rules, selected and approved rollback protection, earlier migration data, and both queued write orders. The candidate goes to the Reviewer and Architect before independent testing.

2026-12-05 · Progress after reopening T3 and T4: 2 / 9 leaf tasks complete. The Reviewer and Architect blocked `ba7f5f44688f305f3e7f64590533263b8368d008` because incomplete removal metadata could become immutable. The Reviewer also requires boundary, pin release, lock-time expiry and pruning rollback evidence. The Developer owns the correction in `.worktrees/f-009` on `codex/feature/version-retention-36`.

2026-12-05 · Progress after correction: 4 / 9 leaf tasks complete. The revised constraint and all Developer regression cases passed. The corrected candidate returns to the Reviewer and Architect.

2026-12-05 · Progress after second reopening: 2 / 9 leaf tasks complete. On `a48d9cd`, the Reviewer requested a full retained-version identity and metadata comparison for the publication fault fixture. The Developer owns the additional test assertion. Independent acceptance will measure distinct live bytes and exact state across the same fault.

2026-12-05 · Progress after the stronger atomicity regression: 4 / 9 leaf tasks complete. A separate PostgreSQL connection confirmed identical version, selection, publication, approval and audit records on a pruning fault. The ordinary suite and source coverage passed again. Re-review precedes independent acceptance.

2026-12-05 · Progress after acceptance: 8 / 9 leaf tasks complete. Reviewer, Architect and independent Tester cleared `3d33f0f29ff7a145ba6425782914003e471b9b8c`. Application CI is inapplicable. Developer owns integration and task cleanup, with the outcome recorded in [issue #36](https://github.com/yildizib/codomain/issues/36).

## Developer evidence

Build, lint and format passed. The ordinary c8 regression run passed 28 tests and skipped the opt-in real ClamAV case. Reproducible source mapping covered 155 of 155 changed executable lines. Focused PostgreSQL, dashboard and MCP fixtures covered populated migration, version 51, pinning an older rollback target, listing and retention across linked hostnames, identical retries, refusal of protected and foreign removal, and preserved live bytes after an eligible deletion.

The corrected source passed the same build and 28-test regression run, with the same optional ClamAV skip and 155/155 line mapping. PostgreSQL rejected incomplete removal metadata and verified the exact 50-to-51 transition. Expiry after lock wait and terminal or denied pin states allowed pruning on a later successful operation. Controlled SQL errors during pruning rolled back provisional publication and deletion independently. The prior live content remained available, and an identical eligible request succeeded after the fixture fault was removed.

## Final acceptance

| Required record | Status |
| --- | --- |
| Architecture decision and candidate assessment | The exact tested source `3d33f0f` complies with [ADR-0010](../../architecture/adr/0010-site-version-retention.md). The dashboard delegates writes to the shared retention transaction. |
| Accepted commit and criterion results | K1–K4 passed on `3d33f0f29ff7a145ba6425782914003e471b9b8c`. |
| Independent Tester and Reviewer reports | [Issue #36](https://github.com/yildizib/codomain/issues/36) records the exact-candidate reports, raw Developer evidence and independent results. Ordinary suite 28 PASS, one opt-in real ClamAV skip. Tester supplemental raw output is in the run transcript. |
| Repository CI | Inapplicable. No tracked application workflow or required develop rule. |
| Product Owner decision, rationale and closure | Accepted after independent verification of scoped deletion, the 50-to-51 boundary, released pin timing and unchanged database state and old live bytes after a pruning error. Successful retry served different new bytes. [Integration and cleanup record](https://github.com/yildizib/codomain/issues/36). |
