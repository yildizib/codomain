# Delivery record · T-005

**Item:** Offsite backup and restore · **Phase:** 1 · **Status:** Engelli · [Issue #30](https://github.com/yildizib/codomain/issues/30)
**Product Owner:** primary agent · [Main task](../../TASKS.md#phase-1) · [Scope](plan.md) · [Tasks](tasks.md)

| Criterion | Expected result | Evidence and candidate | Result |
| --- | --- | --- | --- |
| K1 | Agree the backup destination, retention, data-loss window and recovery time with the PO. | T1a architecture is approved. T1b operating policy awaits agreement. | UNKNOWN |
| K2 | Quiesce writes and cleanup, drain active writers and encrypt a common database, files and TLS snapshot with a manifest. | T2 awaits the operating policy and F-006 acceptance. | UNKNOWN |
| K3 | Restore on a clean host using independently recoverable credentials and validate references before opening traffic. | [Tester](test-584c065.md) passed the independent staged verifier on `584c065`. Clean-host restore and reference validation remain open. | UNKNOWN |
| K4 | Recover live content and pending work from offsite storage and reject a restore with a mismatched file. | [Tester](test-584c065.md) passed staged missing-file and digest mismatch cases on `584c065`. Offsite restore with live content and pending work remains open. | UNKNOWN |

## Current handoff

2026-12-05 · Progress: 4 / 13 leaf tasks complete. `584c065a520d7ccb1ffd3fa59b3966721e3c7176` on `codex/feature/offsite-recovery-30` in `.worktrees/t-005` passed [T3b review](review-584c065.md) and [T3c independent test](test-584c065.md). [Draft PR #31](https://github.com/yildizib/codomain/pull/31) targets `develop` at that exact head. Issue #30 is open. Uncommitted records are `docs/TASKS.md` and the T-005 plan, tasks, delivery, review and test documents. The Developer removed the released, reproducible test snapshot and preserved the report and harness. Full backup and restore await the T1b operating policy, an authorized environment and F-006 acceptance. Resume by obtaining the T1b decisions and verifying [F-006's external K4 gate](https://github.com/yildizib/codomain/pull/29) before assigning T2.

2026-12-05 · The user requested fresh testing of [PR #31](https://github.com/yildizib/codomain/pull/31) after PR #29 merged, then authorized staged-verifier merge, issue #30 closure and cleanup. Progress on the new base is 1 / 15 while T3a–T3c are reopened. Developer `t005_validator` owns integration in `.worktrees/t-005`. The previous staged-verifier proof remains linked above. Next: pin the integrated candidate, then independently review and test it before scoped acceptance. Full backup and restore still await the operating policy and an authorized recovery environment.

2026-12-05 · Progress after staged integration: 6 / 15 leaf tasks complete. PR #31 merged into `develop` at `97c58bc4843405cddd968f935efde60b0fa3dd70` on reviewed and tested head `490f266deb6e9565b4145cd7d0deecab540e76cb`. Issue #30 is closed. The task worktree and its local and remote branch were removed after archiving. T1b and the authorized recovery environment remain pending for full T-005. [Closure and cleanup record](https://github.com/yildizib/codomain/issues/30#issuecomment-7433426137).

## Developer evidence

For `584c065a520d7ccb1ffd3fa59b3966721e3c7176`, the Developer reported `npm run build`, `npm run lint` including unused checks, and `npm run format:check` PASS. `node --test test/verify-backup.test.js` passed 14 cases. `npm test` passed 24 tests with the optional existing ClamAV test skipped. Targeted c8 measured 127 of 127 executable lines and 84.74% branches in the staged verifier. See the [CLI contract](staged-verifier.md).

## Final acceptance

| Required record | Status |
| --- | --- |
| Architecture decision and candidate assessment | The Architect confirmed compatibility with ADR-0005 on `490f266`. [Delivery evidence](https://github.com/yildizib/codomain/issues/30#issuecomment-7433426137). |
| Accepted commit and criterion results | Staged verifier accepted at `490f266deb6e9565b4145cd7d0deecab540e76cb`. Full T-005 K1–K4 remain UNKNOWN. |
| Independent Tester and Reviewer reports | [Integrated review and test evidence](https://github.com/yildizib/codomain/issues/30#issuecomment-7433426137) covers `490f266`. Earlier evidence remains in the [Tester](test-584c065.md) and [Reviewer](review-584c065.md) records. |
| Repository CI | PR #31 had no mandatory application CI for staged integration. T8 remains gated on full integrated Tester PASS. |
| Product Owner decision, rationale and closure | Accepted the staged verifier after candidate review, build and independent tests. PR #31 merged, issue #30 closed and its worktree and branches were removed. Full acceptance remains open. |
