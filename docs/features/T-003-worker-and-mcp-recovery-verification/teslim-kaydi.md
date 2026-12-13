# Delivery record · T-003

**Item:** Worker and MCP recovery verification · **Phase:** 5 · **Status:** Tamamlandı · [Issue #55](https://github.com/yildizib/codomain/issues/55)
**Product Owner:** primary agent · [Main task](../../TASKS-prev1.md#phase-5) · [Scope](plan-prev1.md) · [Tasks](tasks-prev1.md)

| Criterion | Expected result | Evidence and candidate | Result |
| --- | --- | --- | --- |
| K1 | Prepare a fixed candidate with two MCP instances, competing workers and an accepted upload. | `fc2520a` · [Tester](#t1t4-independent-tester-assessment) | PASS |
| K2 | Resume the operation through the second MCP instance and compare its identity and state. | `fc2520a` · [Tester](#t1t4-independent-tester-assessment) | PASS |
| K3 | Interrupt a lease holder, reclaim its job and attempt stale completion. | `fc2520a` · [Tester](#t1t4-independent-tester-assessment) | PASS |
| K4 | Reconcile durable bytes, job records, versions and publication effects after restart and retry. | `fc2520a` · [Tester](#t1t4-independent-tester-assessment) | PASS |

## Current handoff

2026-12-04 · Planned for Phase 5. Progress: 0 / 6 leaf tasks complete. Next: Tester takes T-003/T1 once the listed prerequisites are satisfied. See the feature plan for the acceptance scenario. No candidate, task branch, worktree, PR or delivery evidence has been assigned.

2026-12-10 · Progress: 0 / 7 leaf tasks complete. PO deferral of actual external gates permits local T-003. Mimar read-only preplan finds existing ADRs adequate and no code change anticipated. Fixed source `fc2520a05b924d03b5eb31b8aa82f523e3394b21`, branch `codex/chore/worker-mcp-recovery-55`, `.worktrees/t-003`. Tester assigned T1–T4 joined independent local application journey; only PO docs dirty intentionally. No public ingress, real VPS or external service claim.

2026-12-10 · Initial independent local attempt: actual two MCPs use same upload identity, B transfers/finalizes and separate PG readback shows one operation/job; competing Workers. Controlled local scanner proxy failed to preserve TCP half-close and survivor returned Failed; fixture error, not confirmed source defect. [Issue checkpoint](https://github.com/yildizib/codomain/issues/55#issuecomment-7587355046). Tester preserves prior evidence, corrects only fixture and reruns fresh DB on same source.

2026-12-10 · **User-requested pause. Progress 3 / 7 leaf tasks complete.** Exact source `fc2520a05b924d03b5eb31b8aa82f523e3394b21`, tree `d56a3aff6b0828a292da438c5c4f7226b4204a0a`. Tester reports corrected local joined journey PASS observations: same upload identity A/B, genuine ClamAV, interrupted Worker/natural lease expiry and survivor, stale documented completion false, separate PG one operation/job/artifact/version/Online publication, matching quarantine/sealed/preview/live bytes, owner dashboard approval and repeat application. App and PostgreSQL restart then MCP B replay same version, trusted local Caddy HTTPS 200/live SHA match. These observations completed before pause; final independent criterion report, Reviewer/Architect exact assessment, PO acceptance and metadata-only integration remain pending. Evidence `/private/tmp/codomain-t003-tester-evidence/{journey.log,continue.log,restart.log,first-fixture-incomplete.log}` and harnesses. Tester halted, no test process running; task-owned `codomain-t003-independent-{caddy,app,db,clam}` containers stopped, isolated network/three volumes/containers/test TLS fixture retained for resumption. Source unchanged; PO docs uncommitted in `.worktrees/t-003`, branch `codex/chore/worker-mcp-recovery-55`; root develop clean, F004 preserved. #55 open; #49 and #53 external gates deferred. **Resume only after explicit instruction.** First revalidate exact worktree and evidence, obtain final Tester report without repeating completed local work unnecessarily, then continue independent review/acceptance. No actual external verification or final release acceptance claimed.

2026-12-12 · PO resumed with user authorization. Progress: 3 / 9 leaf tasks complete. Verified exact candidate and tree in `.worktrees/t-003`, retained log paths and open #55; no PR for the task branch. The prior handoff records the former Tester stopped; no T-003 process was visible at resumption. T4 evidence reconciliation and T8 architectural assessment may proceed independently; formal Tester gate follows Reviewer clearance, then applicable CI and QA T9 precede PO acceptance. Quality profile: `docs/quality-profile.md` in the main worktree.

2026-12-12 · Preliminary Tester evidence (Terra, requested `low`; effort not independently verified): K1–K4 UNKNOWN for `fc2520a`. Historical logs show the local sequence, but those harnesses copied ignored `build/` and `node_modules/` without recorded provenance. The restart script proves readback, not the actual restart action. Preview recovery was a separate continuation after a 200-versus-201 fixture assertion. Keep historical evidence private; its directory contains private TLS keys. Tester confirmed release. Progress: 0 / 10 leaf tasks complete after reopening and adding exact-candidate Developer build T10. Next: T10 and T8, then T5, then independent rerun on traceable inputs with restart actions recorded.

2026-12-12 · Progress: 1 / 10 leaf tasks complete. T8 is complete; T10 is completing isolated baseline and production-runtime checks. [Issue #55](https://github.com/yildizib/codomain/issues/55) remains open. Renamed the unpublished issue branch to `chore/worker-mcp-recovery-55` in `.worktrees/t-003` per the repository Git flow; candidate and tracked worktree changes were preserved. No PR yet. After local acceptance, prepare the issue-linked PR to `develop` for human review and merge. Confirm merge and criteria before issue closure, then clean only eligible task-owned branches/worktrees and keep accepted evidence accessible.

2026-12-12 · Progress: 2 / 10 leaf tasks complete. T10 finished for the same candidate and verified production image; T5 Reviewer is next. User explicitly authorized PO to merge the issue PR after the PR build and acceptance gates pass, then have Developer close #55 and clean scoped local/remote branches and worktrees. This supersedes the earlier human-merge handoff for this delegated workflow. No PR yet.

2026-12-12 · Progress: 3 / 10 leaf tasks complete. T5 cleared exact `fc2520a` for the formal independent rerun; T1–T4 assigned in sequence to Tester in clean `.worktrees/t-003-test`, branch `chore/independent-recovery-test-55`. Verify the production artifact identity, prove actual restart events, and record independent persistent readbacks. #55 open; no PR yet.

2026-12-12 · Publication preparation: confirmed upstream `develop` still points to `fc2520a`; scoped HTTPS with the existing GitHub CLI credential can read the upstream without changing the configured SSH remote. The repository is public. T7 must include sanitized evidence summaries and scoped T-003 changes only. The issue worktree also contains existing uncommitted F-016 records; preserve them and do not force-remove that worktree. Prefer a clean publication worktree if needed.

2026-12-12 · Progress: 7 / 10 leaf tasks complete. Independent Tester pre-CI approval at 08:55:23Z on exact `fc2520a`: K1–K4 PASS. Mandatory app CI N/A per T8; no criterion is CI-only. QA T9 assigned; await QA result before PO acceptance. #55 remains open; no PR.

2026-12-12 · Progress: 9 / 10 leaf tasks complete. QA PASS and PO local acceptance on exact `fc2520a`; T7 assigned to publish only the acceptance metadata after a successful exact PR-head build and diff, link and publication safety checks. #55 is open until merge and verified closure.

2026-12-12 · Progress: 10 / 10 leaf tasks complete. [PR #56](https://github.com/yildizib/codomain/pull/56) merged to `develop`; [#55](https://github.com/yildizib/codomain/issues/55) closed after verification. [Eligible cleanup and preservation](#t7-merge-and-cleanup) recorded. No remaining steps within local T-003 scope.

## Final acceptance

| Required record | Status |
| --- | --- |
| Architecture decision and candidate assessment | [Mimar: uyumlu](#t8-candidate-architecture-assessment) with ADR-0001–0004. This verification introduces no new class design or architecture decision. |
| Accepted commit and criterion results | `fc2520a05b924d03b5eb31b8aa82f523e3394b21`; local K1, K2, K3, K4 PASS. T10 build and baseline passed with the stated opt-in skips. Mandatory app CI N/A. |
| Independent reports on the same candidate | [Tester](#t1t4-independent-tester-assessment), [Reviewer](#t5-reviewer-assessment), [QA](#t9-qa-assessment). |
| Product Owner decision and rationale | **Local acceptance granted.** The verified production image preserved a single accepted operation, version and publication across Worker takeover, restart and replay, with independent readback and trusted local HTTPS. [Integration, issue closure and cleanup are verified](#t7-merge-and-cleanup). Real VPS and public ingress verification remain Phase 5 release gates. |

## T8 candidate architecture assessment

2026-12-12 · Mimar, Sol (requested `medium`; effort not verified) · `fc2520a05b924d03b5eb31b8aa82f523e3394b21` · **uyumlu**. ADR-0001–0004 cover the plan; no new ADR or source correction requested. Source anchors: Web/MCP/Worker entry points (`src/main.ts:1434`, `src/mcp.ts:587`, `src/worker.ts:17`); durable upload and idempotent acceptance (`src/upload-storage.ts:61`, `src/uploads.ts:94,211`); lease ownership and sealing (`src/jobs.ts:17,77,187`, `src/scan-seal.ts:150`); publication/preview and persistent Caddy-only deployment (`src/publication.ts:226`, `src/preview.ts:189`, `deploy/compose.yml`, `deploy/Caddyfile`). This is architectural review, not K1–K4 runtime acceptance. No tracked application workflow, branch protections/rules or required status contexts on `develop`/`main`; no check runs/status contexts for the fixed SHA. Repository Git flow still applies to any publication and merge.

## T10 candidate build checkpoint

2026-12-12 · Developer Terra (requested `low`; effort not verified), exact `fc2520a`: clean tracked inputs, `npm ci`, full TypeScript build, lint, format and 3 focused unit assertions passed on macOS Node 26.8.2. First report is incomplete: full test suite and Dockerfile Node 22.14.0 were not exercised. Evidence retained in harness directory `codomain-t003-candidate-fc2520a`; build manifest SHA-256 `ab752a3dc5532fff1cf43ade3c1482f66d735f27fd10426794d8b3f2f010f1c1`. Reassigned same Developer to use isolated fixtures and the production runtime; no shared service changes. Progress 1 / 10 leaf tasks complete, with Reviewer waiting on T10.

2026-12-12 · T10 closed on unchanged `fc2520a`. Full `npm test` with isolated PostgreSQL/SMTP and Homebrew OpenSSL passed: 42 pass, 0 fail, 2 opt-in skips (custom HTTPS integration and real ClamAV Worker publication). Initial LibreSSL attempt (40 pass, 2 fail, 2 skip) is retained. Production Dockerfile build passed on Node 22.14.0/Linux arm64. Local image `sha256:aee74408a7b5e2b3011e5b3a7b0ac6e63a53475dd2d5f90dfef76122358aac0c` and 68-file build manifest `ab752a3dc5532fff1cf43ade3c1482f66d735f27fd10426794d8b3f2f010f1c1` were verified by PO against the handoff. Retain the image, build worktree and full evidence through QA. The baseline does not establish independent K1–K4 acceptance.

## T5 Reviewer assessment

2026-12-12 · Reviewer Terra (requested `medium`; effort not verified) cleared exact `fc2520a05b924d03b5eb31b8aa82f523e3394b21` for independent testing. Confirmed [Mimar's same-commit view](#t8-candidate-architecture-assessment), source review of claims/ownership (`src/jobs.ts:17–132`), upload finalize retry (`src/uploads.ts:211–257`) and stable publication retry (`src/publication.ts:223–259`). T10 checks and named lease/reclaim regressions passed with two opt-in skips; documents and links checked, changed production coverage N/A. No blocker to rerun. K1–K4 runtime acceptance remains UNKNOWN until the independent traceable run with observed restart actions.

## T1–T4 independent Tester assessment

2026-12-12 08:55:23Z · Terra (requested `low`; effort not verified), exact `fc2520a05b924d03b5eb31b8aa82f523e3394b21`, tree `d56a3aff6b0828a292da438c5c4f7226b4204a0a`. Running T10 image and all 68 build files matched before and after restart, with no source overlay.

- K1: Two authenticated MCP instances and two competing Workers; independent PostgreSQL readback found one accepted operation and one job.
- K2: MCP A/B start and finalize matched; the quarantined bytes matched the upload digest.
- K3: Worker A was stopped with the lease; after natural expiry the survivor scanned and sealed the upload. Stale completion returned false; one artifact remained.
- K4: Preview, approval and replay were verified; observed app and PostgreSQL restarts preceded separate readbacks of one operation, completed job, artifact, version and publication. Replay returned the same version, and quarantine, sealed and trusted local HTTPS bytes matched.

Initial fixture attempts (missing preview configuration, TLS permissions and Caddy bind) are retained. The corrected local continuation and Caddy HTTPS retry supplied the final evidence. Local only: no real VPS, external provider or public ingress claim. Tester released the clean worktree and stopped its containers.

## T9 QA assessment

2026-12-12 · **PASS** for local T-003 K1–K4 on `fc2520a05b924d03b5eb31b8aa82f523e3394b21` (Terra; reasoning effort not independently verified). QA checked T8, T5, T10 and independent Tester evidence on the same source tree and production image, with no blockers. The corrected continuation used the same isolated database and explicitly recorded the actual app/DB restart and trusted HTTPS retry. The two baseline opt-in skips are documented; no application CI was required. This assessment does not claim a PR-head build or real external delivery.

## T7 merge and cleanup

[PR #56](https://github.com/yildizib/codomain/pull/56) merged to `develop` at 2026-12-12 09:05:14Z as `6be775cae49ff6f40f8d089214edda5f6e2aea57`. PR head `e452f5564e1e2f96a400e9edb0ce82cf660b0b1a` passed locked install, full build, lint, format, baseline 42 pass / 2 opt-in skips with OpenSSL 3, and document/link checks. PR and merge tree `44ae7bdc896c77c6b6f01a7ddf3990b3a367a76c` match. Production and build inputs are unchanged from the accepted runtime candidate `fc2520a`.

[#55 was closed](https://github.com/yildizib/codomain/issues/55) at 09:07:21Z after the [acceptance and merge verification](https://github.com/yildizib/codomain/issues/55#issuecomment-7648869048). For this merged delivery:

| Worktree or branch | Result |
|---|---|
| `.worktrees/t-003-test` and local `chore/independent-recovery-test-55` | Removed after the Tester released the worktree. |
| `.worktrees/t-003-candidate-checks` and local `codex/chore/t-003-candidate-checks` | Removed after evidence was retained outside the worktree. |
| `.worktrees/t-003/.worktrees/t-003-pr55` | Clean detached build worktree removed without force. |
| Remote `chore/worker-mcp-recovery-55` | Removed after confirming it still matched the tested PR head. |
| `.worktrees/t-003` and checked-out local `chore/worker-mcp-recovery-55` | Preserved because of uncommitted F-016 and handoff changes. |

Evidence summaries remain in this record; temporary build and test evidence outside removed worktrees was not deleted. Private fixture data was not published.
