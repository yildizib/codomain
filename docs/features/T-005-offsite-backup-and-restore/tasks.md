# T-005 · Offsite backup and restore tasks

[Feature plan](plan.md) · [Delivery record](teslim-kaydi.md) · [Phase register](../../TASKS.md#phase-1)

Parent item: **T-005**. Full implementation and integration depend on [T-002](../T-002-production-deployment/plan.md), [F-004](../F-004-durable-mcp-uploads/plan.md) and [F-006](../F-006-approved-publication/plan.md). T1a and the staged integrity check T3a–T3c use the accepted storage and deployment contracts. Local K identifiers refer to the feature plan. Parent rows are excluded from the completion count.

| Task | Owner | Local criteria | Depends on | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| T-005/T1 | Product Owner | K1 | T1a, T1b | Confirm the architecture and operating policy. | Engelli |
| T-005/T1a | t005_mimar | K1, K3, K4 | Accepted storage contracts | Architecture recommendation accepted in [the plan](plan.md#architecture-and-sequencing). The staged validator has no destination or publication dependency. | Tamamlandı |
| T-005/T1b | Product Owner | K1 | T1a | Agree destination, retention, acceptable data loss and recovery time. Values and authorized target are open. | Engelli |
| T-005/T2 | Developer | K2 | T1, T-002, F-004, F-006 | Quiesce writes and cleanup, drain writers and encrypt a common database, files and TLS snapshot with a manifest. | Bekliyor |
| T-005/T3 | Developer | K3, K4 | T3a–T3d | Staged verifier independently passed. Clean-host restore requires T2 and an authorized recovery environment. | Engelli |
| T-005/T3a | t005_validator | K3, K4 | T1a | Integrated candidate `490f266` passed build, lint, format, 14 focused cases and 127/127 staged verifier lines. [Evidence](https://github.com/yildizib/codomain/issues/30#issuecomment-7433426137). | Tamamlandı |
| T-005/T3b | t005_reviewer | K3, K4 | T3a | Reviewer and Architect cleared staged verifier candidate `490f266`. [Evidence](https://github.com/yildizib/codomain/issues/30#issuecomment-7433426137). | Tamamlandı |
| T-005/T3c | t005_tester | K3, K4 | T3b | Independent checks passed on `490f266`: 26 regression passes, one opt-in skip, all four storage roles, 10 rejection cases and read-only behavior. [Evidence](https://github.com/yildizib/codomain/issues/30#issuecomment-7433426137). | Tamamlandı |
| T-005/T3d | Developer | K3, K4 | T2, T3c | Restore on a clean host with independently recoverable credentials and validate references before opening traffic. | Bekliyor |
| T-005/T4 | Developer | K1–K4 | T1, T2, T3 | Record the integrated candidate commit, included deliveries and full build. | Bekliyor |
| T-005/T6 | Reviewer | K1–K4 | T4 | Review the integrated candidate, close code blockers and include the Architect's assessment of that commit. | Bekliyor |
| T-005/T5 | Tester | K1–K4 | T6 | Recover live content and pending work from offsite storage and verify rejection of mismatched content. | Bekliyor |
| T-005/T8 | Developer | K1–K4 | T5 | Verify applicable mandatory CI for the same commit after Tester PASS or record why CI is inapplicable. | Bekliyor |
| T-005/T7 | Product Owner | K1–K4 | T8 | Record same-commit reports, criterion outcomes and the final acceptance decision. | Bekliyor |
| T-005/T9 | t005_validator | Staged verifier | T10 | [PR #31](https://github.com/yildizib/codomain/pull/31) merged into `develop` at `97c58bc`. Issue #30 closed. The task worktree and the local and remote branches were removed after archiving. [Closure record](https://github.com/yildizib/codomain/issues/30#issuecomment-7433426137). | Tamamlandı |
| T-005/T10 | Product Owner | Staged verifier | T3c | Accepted `490f266` for staged verifier integration. Mandatory application CI was inapplicable. [Acceptance](teslim-kaydi.md#final-acceptance). | Tamamlandı |
| T-005/T11 | Developer | K1–K4 | T7 | Integrate the full backup and restore candidate after independent recovery acceptance. | Bekliyor |
| T-005/T12 | OpenCode Mimar · Sol `medium` | K1–K4 readiness | T1a, T3c | [ADR-0005](../../architecture/adr/0005-consistent-off-vps-recovery.md) supports a staged producer independently of provider policy and public/VPS gates. | Tamamlandı |
| T-005/T13 | OpenCode Developer · Terra `low` | K2a–K2b | T12 | [Target image and locked-install proof](teslim-kaydi.md#t13-locked-build-and-target-runtime) on `d7bd345` verified in combined candidate acceptance. | Tamamlandı |
| T-005/T14 | OpenCode Reviewer · Terra `medium` | K2a–K2b | T13 candidate, T18 opinion | [Cleared `d7bd345`](teslim-kaydi.md#t14-reviewer-clearance), including clean locked target build, same-commit architecture and 65/65 executable lines. | Tamamlandı |
| T-005/T15 | OpenCode Tester · Terra `low` | K2a–K2b | T14 | [PASS K2a–K2b](teslim-kaydi.md#t15-independent-acceptance) from locked target image; pre-CI approval 09:42:37Z. | Tamamlandı |
| T-005/T16 | OpenCode QA · Terra `low` | K2a–K2b | T15, applicable CI | [Local-slice QA PASS](teslim-kaydi.md#t16-qa-and-scoped-acceptance) on exact `d7bd345`. | Tamamlandı |
| T-005/T17 | Product Owner | K2a–K2b | T16 | [Scoped acceptance recorded](teslim-kaydi.md#t16-qa-and-scoped-acceptance) without accepting full T-005. | Tamamlandı |
| T-005/T18 | OpenCode Mimar · Sol `medium` | K2a–K2b | T13 candidate | [ADR-0005 and v1 compatibility cleared](teslim-kaydi.md#t18-replacement-assessment) on exact `d7bd345`. | Tamamlandı |
| T-005/T19 | OpenCode Developer · Terra `low` | K2a–K2b delivery | T17 | [PR #60](https://github.com/yildizib/codomain/pull/60) merged with verified exact build; [#58 closed and cleanup verified](teslim-kaydi.md#t19-manifest-publishing-and-closure). | Tamamlandı |
| T-005/T20 | OpenCode Mimar · Sol `medium` | Partial K3/K4 | T12 | ADR-0005 permits an independent private DB-to-storage reference gate; [#59](https://github.com/yildizib/codomain/issues/59) scoped for local synthetic proof. | Tamamlandı |
| T-005/T21 | OpenCode Developer · Terra `low` | K3a–K4a | T20 | [Exact `d542c40` candidate](teslim-kaydi.md#t21-k4a-regression-candidate) validated in combined local acceptance. | Tamamlandı |
| T-005/T22 | OpenCode Reviewer · Terra `medium` | K3a–K4a | T21 candidate, T26 opinion | [Cleared exact `d542c40`](teslim-kaydi.md#t22-final-review-clearance), including K4a evidence and same-candidate Mimar opinion. | Tamamlandı |
| T-005/T23 | OpenCode Tester · Terra `low` | K3a–K4a | T22 | [PASS K3a–K4a](teslim-kaydi.md#t23-independent-reference-acceptance) on exact `d542c40`; pre-CI approval 10:26:17Z. | Tamamlandı |
| T-005/T24 | OpenCode QA · Terra `low` | K3a–K4a | T23, applicable CI | [QA PASS](teslim-kaydi.md#t24-qa-and-t25-scoped-acceptance) on exact `d542c40`. | Tamamlandı |
| T-005/T25 | Product Owner | K3a–K4a | T24 | [Scoped local acceptance](teslim-kaydi.md#t24-qa-and-t25-scoped-acceptance) recorded; full T-005 remains open. | Tamamlandı |
| T-005/T26 | OpenCode Mimar · Sol `medium` | K3a–K4a | Fixed T21 candidate | [ADR-0005 confirmed](teslim-kaydi.md#t26-k4a-regression-assessment) on exact `d542c40`; only scoped regression tests changed. | Tamamlandı |
| T-005/T28 | OpenCode Developer · Terra `low` | K3a–K4a delivery | T25 | Publish #59 to current `develop` with an exact combined build; verify merge, issue closure, and scoped cleanup. | Sürüyor |

### Worker drain — #63

| ID | Owner | Criteria | Depends on | Completion | Status |
|---|---|---|---|---|---|
| T-005/T27 | Mimar · Sol `medium` | Partial K2 planning | T12 | [Worker-only boundary](plan.md#scan-worker-drain-63) selected under ADR-0005. | Tamamlandı |
| T-005/T29 | Developer · Sol `high` | K2c–K2e | T27 | [`e4e595e` replacement](teslim-kaydi.md#t29-failed-cleanup-replacement) in `.worktrees/t-005-worker-drain`, branch `fix/drain-scan-worker-63`; owner reproduced and corrected the failed-cleanup exit. | Entegrasyona hazır |
| T-005/T30 | Reviewer · Terra `medium` | K2c–K2e | T29 | [Clearance on `e4e595e`](teslim-kaydi.md#t30-replacement-clearance), with Mimar's same-candidate assessment. | Tamamlandı |
| T-005/T31 | Tester · Terra `low` | K2c–K2e | T30 | [Independent PASS](teslim-kaydi.md#t31-independent-worker-acceptance) on detached `e4e595e`, with DB and file readback. | Tamamlandı |
| T-005/T32 | QA · Terra `low` | K2c–K2e | T31 | [QA PASS](teslim-kaydi.md#t32-qa-and-t33-scoped-acceptance) on exact `e4e595e`. | Tamamlandı |
| T-005/T33 | Product Owner | K2c–K2e | T32 | [Scoped local acceptance](teslim-kaydi.md#t32-qa-and-t33-scoped-acceptance) granted; verify PR, merge, issue closure and eligible cleanup. | Sürüyor |

### Web HTTPS reconciliation drain — #66

| ID | Owner | Criteria | Depends on | Completion | Status |
|---|---|---|---|---|---|
| T-005/T34 | Mimar · Sol `medium` | Partial K2 | #63 | [Web reconciliation boundary](plan.md#web-https-reconciliation-drain-66) selected. | Tamamlandı |
| T-005/T35 | Developer · Sol `high` | K2f–K2g | T34 | [`1abdced` candidate and build](teslim-kaydi.md#t35-web-drain-candidate) in `.worktrees/t-005-web-https-drain`, branch `fix/drain-web-https-66`; standard `npm test` passed on the unchanged tree. | Entegrasyona hazır |
| T-005/T36 | Reviewer · Terra `medium` | K2f–K2g | T35 | [Clearance on `1abdced`](teslim-kaydi.md#t36-web-reconciliation-review), including same-candidate Mimar and standard test evidence. | Tamamlandı |
| T-005/T37 | Tester · Terra `low` | K2f–K2g | T36 | [Independent rerun PASS](teslim-kaydi.md#t37-independent-web-reconciliation-acceptance) on detached `1abdced`; raw execution and readback records retained. | Tamamlandı |
| T-005/T38 | QA · Terra `low` | K2f–K2g | T37 | [QA PASS](teslim-kaydi.md#t38-qa-and-t39-scoped-acceptance) on exact `1abdced` after reviewing the independently captured rerun. | Tamamlandı |
| T-005/T39 | Product Owner | K2f–K2g | T38 | [Scoped acceptance](teslim-kaydi.md#t38-qa-and-t39-scoped-acceptance) recorded; publication, merge and issue closeout pending. | Sürüyor |

### MCP request drain — #68

| ID | Owner | Criteria | Depends on | Completion | Status |
|---|---|---|---|---|---|
| T-005/T40 | Mimar · Sol `medium` | Partial K2 | #66 | [MCP request boundary](plan.md#mcp-request-drain-68) selected. | Tamamlandı |
| T-005/T41 | Developer · Sol `high` | K2h–K2i | T40 | [`afa1c49` replacement](teslim-kaydi.md#t41-mcp-drain-replacement) on the same branch/worktree, with PUT failure and close settlement evidence. | Entegrasyona hazır |
| T-005/T42 | Reviewer · Terra `medium` | K2h–K2i | T41 | [Clearance on `afa1c49`](teslim-kaydi.md#t42-mcp-drain-replacement-clearance) with Mimar's same-candidate assessment. | Tamamlandı |
| T-005/T43 | Tester · Terra `low` | K2h–K2i | T42 | [Independent PASS](teslim-kaydi.md#t43-independent-mcp-drain-acceptance) on detached `afa1c49` with DB/file readback. | Tamamlandı |
| T-005/T44 | QA · Terra `low` | K2h–K2i | T43 | [QA PASS](teslim-kaydi.md#t44-qa-and-t45-scoped-acceptance) on exact `afa1c49`. | Tamamlandı |
| T-005/T45 | Product Owner | K2h–K2i | T44 | [Scoped acceptance](teslim-kaydi.md#t44-qa-and-t45-scoped-acceptance) granted; publication, merge and issue closure pending. | Sürüyor |

### Dashboard request drain — #70

| ID | Owner | Criteria | Depends on | Completion | Status |
|---|---|---|---|---|---|
| T-005/T46 | Mimar · Sol `medium` | Partial K2 | #68 | [Dashboard request boundary](plan.md#dashboard-request-drain-70) selected. | Tamamlandı |
| T-005/T47 | Developer · Sol `high` | K2j | T46 | [`ebbd1c1` candidate and build](teslim-kaydi.md#t47-dashboard-drain-candidate) in `.worktrees/t-005-dashboard-drain`, branch `fix/drain-dashboard-requests-70`. | Entegrasyona hazır |
| T-005/T48 | Reviewer · Terra `medium` | K2j | T47 | [Clearance on `ebbd1c1`](teslim-kaydi.md#t48-dashboard-drain-clearance) with Mimar's same-candidate ADR-0005 assessment. | Tamamlandı |
| T-005/T49 | Tester · Terra `low` | K2j | T48 | [Independent PASS](teslim-kaydi.md#t49-independent-dashboard-drain-acceptance) on detached `ebbd1c1` with durable readback. | Tamamlandı |
| T-005/T50 | QA · Terra `low` | K2j | T49 | [QA PASS](teslim-kaydi.md#t50-qa-and-t51-scoped-acceptance) on exact `ebbd1c1`. | Tamamlandı |
| T-005/T51 | Product Owner | K2j | T50 | [Scoped acceptance](teslim-kaydi.md#t50-qa-and-t51-scoped-acceptance) granted; publication, merge and issue closeout pending. | Sürüyor |

## Reopened tasks

- T-005/T41–T42 · `7b8cfaf`: an unexpected failure during admitted upload work can lead to a successful process exit; asynchronous MCP server close settlement also needs evidence.

- T-005/T37–T38 · `1abdced`: QA could not access the raw execution and readback evidence. T37 reran and captured both sets of checks on the unchanged candidate, PASS at 11:48:16 UTC; QA reassessment assigned.

- T-005/T29–T30 · `b7c88a3`: failure of admitted cleanup during shutdown can be logged while the process still exits successfully. K2e requires an unsuccessful drain to be distinguishable from a clean exit.

- T-005/T21, T22, T26 · `bc895ef` held for valid large manifest coverage, strict UTF-8, finite reclaimable lease metadata, and a database-enforced read-only consistent snapshot. Recheck corrected exact candidate.
- T-005/T21, T22 · `fae7da6` held for direct regression evidence on missing durable operation/job links and state-pair mismatch; code and 96/106 executable-line proof passed review.

- T-005/T13, T14, T18 · `114a3dd`: Mimar found that filename representation and uniqueness are not assured. Reviewer released the worktree and additionally requires exact-candidate logs and reproducible executable-line coverage evidence. Await replacement.

- T-005/T3a–T3c · `584c065` passed build, lint, format, 14 focused cases, 24 regression passes and 127/127 targeted executable lines. [Review](review-584c065.md) and [independent test](test-584c065.md) preserve that evidence. Reopened to test against `develop` after PR #29.
