# Delivery record · T-005

**Item:** Offsite backup and restore · **Phase:** 1 · **Status:** Engelli · [Issue #30](https://github.com/yildizib/codomain/issues/30)
**Product Owner:** primary agent · [Main task](../../TASKS-prev1.md#phase-1) · [Scope](plan-prev1.md) · [Tasks](tasks-prev1.md)

| Criterion | Expected result | Evidence and candidate | Result |
| --- | --- | --- | --- |
| K1 | Agree the backup destination, retention, data-loss window and recovery time with the PO. | T1a architecture is approved. T1b operating policy awaits agreement. | UNKNOWN |
| K2 | Quiesce writes and cleanup, drain active writers and encrypt a common database, files and TLS snapshot with a manifest. | T2 awaits the operating policy and F-006 acceptance. | UNKNOWN |
| K3 | Restore on a clean host using independently recoverable credentials and validate references before opening traffic. | [Tester](test-584c065.md) passed the independent staged verifier on `584c065`. Clean-host restore and reference validation remain open. | UNKNOWN |
| K4 | Recover live content and pending work from offsite storage and reject a restore with a mismatched file. | [Tester](test-584c065.md) passed staged missing-file and digest mismatch cases on `584c065`. Offsite restore with live content and pending work remains open. | UNKNOWN |

## Current handoff

2026-12-12 · T50 QA PASS and T51 scoped PO acceptance on `ebbd1c1`. Developer assigned publication to `develop`. Dashboard slice: 4 / 6 leaf tasks complete; integration and closeout remain. No PR.

### T50 QA and T51 scoped acceptance

**Accepted K2j for [#70](https://github.com/yildizib/codomain/issues/70)** on `ebbd1c1e1cd5f50da07e659821bb6b5ed97ed069` / tree `33d3a9dfb702859b4362f936528e06db07bfc532`. [T48 Reviewer and Mimar](#t48-dashboard-drain-clearance), [T49 independent acceptance](#t49-independent-dashboard-drain-acceptance) at 13:35:28 UTC and T50 QA PASS agree on this candidate. [T47 locked build, lint and format](#t47-dashboard-drain-candidate) passed with 87 standard tests and two opt-in skips. Application CI N/A. Independent lifecycle proof ran on host Node 26; Developer matched host and cached Alpine Node 22 build outputs. The fresh network-disabled Dockerfile build failed, so production runtime, release image and backup checkpoint are not established.

2026-12-12 · T49 independent K2j PASS on `ebbd1c1` at 13:35:28 UTC. T50 QA assigned. Dashboard slice: 3 / 6 leaf tasks complete. No PR.

### T49 independent dashboard drain acceptance

Tester reproduced the locked build in a clean detached worktree at `ebbd1c1` / tree `33d3a9dfb702859b4362f936528e06db07bfc532`. Compiled Web on disposable PostgreSQL 17.12 returned 201 for a connected mutation and kept a disconnected admitted mutation alive until completion, before settings and DB teardown. Late write-capable GET and POST returned 503. A separate database connection verified the resulting active rows and dashboard history, and that the rejected verification had not mutated state. The combined #66 regression run passed four cases. Tester ran on Node 26.8.2/npm 11.19.1; this run is local lifecycle evidence, not a Node 22 production run. Fixtures were released and no application workflow is tracked.

2026-12-12 · T48 cleared `ebbd1c1`; T49 independent Tester assigned on clean detached `.worktrees/t-005-dashboard-drain-test`. Dashboard slice: 2 / 6 leaf tasks complete. No PR.

### T48 dashboard drain clearance

Reviewer cleared exact `ebbd1c1` / tree `33d3a9dfb702859b4362f936528e06db07bfc532`. Mimar confirmed the T46 process-local admission and handler-settlement boundary under ADR-0005, preservation of the periodic HTTPS drain, and the read-only health exception. Handler settlement is independent of the client response subscription. No blocker was identified; independent durable readback and QA remain pending, and no fresh production image was verified.

2026-12-12 · T47 candidate `ebbd1c1` verified and released to T48 Reviewer and Mimar. Dashboard slice: 1 / 6 leaf tasks complete; development ready for integration. No PR.

### T47 dashboard drain candidate

`ebbd1c1e1cd5f50da07e659821bb6b5ed97ed069` / tree `33d3a9dfb702859b4362f936528e06db07bfc532`. Developer reports that connected allocation retained HTTP 201 and disconnected admitted allocation and history persisted. Late POST and write-capable GET received 503, and handler work settled before settings and database teardown. Six focused tests passed, including all three #66 reconciliation cases; standard `npm test` passed 87 with two opt-in skips. Locked build, lint and format passed, and 28/28 changed executable lines were covered. All 76 existing Alpine runtime build artifacts matched the host. A fresh network-disabled Dockerfile build failed at `npm ci` with a DNS lookup error; no release image was produced.

2026-12-12 · [#70](https://github.com/yildizib/codomain/issues/70): T46 architecture complete; T47 assigned at #69 merge `c0883fe` in `.worktrees/t-005-dashboard-drain`. Dashboard slice: 1 / 6 leaf tasks complete. Next output is a fixed candidate and build evidence for K2j.

2026-12-12 · T44 QA PASS and T45 scoped PO acceptance on `afa1c49`. Developer assigned publication to `develop`. MCP slice: 4 / 6 leaf tasks complete; integration and closeout remain. No PR.

### T44 QA and T45 scoped acceptance

**Accepted K2h–K2i for [#68](https://github.com/yildizib/codomain/issues/68)** on `afa1c496cb7b5c0819ab3b5984bf06c51569b8a7` / tree `86698616aac030c018770a2ddda616c8f57a0073`. [T42 Reviewer and Mimar](#t42-mcp-drain-replacement-clearance), [T43 independent acceptance](#t43-independent-mcp-drain-acceptance) at 12:55 UTC and T44 QA PASS agree on this candidate. [T41 build and checks](#t41-mcp-drain-replacement) passed, with 84 baseline tests and two opt-in skips. Application CI N/A. QA recorded five moderate dependency notices from the independent install; no investigation was performed. Local evidence establishes admission, client-response compatibility and settlement of admitted work, including failure reporting. Production shutdown timing, a fresh release image and a full checkpoint are still unverified.

2026-12-12 · T43 passed K2h–K2i on `afa1c49` at 12:55 UTC. T44 QA assigned. MCP slice: 3 / 6 leaf tasks complete, with T41 integration evidence pending. No PR.

### T43 independent MCP drain acceptance

Tester verified and built `afa1c49` / tree `86698616aac030c018770a2ddda616c8f57a0073` in a clean detached worktree. Original focused set passed 18/18, independently instrumented compiled-process cases passed 16/16, with retained run logs and separate DB/file observations on disposable PostgreSQL 17.12. **K2h PASS:** no admission after shutdown, admitted connected and disconnected work, and delayed or rejected server close settled before dependent teardown. **K2i PASS:** completed, interrupted and dependency-failed PUTs had the expected client response, process result and durable file/DB outcome, including exercised PostgreSQL write failures. The candidate tracks no application workflow and `develop` and `main` are unprotected; Tester reported mandatory CI N/A. Fixtures were released. This establishes a local MCP shutdown boundary, not production stop timing or a full-stack checkpoint.

2026-12-12 · T42 cleared `afa1c49`; T43 assigned on `.worktrees/t-005-mcp-request-drain-test`, clean and detached. MCP slice: 2 / 6 leaf tasks complete. No PR.

### T42 MCP drain replacement clearance

Reviewer cleared `afa1c49` / tree `86698616aac030c018770a2ddda616c8f57a0073` for K2h–K2i. Both previous findings were addressed: unexpected upload dependency errors are reflected in drain status without changing client responses, and a single per-server close is tracked through connect and close settlement. Mimar confirmed local ADR-0005 compatibility and preserved dependency lifetime. The independent Tester and QA still need to verify the exact candidate.

2026-12-12 · Substantive T42 re-review found both prior blockers addressed on `afa1c49`. Mimar confirmed compatibility with ADR-0005, including upload outcomes, close settlement and the unchanged client response contract. Opinion relayed to Reviewer for final clearance; the exact detached Tester worktree is ready.

2026-12-12 · T41 replacement `afa1c49` pinned and released to T42 review and Mimar. Independent acceptance remains pending. No PR.

### T41 MCP drain replacement

`afa1c496cb7b5c0819ab3b5984bf06c51569b8a7` / tree `86698616aac030c018770a2ddda616c8f57a0073`. Developer reports 18 focused passes, including 16 compiled MCP cases: slot and audit failures in PostgreSQL and a simulated unlink failure produced exit 1 with unchanged client responses, verified by separate DB/file readback. Response- and shutdown-triggered closes settled before dependency teardown; cases include a rejected close and disconnect during connect. Six selected cases failed on `7b8cfaf` and passed on the replacement. Standard `npm test` passed 84, with two opt-in skips; build, lint and format passed. Source-mapped coverage is 57/63 changed entries against `7b8cfaf`, 97/107 against the #68 base. Existing Alpine locked build matched all 74 host artifacts. Fresh image, production shutdown timing and checkpoint acceptance remain outside this evidence.

2026-12-12 · T42 blocked `7b8cfaf` on K2i. Reviewer and Mimar released the worktree without source edits; T41 reassigned on the same candidate and branch, with three PO records remaining separate. No independent acceptance or PR.

### T42 MCP drain review finding

The Reviewer found that an unexpected file, slot or success-audit failure during an admitted PUT can be converted into an HTTP error while the tracked callback appears to complete successfully. Preserve the existing client response and distinguish an ordinary interrupted upload from an unsuccessful drain. Also verify that a server's asynchronous close remains accounted for through settlement, including rejection. Existing fixtures cover handled interruption and propagated callback rejection but do not establish these outcomes for the reviewed paths.

Mimar confirmed K2h admission and callback settlement, and identified audit-write and temporary-file cleanup errors that can disappear from drain accounting. Preserve existing HTTP responses and best-effort audit behavior outside the affected path. Track each server close through settlement without broad controller changes. Test actual audit-write failure, unexpected PUT dependency failure and delayed or rejected server close; ordinary interruption remains handled only if required bookkeeping and cleanup succeed.

2026-12-12 · T41 candidate `7b8cfaf` verified and released to T42 review and Mimar. MCP slice: 1 / 6 leaf tasks complete; development ready for integration. No PR.

### T41 MCP drain candidate

`7b8cfaf5ef412a1ebd7c8b4ef73ae34747537218` / tree `34c7d7447203731eeef44548281c207da985007a`. Developer reports locked build, lint and format PASS, seven compiled MCP focused passes, and standard `npm test` with 75 passes and two opt-in skips. The cases cover connected batch responses, closed admission, admitted work that outlives the client response, authentication and initialization activity, and separate DB/file readback for completed and interrupted uploads. Callback rejection exited unsuccessfully; the handled interrupted transfer recorded its failure audit and exited cleanly. Coverage is 55/59 changed executable entries (93.22%); the four uncovered entries are in the health handler. Existing Node 22 Alpine locked build matched all 74 host artifact hashes; a fresh Dockerfile image timed out at `npm ci` and was not verified. No independent acceptance or production stop claim yet.

2026-12-12 · [#68](https://github.com/yildizib/codomain/issues/68): T40 architecture complete; T41 assigned at #67 merge `fdb22c7` in `.worktrees/t-005-mcp-request-drain`. MCP slice: 1 / 6 leaf tasks complete. Next output is a fixed candidate and build evidence for K2h–K2i.

2026-12-12 · T38 QA PASS and T39 scoped PO acceptance for `1abdced`. Developer assigned publication to `develop`; no PR yet. Web slice: 4 / 6 leaf tasks complete; integration and closeout pending.

### T38 QA and T39 scoped acceptance

**Accepted K2f–K2g for [#66](https://github.com/yildizib/codomain/issues/66)** on `1abdced26aa2ebf872ba7cb6d74f149fb2acdc5f` / tree `c704a071808e8eabe6ee4359dab7bd95e43a3f67`. T38 cleared the earlier evidence gap by reviewing the captured T37 rerun with pre-CI PASS at 11:48:16 UTC. [T36 Reviewer and Mimar](#t36-web-reconciliation-review) cleared the same candidate. [T35 build and checks](#t35-web-drain-candidate) include locked build, lint and formatting, 22/22 changed executable lines, and an ordinary `npm test` pass with 68 passing tests and two opt-in skips. Application CI N/A. The result establishes local Web reconciliation shutdown and restart recovery. It does not establish a fresh production image, production stop timing, public deployment or an ADR-0005 checkpoint.

2026-12-12 · T37 reran K2f–K2g on exact `1abdced`, PASS at 11:48:16 UTC. Both three-case runs, candidate provenance, independent `psql` and disk-hash observations and fixture teardown were captured. T38 QA reassessment assigned. The revised pre-CI approval supersedes 11:43:51 UTC.

2026-12-12 · T38 QA UNKNOWN on `1abdced` because the T37 execution and readback evidence was not accessible; only the instrumented test source was found. T37 is recovering the raw logs or rerunning the missing checks on the unchanged candidate. The prior PASS was reported by Tester; QA and PO acceptance remain open.

2026-12-12 · T37 passed K2f–K2g on `1abdced` at 11:43:51 UTC. T38 QA assigned. Web slice: 3 / 6 leaf tasks complete, with T35 integration evidence pending. No PR.

### T37 independent Web reconciliation acceptance

Tester built exact `1abdced` / tree `c704a071808e8eabe6ee4359dab7bd95e43a3f67` and passed the three normal Web scenarios and an independently instrumented copy on disposable PostgreSQL 17.12, OpenSSL 3.5.9 and a controlled local Caddy-compatible fixture. **K2f PASS:** holding the admitted reload beyond the timer interval produced only one pass and one reload, with required dependencies open; clean exit followed verification and commit. Separate `psql` and file hashes confirmed the state change and selected bundle; idle and disabled cases admitted no final pass. **K2g PASS:** failed reload exited 1; the staged operation remained durable even though disk selection had changed. Restart reconciled it and preserved the committed bundle; the running process also retried as expected. Tester verified no tracked workflow, branch protection or ruleset requiring CI. No public Caddy, deployment or backup checkpoint evidence.

2026-12-12 · T36 cleared `1abdced`; T37 independent Tester assigned on clean detached `.worktrees/t-005-web-https-drain-test`. Web slice: 2 / 6 leaf tasks complete. No PR.

### T36 Web reconciliation review

Reviewer cleared exact `1abdced` / tree `c704a071808e8eabe6ee4359dab7bd95e43a3f67` for K2f–K2g after review of the Web timer, shutdown ordering, durable retry and deterministic fixture. The same-candidate Mimar assessment found ADR-0005 and ADR-0017 compatibility. Standard `npm test` exited 0 with 68 passes and two optional skips. Independent acceptance and QA remain pending.

2026-12-12 · T35 reran exact `npm test` with default concurrency on unchanged `1abdced`, Node 22.14.0, PostgreSQL 17.12 and OpenSSL 3.5.9: exit 0, 68 passed, two opt-in skips. The earlier failed run remains recorded; PostgreSQL shared-memory exhaustion and LibreSSL option incompatibility were observed, while the earlier purchase fixture's `pg_ctl` failure was not conclusively explained. T36 final clearance requested on the same candidate.

2026-12-12 · Mimar confirmed `1abdced` fits ADR-0005 and ADR-0017: the admitted pass settles disk selection, Caddy reload, applicable TLS verification, DB transition and lock release before dependencies close. A failed pass remains durably retryable. The opinion was sent to T36; the standard test-command check remains open.

2026-12-12 · Reviewer found no blocking code defect on `1abdced`. Requested standard `npm test` evidence: the prior default invocation failed, and the successful all-files run changed concurrency. T35 is verifying the unchanged candidate in the supported environment; T36 clearance and independent acceptance remain pending.

2026-12-12 · T35 candidate `1abdced` verified and released to T36 review and Mimar. Web slice: 1 / 6 leaf tasks complete; development ready for integration. No PR.

### T35 Web drain candidate

`1abdced26aa2ebf872ba7cb6d74f149fb2acdc5f` / tree `c704a071808e8eabe6ee4359dab7bd95e43a3f67`. Developer reports three focused compiled-process passes with PostgreSQL and a controlled local Caddy dependency. An admitted pass held listeners and its advisory lock through completion; failed reload exited 1, retained a retry row and recovered on restart. Idle and disabled shutdown started no final pass; normal running retries continued. The suite reproduced early DB close and exit 0 on the prior base. Locked build, lint and formatting passed; the complete test file set passed with concurrency limited to two and Homebrew OpenSSL 3 (68 passed, two optional skips) after an unsuccessful initial run in the default environment. Developer reports 22/22 changed executable lines covered. All 74 output hashes matched between the host and cached Node 22 Alpine base; no fresh production image or independent acceptance yet.

2026-12-12 · [#66](https://github.com/yildizib/codomain/issues/66): T34 architecture complete; T35 assigned at #65 merge `f287741` in `.worktrees/t-005-web-https-drain`. Web slice: 1 / 6 leaf tasks complete. Next output is a fixed candidate and build evidence for K2f–K2g.

2026-12-12 · T32 QA PASS and T33 scoped PO acceptance for `e4e595e`. Publication handed to Developer for a non-closing PR with exact head/build and candidate equivalence. Worker slice: 4 / 6 leaf tasks complete; integration and closeout remain. No PR yet.

### T32 QA and T33 scoped acceptance

**Accepted K2c–K2e for [#63](https://github.com/yildizib/codomain/issues/63)** on `e4e595e2d27d78c9a3cacf40c1bc40438fd1392e` / tree `20ab7e3602942f7f543aa5464b048ac82cc0ea3b`. [T30 Reviewer and Mimar](#t30-replacement-clearance), [T31 independent acceptance](#t31-independent-worker-acceptance), and T32 QA PASS agree on that candidate. [T29 replacement](#t29-failed-cleanup-replacement) supplies locked build, lint, format, 65 baseline passes/two opt-in skips and changed executable line coverage. Application CI N/A. QA confirmed that file removal can precede failed bookkeeping, and readback plus restart establish recoverability. A Worker-only drain does not establish a backup checkpoint or a production container stop budget. Target build feasibility does not establish a fresh release image.

2026-12-12 · T31 passed K2c–K2e on `e4e595e` at 11:02:43 UTC. T32 QA assigned. Worker slice: 3 / 6 leaf tasks complete, with T29 integration evidence pending. No PR.

### T31 independent Worker acceptance

The Tester independently built `e4e595e` and ran six normal-process scenarios twice on disposable migrated PostgreSQL 17.12 with synthetic files, including a separately instrumented run. **K2c PASS:** admitted cleanup settled without further cleanup or claim; restart completed the queued upload. **K2d PASS:** admitted claim, scan and in-flight renewal settled before database close; the next upload completed once after restart and artifact and file hash readback agreed. **K2e PASS:** failed admitted cleanup exited 1 without a new claim. The orphan had been removed but DB bookkeeping remained unchecked until restart. Forced interruption supplied no clean-close evidence; restart recovered the lease and stale-owner writes were rejected. No tracked application CI workflow or CI-only criteria. The isolated fixture was released. An initial locked install ran in the root worktree by mistake and may have refreshed ignored `node_modules`; the accepted build and tests ran in the detached worktree. This evidence does not establish production stop timing or a full-stack checkpoint.

2026-12-12 · T30 cleared `e4e595e`; T31 independent Tester assigned on clean detached `.worktrees/t-005-worker-drain-test`. Worker slice: 2 / 6 leaf tasks complete, with T29 integration evidence pending. No PR.

### T30 replacement clearance

Reviewer cleared `e4e595e` for K2c–K2e after Mimar confirmed the same tree fits ADR-0005 and preserves lease fencing. The former failed-cleanup exit finding is resolved. Filesystem removal may precede a failed cleanup bookkeeping update; independent DB and file readback must establish durable state. Process status is not evidence of a backup checkpoint.

2026-12-12 · T29 replacement `e4e595e` verified and released to T30 review with Mimar. Independent acceptance remains pending. No PR.

### T29 failed-cleanup replacement

`e4e595e2d27d78c9a3cacf40c1bc40438fd1392e` / tree `20ab7e3602942f7f543aa5464b048ac82cc0ea3b`. Developer reproduced exit 0 on `b7c88a3`; the replacement exits 1 when admitted cleanup rejects after shutdown. Readback showed no next admission, a rolled-back cleanup marker and intact queued upload. Normal restart retried cleanup and completed the upload once with matching hashes. The same error during normal operation still allowed the upload to complete. Locked build, lint and format passed; 9 focused passes, 65 full-suite passes and two opt-in skips; 10/10 changed executable Worker lines covered. Matching host and existing Node 22 Alpine runtime build hashes support target feasibility; no fresh Dockerfile build was performed. Durable operation outcomes are verified by readback, not inferred from exit status.

2026-12-12 · T30 blocked `b7c88a3` on K2e. T29 reassigned on the same branch and worktree at that candidate. The Reviewer and Mimar released the worktree without source changes; two PO record edits remain. Independent acceptance remains pending.

### T30 failed-cleanup review

The Reviewer found that if shutdown is observed during admitted reconciliation and reconciliation then rejects, `worker.ts` logs and suppresses the error, allowing an exit with status 0. The operator cannot distinguish this from a clean drain. Preserve a visible unsuccessful outcome and test the case during shutdown with deterministic synchronization, separate DB/file readback and proof of recoverability. No additional defect was established in lease fencing or renewal ordering by the Reviewer.

Mimar confirmed ADR-0005 compatibility for admission, ordering and unchanged fencing, and noted that a zero exit alone cannot prove a successful drain. PO retained the Reviewer’s K2e requirement: make a failed admitted cleanup visible as an unsuccessful Worker shutdown while preserving normal running behavior. No ADR change is required; even a clean Worker exit does not authorize whole-stack capture.

2026-12-12 · [#63](https://github.com/yildizib/codomain/issues/63): T29 candidate `b7c88a3` verified and released; T30 review with Mimar assigned. Worker slice: 1 / 6 leaf tasks complete, one ready for integration. No PR or Worker drain acceptance yet.

### T29 Worker drain candidate

`b7c88a3af86c8b868063a55e01cf938b6946eedd`, tree `e1ed596f86ba8c38f519809910f17fd4eda0e9ac`, based on #59 merge `7193725`. Developer reports locked build, lint, format, 7 focused passes and 63 full-suite passes (two opt-in skips). Four normal Worker process cases on isolated PostgreSQL covered admission after SIGTERM, durable scan completion, in-flight renewal, restart and failed/interrupted drains. Both new shutdown regressions failed on the unpatched base and passed on the candidate. Developer recorded coverage for 6/6 changed executable Worker lines. The Worker build matched between host and an existing Node 22 Alpine runtime image; this evidence does not include a fresh Dockerfile build or independent acceptance. A Worker drain alone does not make the stack ready for a backup checkpoint.

2026-12-12 · [#63](https://github.com/yildizib/codomain/issues/63): T27 planning complete; T29 reassigned to Sol `high` on `fix/drain-scan-worker-63` at base `c83ce7d`. The first Developer stopped before implementation. PO verified no source or test changes, only the three inherited plan, task and delivery records, and only Serena language-server processes in the worktree. Worker slice: 1 / 6 leaf tasks complete. Next: implement K2c–K2e and produce a fixed candidate with build evidence. No Worker drain acceptance or PR yet.

2026-12-12 · T24 QA PASS and scoped T25 PO acceptance for exact `d542c40`. T28 assigned to publish against current `develop`; no PR yet. Full T-005 progress 21 / 31 leaf tasks in this delivery register; capture planning continues separately.

### T24 QA and T25 scoped acceptance

**Accepted K3a/K4a for #59 only**, `d542c404272cd2ff487eba8b03e3254f34734861` / tree `6f205272b6aef60f82f8a1f0f6fc62677d71ab07`. Same-candidate [Mimar](#t26-k4a-regression-assessment), [Reviewer](#t22-final-review-clearance) and [Tester](#t23-independent-reference-acceptance), plus T24 QA PASS. Locked checks, 51 baseline passes/two opt-in skips and 96/106 changed executable statement entries reviewed; applicable application CI N/A. The gate detects missing/mismatched referenced bytes in a private static local stage even when its inventory passes. QA notes before/after evidence covers selected tables, lease data and file paths/content, not every transient operation or filesystem metadata. Test execution used host CLIs whose bytes matched the target image. No production capture, remote storage or clean-VPS restore acceptance.

2026-12-12 · T23 passed K3a/K4a on exact `d542c40` at 10:26:17Z. No tracked workflow on candidate or required status checks on `develop`; no CI-only criteria. T24 QA assigned. Full T-005 progress 18 / 30 leaf tasks complete; #59 open, no PR.

### T23 independent reference acceptance

`d542c404272cd2ff487eba8b03e3254f34734861` / tree `6f205272b6aef60f82f8a1f0f6fc62677d71ab07`. Clean independent locked build; all three host CLI hashes matched the T21 Node 22 image. Acceptance ran using the host-built executables, not inside that image. **K3a PASS:** migrated disposable PostgreSQL with Pending/Pending, Scanning/Processing and finite lease, and two non-current sealed artifacts; verifier succeeded and separate row/lease and file snapshots matched. **K4a PASS:** staged verifier accepted a consistent inventory missing a DB-required file; reference verifier rejected it without mutation. Same-size change, disk/DB manifest mismatch, missing non-current artifact, unsafe reference and mismatched job/operation state each failed with sanitized output and unchanged pre/post snapshots. Initial socket-path startup failure was preserved; retry succeeded and disposable PostgreSQL was stopped. Pre-CI approval 2026-12-12 10:26:17Z. No real recovery, production or provider evidence.

2026-12-12 · T23 first Tester verified `d542c40` / tree and Node 22 image startup only; subsequently released with K3a/K4a UNKNOWN and no concrete environment failure. PO confirmed the worktree had no uncommitted inputs (only ignored Serena data), no outstanding worktree process and the image still available. Same clean detached worktree reassigned; executable identity and independent CLI/DB scenarios remain due. Full T-005 progress 17 / 30; no acceptance or PR.

2026-12-12 · T22 cleared exact `d542c40`; T23 assigned in clean `.worktrees/t-005-restore-references-test`. Full T-005 progress 17 / 30 leaf tasks complete; #59 open.

### T22 final review clearance

`d542c404272cd2ff487eba8b03e3254f34734861`: Reviewer verified the three named tests covering four missing-link/state failures and their no-mutation checks, lint/format/locked build, 51 baseline PASS with two opt-in skips, 96/106 changed executable lines, unchanged Node 22 image inputs and same executable hash, and [Mimar's same-candidate opinion](#t26-k4a-regression-assessment). No blocker to independent testing.

2026-12-12 · T26 confirmed ADR-0005 applicability to `d542c40`. T22 verified the named new K4a regressions and exact checks, and is incorporating the same-candidate Mimar record before final release. Tester copy now detached at `d542c40`; full T-005 progress 16 / 30.

### T26 K4a regression assessment

Mimar confirmed `d542c404272cd2ff487eba8b03e3254f34734861` / tree `6f205272b6aef60f82f8a1f0f6fc62677d71ab07`, with only `test/verify-restored-uploads.test.js` changed from the cleared `fae7da6`. ADR-0005, production code, operator contract and other verifiers are unchanged. At lines 97–183 the synthetic tests demonstrate intended rejection and unchanged selected rows, leases and files. No architectural blocker or runtime claim from static review.

2026-12-12 · `d542c40` fixed and verified at HEAD. T22 reviews the new K4a regression proof; T26 confirms exact same-architecture replacement. Full T-005 progress 15 / 30 while T26 rechecks; independent Tester not yet started.

### T21 K4a regression candidate

`d542c404272cd2ff487eba8b03e3254f34734861` / tree `6f205272b6aef60f82f8a1f0f6fc62677d71ab07`. Compared with `fae7da6`, only synthetic tests changed. New named cases reject missing Accepted operation/job and mismatched state pairs without changing restored rows, leases or payloads. Locked install, build/lint/format and focused checks passed; full 51 PASS / two opt-in skips under OpenSSL 3. Statement-entry coverage 96/106, no unmapped, awaiting independent recheck. Validated previous Node 22.14.0 image applicability against identical compiled verifier bytes. No tracker changes or push by Developer; worktree released.

2026-12-12 · T22 released `fae7da6`, independently accepted executable-line proof (96/106, no unmapped), build and T26 ADR-0005 assessment, but held K4a for critical negative tests. Developer reassigned; Tester waits. Full T-005 progress stays 16 / 30; #59 open.

### T22 critical regression evidence

`fae7da60a8a636c81d72a76dd0028159a8f800cb`: `src/verify-restored-uploads.ts:131–157` contains fail-closed checks for invalid durable links and state pairs. `test/verify-restored-uploads.test.js` did not directly verify absent operation/job links or inconsistent operation/job pairs. Add synthetic migrated-DB fixtures for these named cases, check no mutation, and return exact evidence. This review did not identify a new production source defect.

2026-12-12 · T26 cleared exact `fae7da6` against ADR-0005. T22 must incorporate this assessment and check executable line evidence before independent T23. Full T-005 progress: 16 / 30; #59 open.

### T26 replacement assessment

Mimar reviewed `fae7da60a8a636c81d72a76dd0028159a8f800cb` / tree `7d319fdc3f3d8856d76a6843f0adb0440b535608`. The bounded compact-v1 read covers supported limits; fatal UTF‑8 decoding precedes semantic comparison; database `isfinite()` rejects non-finite lease expiry; all reference queries use one enforced read-only repeatable-read transaction. See `src/verify-restored-uploads.ts:24–26,117–195,208–251`. Existing verifiers are unchanged. The static private filesystem precondition remains required; no full restore, real data or external operation verified. No remaining architectural blocker.

2026-12-12 · `fae7da6` verified at HEAD. T22 Reviewer and T26 Mimar assigned the exact replacement in the released worktree. Full T-005 progress 15 / 30 leaf tasks complete; #59 open and Tester waits.

### T21 replacement evidence

`fae7da60a8a636c81d72a76dd0028159a8f800cb` / tree `7d319fdc3f3d8856d76a6843f0adb0440b535608`. Bounded full-format manifest capacity, strict UTF-8, finite lease expiry and one database-enforced read-only repeatable-read transaction. Developer reports exact locked install, build, lint, format, focused and full checks PASS with OpenSSL 3/PG17; baseline 48 PASS / two opt-in skips. 96/106 changed executable statement-entry lines, no unmapped lines, awaiting Reviewer verification. Node 22.14.0 image `sha256:0d5ef20bbb16894cf9777d81c75ad26782d2a32e2f27cd24e73d7ae15a5ff455`; benign staged inventory passed while the reference verifier rejected the missing DB-required file. Frozen earlier candidate also passed its OpenSSL 3 rerun; the original two TLS failures are retained without inferring their root cause.

2026-12-12 · T26 blocked `bc895ef` after static assessment and released the worktree. The active T21 Developer is retaining original verification evidence and correcting the four bounded findings before delivering a new fixed version. T22 waits; progress remains 15 / 30. #59 open.

### T26 first candidate assessment

ADR-0005 separation and state/link/file coverage align. Four K3a/K4a findings hold `bc895ef`: the on-disk manifest limit may reject a supported serialized v1 payload; textual decoding must reject invalid UTF‑8 rather than replacing bytes; persisted Processing lease expiry must be finite; dependent PostgreSQL reads need one database-enforced read-only repeatable-read transaction/connection. Keep the private quiesced filesystem precondition; a PostgreSQL snapshot does not freeze external files. See `src/verify-restored-uploads.ts:92–124,132–201,206–215`. Existing staged and certificate verifiers stay unchanged. No reproduction or runtime claims from Mimar.

2026-12-12 · T21 checkpoint `bc895ef63e99a4adfb008b2671a1f00e1db8cd8d`, tree `0205d9f4d1d634b3ca232ea916124c42f9f96aea`. Clean locked install, build/lint/format, focused synthetic PostgreSQL and Node 22.14.0 Alpine image build were reported PASS. Baseline 46 pass, two certificate failures, two skips; cause not established. c8 summary 207/222 mapped lines does not establish changed executable-line denominator. Developer reassigned to exact environment/coverage evidence without source edits while T26 Mimar performs independent static review. T22 waits. Full T-005 progress: 15 / 30 leaf tasks complete; #59 open.

2026-12-12 · #58 is closed; T19 integration and cleanup verified. Full T-005 progress: 15 / 29 leaf tasks complete. Active work is #59 T21; full operating recovery remains gated.

### T19 manifest publishing and closure

[PR #60](https://github.com/yildizib/codomain/pull/60) merged to `develop` at `f2418de5e8327c33354dfd98ec4d69763bdc013d`. Validated PR head `26b56f85fca4dde34384cd5554b461d3f7972ddb` and merge share tree `3517773b64db35943a75cca9b9cfb3e32867e291`; production inputs and compiled build hashes match the accepted `d7bd345` candidate. Exact head locked build, Node 22.14.0 Alpine image and offline smoke, host install/build/lint/format, 19 focused and 47 baseline passes with two optional skips. [#58 closure](https://github.com/yildizib/codomain/issues/58#issuecomment-7649479830) and [cleanup](https://github.com/yildizib/codomain/issues/58#issuecomment-7649517583) verified. Local/remote `feature/staged-backup-manifest-58` and worktrees `.worktrees/t-005-manifest`, `.worktrees/t-005-manifest-build` and `.worktrees/t-005-manifest-test` were removed after evidence was retained outside them.

2026-12-12 · T21 reassigned after the first Developer returned without a candidate, tests or a specific technical blocker. Verified no writer process remained and the only uncommitted files at `f2418de` were the retained PO `plan.md`, `tasks.md` and `teslim-kaydi.md`. Same worktree and scope; begin with the read-only database and file-reference path. K3a/K4a remain unverified.

2026-12-12 · T20 Mimar confirmed the separate post-restore reference gate and no new ADR. PO accepted local K3a/K4a. [#59](https://github.com/yildizib/codomain/issues/59) Developer T21 starts on current `develop` `f2418de` in `.worktrees/t-005-restore-references`. #58 PR #60 has merged; the existing T19 closure proceeds separately. No real data, capture, restore, provider or ingress work is part of #59.

2026-12-12 · T16 QA PASS, T17 local acceptance recorded and T19 assigned to publish #58. Full T-005 progress 13 / 23 leaf tasks complete. No PR yet; full K2 and other offsite criteria remain open.

### T16 QA and scoped acceptance

**QA PASS and PO acceptance for K2a–K2b on `d7bd345b8f9e2386e558d69d6c5652297891f09f`.** QA verified the [Mimar](#t18-replacement-assessment), [Reviewer](#t14-reviewer-clearance) and [independent Tester](#t15-independent-acceptance) on the same source, locked target build, 65/65 changed executable lines, 47 baseline passes and two optional skips. Mandatory application CI N/A. The producer emits a deterministic v1 inventory the existing verifier can consume; failed inventory or competing publication cannot replace an existing manifest. This accepts only [#58](https://github.com/yildizib/codomain/issues/58) local static staging. It does not accept consistency of live capture, offsite encryption and storage, restore or public ingress. No new architecture constraint; ADR-0005 remains.

2026-12-12 · T15 PASS for K2a–K2b, detached test worktree released. No tracked app CI workflow at `d7bd345`, `develop` not protected and no required status rule; mandatory CI N/A. T16 assigned. Full T-005 progress: 10 / 22 leaf tasks complete; #58 open, no PR.

### T15 independent acceptance

Pre-CI approval 2026-12-12 09:42:37Z · `d7bd345b8f9e2386e558d69d6c5652297891f09f` / tree `3599dd5a29b5d546b8a15d8b2d3badec51f5ab7c`, exact Node 22.14.0 image from T13. Non-root synthetic fixtures with networking disabled. **K2a PASS:** equivalent trees generated byte-identical v1 inventories with all roles; payload digests unchanged, old verifier accepted initial inventory and rejected changed payload. **K2b PASS:** invalid stage/dump/entry cases yielded no manifest; existing bytes preserved. Five same-target races each produced one successful verified manifest; separate valid targets both succeeded concurrently. No staged recovery or offsite proof claimed.

2026-12-12 · T14 cleared exact `d7bd345`; T15 assigned in clean detached `.worktrees/t-005-manifest-test`. Full T-005 progress: 9 / 22 leaf tasks complete. #58 remains open, no PR. QA follows independent criterion evidence and applicable CI disposition.

### T14 Reviewer clearance

`d7bd345b8f9e2386e558d69d6c5652297891f09f`: Reviewer confirmed T18's ADR-0005 assessment, changed executable-line coverage (65/65, line entry), exact checks (19 focused PASS, 47 baseline PASS, two opt-in skips), clean locked Docker build and Node 22.14.0 Alpine smoke. No blocker to independent test. Dependency audit notes are not introduced by this change; the optional end-to-end filename fixture was retained as a recommendation. Independent K2a–K2b acceptance still pending.

2026-12-12 · T13 supplied exact locked-build evidence for `d7bd345` and released `.worktrees/t-005-manifest-build`. T14 is confirming the previously missing environment evidence; independent Tester remains queued in `.worktrees/t-005-manifest-test`. Full T-005 progress stays 8 / 22; #58 open.

### T13 locked build and target runtime

Clean dedicated worktree, exact `d7bd345` / tree `3599dd5`. Uncached Dockerfile build passed, including `npm ci`, full build and production pruning. Local image `sha256:c0de241a9cb62e9c4b3ec7c58e9b17ae6f39c4b844812184eea4700087bc860c` is Node 22.14.0, Linux arm64, Alpine 3.21.3. Its network-disabled smoke as the `node` user produced and verified a synthetic manifest. First Docker invocation was rejected by the local builder's option parser; corrected run succeeded. Full baseline was previously run on the host; this smoke is not the independent K2a–K2b suite.

2026-12-12 · T14 confirmed code and ABI-independent v1 checks on `d7bd345`, T18's opinion, and 65/65 executable lines (exact 100%, not branch coverage). Review remains open for locked install and Node 22.14.0 Alpine target runtime evidence. Developer reassigned in `.worktrees/t-005-manifest-build`, detached at the same commit; no source fix requested and independent Tester remains blocked on review. Full T-005 progress: 8 / 22.

2026-12-12 · T18 architecture cleared replacement `d7bd345`; T14 still owns exact coverage evidence and independent decision. Full T-005 progress: 8 / 22 leaf tasks complete; #58 open.

### T18 replacement assessment

`d7bd345b8f9e2386e558d69d6c5652297891f09f`, tree `3599dd5a29b5d546b8a15d8b2d3badec51f5ab7c`: Mimar confirms lossless name validation and role/path uniqueness before publication (`src/backup-manifest-path.ts:3–25`, `src/create-backup-manifest.ts:15–34,59–78`). ADR-0005 static staging, atomic no-replace and existing v1 verifier remain intact. Prior filename-fidelity blocker resolved for this candidate. No runtime results claimed by Mimar; worktree released.

2026-12-12 · Replacement `d7bd345` verified at HEAD; T13 integration-ready with detailed exact-candidate checks. T14 Reviewer and T18 Mimar reactivated on the released branch/worktree, with independent Tester waiting. Full T-005 progress: 7 / 22 leaf tasks complete; #58 open.

### T13 replacement candidate

`d7bd345b8f9e2386e558d69d6c5652297891f09f` / tree `3599dd5a29b5d546b8a15d8b2d3badec51f5ab7c`. Developer reports lossless v1 name validation before path use, and role/path uniqueness before publication. Exact build, lint and format PASS; focused 19 PASS, full 47 PASS and 2 optional skips (OpenSSL 3). AST statement-entry/source-map calculation 65/65, Reviewer to verify denominator. No new `npm ci`; unchanged lockfile and existing install reused. Detailed command and coverage evidence retained locally for Reviewer/QA. Existing verifier unchanged.

2026-12-12 · Reviewer released `114a3dd` and recorded missing detailed command logs and executable-line coverage. Mimar's filename-fidelity finding is confirmed as the release blocker. Same Developer reassigned T13 in `.worktrees/t-005-manifest`; preserve the first candidate and report replacement identity, detailed checks, and coverage mapping. Next: new Mimar and Reviewer confirmation before independent Tester. Full T-005 progress remains 7 / 22; #58 open.

2026-12-12 · Mimar T18 blocked K2a–K2b on `114a3dd`: the producer does not ensure lossless representation and unique v1 keys for staged filenames before publishing. No runtime reproduction was attempted. T13 is reopened, but Reviewer has the worktree read-only; await release before Developer changes it. Keep ADR-0005 and the verifier behavior. Full T-005 progress: 7 / 22 leaf tasks complete; #58 open.

2026-12-12 · #58 progress: fixed source `114a3dd51a5a9c83999e840ccf4fbe149c5da95c`, build/lint/format passed. T13 is integration-ready; T14 and T18 are reviewing exact source in the released `.worktrees/t-005-manifest` on `feature/staged-backup-manifest-58`. Full T-005 progress: 7 / 22 leaf tasks complete. No PR yet; Tester waits for review clearance.

2026-12-12 · Mimar T12 completed on `5943ccb`. Local staged producer approved under [#58](https://github.com/yildizib/codomain/issues/58) using ADR-0005, K2a–K2b in the plan. Current progress: 7 / 21 leaf tasks complete; T13 assigned to Developer in `.worktrees/t-005-manifest` on `feature/staged-backup-manifest-58`. #30 remains closed as staged-verifier history. Full T-005 still waits on operating policy, authorized recovery environment and external publication evidence.

2026-12-05 · Progress: 4 / 13 leaf tasks complete. `584c065a520d7ccb1ffd3fa59b3966721e3c7176` on `codex/feature/offsite-recovery-30` in `.worktrees/t-005` passed [T3b review](review-584c065.md) and [T3c independent test](test-584c065.md). [Draft PR #31](https://github.com/yildizib/codomain/pull/31) targets `develop` at that exact head. Issue #30 is open. Uncommitted records are `docs/TASKS.md` and the T-005 plan, tasks, delivery, review and test documents. The Developer removed the released, reproducible test snapshot and preserved the report and harness. Full backup and restore await the T1b operating policy, an authorized environment and F-006 acceptance. Resume by obtaining the T1b decisions and verifying [F-006's external K4 gate](https://github.com/yildizib/codomain/pull/29) before assigning T2.

2026-12-05 · The user requested fresh testing of [PR #31](https://github.com/yildizib/codomain/pull/31) after PR #29 merged, then authorized staged-verifier merge, issue #30 closure and cleanup. Progress on the new base is 1 / 15 while T3a–T3c are reopened. Developer `t005_validator` owns integration in `.worktrees/t-005`. The previous staged-verifier proof remains linked above. Next: pin the integrated candidate, then independently review and test it before scoped acceptance. Full backup and restore still await the operating policy and an authorized recovery environment.

2026-12-05 · Progress after staged integration: 6 / 15 leaf tasks complete. PR #31 merged into `develop` at `97c58bc4843405cddd968f935efde60b0fa3dd70` on reviewed and tested head `490f266deb6e9565b4145cd7d0deecab540e76cb`. Issue #30 is closed. The task worktree and its local and remote branch were removed after archiving. T1b and the authorized recovery environment remain pending for full T-005. [Closure and cleanup record](https://github.com/yildizib/codomain/issues/30#issuecomment-7433426137).

## Developer evidence

### T13 Developer delivery

2026-12-12 · `114a3dd51a5a9c83999e840ccf4fbe149c5da95c`, tree `1c2782ac2445befb98cae411649c2425c2dab322`. Fixed commit: build, lint and format PASS. Identical precommit tree: producer/verifier 17 PASS; full baseline under Homebrew OpenSSL 3 45 PASS, two opt-in skips. The system TLS tool run failed two certificate tests; rerun passed. c8 reports 93/93 mapped lines and 31/36 branches, but no independent executable-line denominator yet. Developer released the worktree. Only staged manifest production, tests and operator docs changed; no actual backup capture, storage or restore proof.

### T18 candidate assessment

2026-12-12 · `114a3dd` · Mimar: ADR-0005 stage boundary and ordinary atomic no-replace publication align. V1 filename fidelity fails static review: the inventory must represent an entry losslessly and have one row per role/path key, otherwise producer success cannot imply verifier acceptance. Correct validation before publication; preserve the existing verifier format and CLI. No new ADR or scope change.

For `584c065a520d7ccb1ffd3fa59b3966721e3c7176`, the Developer reported `npm run build`, `npm run lint` including unused checks, and `npm run format:check` PASS. `node --test test/verify-backup.test.js` passed 14 cases. `npm test` passed 24 tests with the optional existing ClamAV test skipped. Targeted c8 measured 127 of 127 executable lines and 84.74% branches in the staged verifier. See the [CLI contract](staged-verifier.md).

## Final acceptance

| Required record | Status |
| --- | --- |
| Architecture decision and candidate assessment | The Architect confirmed compatibility with ADR-0005 on `490f266`. [Delivery evidence](https://github.com/yildizib/codomain/issues/30#issuecomment-7433426137). |
| Accepted commit and criterion results | Staged verifier accepted at `490f266deb6e9565b4145cd7d0deecab540e76cb`. Full T-005 K1–K4 remain UNKNOWN. |
| Independent Tester and Reviewer reports | [Integrated review and test evidence](https://github.com/yildizib/codomain/issues/30#issuecomment-7433426137) covers `490f266`. Earlier evidence remains in the [Tester](test-584c065.md) and [Reviewer](review-584c065.md) records. |
| Repository CI | PR #31 had no mandatory application CI for staged integration. T8 remains gated on full integrated Tester PASS. |
| Product Owner decision, rationale and closure | Accepted the staged verifier after candidate review, build and independent tests. PR #31 merged, issue #30 closed and its worktree and branches were removed. Full acceptance remains open. |
