# Delivery record · F-007

**Item:** Site status and history · **Phase:** 2 · **Status:** Sürüyor · [Issue #32](https://github.com/yildizib/codomain/issues/32)
**Product Owner:** primary agent · [Main task](../../TASKS.md#phase-2) · [Scope](plan.md) · [Tasks](tasks.md)

| Criterion | Expected result | Evidence and candidate | Result |
| --- | --- | --- | --- |
| K1 | Read site history and per-host state with account ownership checks. | Pending | UNKNOWN |
| K2 | Expose separate scan, preview, version and publication outcomes from product records. | Pending | UNKNOWN |
| K3 | Display available preview and live URLs and ordered version history in the dashboard. | Pending | UNKNOWN |
| K4 | Check a completed scan before publication and a failed update while the old version remains live. | Pending | UNKNOWN |

## Current handoff

2026-12-05 · Progress: 0 / 9 leaf tasks complete. Architect recommended the existing owner dashboard and preview issuance mechanism with a coherent site-state reader. Existing ADRs cover the design. The PO accepted this scope. F-006 and the T-005 staged verifier are integrated; their pending external and recovery evidence stays in the respective records. Developer `f007_developer` owns T1–T4 on `codex/feature/site-status-history-32` at `.worktrees/f-007`, based on `97c58bc4843405cddd968f935efde60b0fa3dd70`. Next: develop the scoped dashboard view and freeze the candidate for review and independent local tests. Final integrated K4 depends on F-008.

2026-12-05 · Progress: 4 / 9 leaf tasks complete. The Developer delivered the owner dashboard up to local K4. Next is candidate review with the Architect, then independent local verification. The final K4 case needs the failed publication switch in [F-008/#33](https://github.com/yildizib/codomain/issues/33).

2026-12-05 · Progress after reopening T4: 3 / 9 leaf tasks complete. Reviewer blocked candidate `864a63113bd7ff732fb4c8ec634217242683864c` because the site-status fixture shared a port with the worker-crash fixture in the ordinary parallel suite. The Architect found the product source compatible with the agreed local design. The candidate returns to the Developer for fixture isolation and fresh verification.

2026-12-05 · Progress after fixture correction: 4 / 9 leaf tasks complete. The Developer isolated the endpoints and the ordinary parallel regression suite finished with both affected cases passing. The next step is re-review, followed by independent local verification.

2026-12-05 · On `9d966d2f465652478a354857a9c7b95928ab3ddd`, the Reviewer and Architect cleared the correction. The Tester passed K1–K3 and the local K4 case based on a synthetic failed scan and a separate read of persisted state and served bytes. The ordinary suite independently passed 27 tests with one opt-in ClamAV skip. [Draft PR #34](https://github.com/yildizib/codomain/pull/34) records the local evidence.

2026-12-05 · Combined progress: 1 / 10 leaf tasks complete with T2–T6 reopened. F-008 merged into `develop` at `81221f943ec27a5f093921eb48aaf4f2bb3b9a25`. The Developer is integrating its confirmed transition and failure records in the existing F-007 worktree before exact combined review and test.

2026-12-05 · Combined progress: 4 / 10 leaf tasks complete. The Developer verified the combined site snapshot and F-008 failure display. Exact review and independent acceptance are next.

## Developer evidence

Build, lint, format, and four focused HTTP, database and link cases passed. The serial regression run passed 27 tests. The opt-in real ClamAV test was skipped. The Developer isolated a test port collision found in the initial concurrent run.

After correcting the fixture, the default parallel `npm test` passed 27 tests with no failures and the same opt-in ClamAV skip. Site status and worker crash completed in that run.

On the F-008 base, build, lint, format and whitespace checks passed. The ordinary suite passed 27 cases with one opt-in ClamAV skip. Four focused cases and the changed-line mapping covered 104/104 changed executable lines. The local PostgreSQL and live HTTP fixture kept the prior online bytes and inactive host states after an actual rejected rollback. The owner dashboard displayed a single error after retry and showed distinct publish, rollback and offline history.

## Final acceptance

| Required record | Status |
| --- | --- |
| Architecture decision and candidate assessment | Pending |
| Accepted commit and criterion results | Pending |
| Independent Tester and Reviewer reports | Pending |
| Product Owner decision, rationale and closure | Pending |
