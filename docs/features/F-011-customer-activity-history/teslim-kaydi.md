# Delivery record · F-011

**Item:** Customer activity history · **Phase:** 3 · **Status:** Sürüyor · [Issue #40](https://github.com/yildizib/codomain/issues/40)
**Product Owner:** primary agent · [Main task](../../TASKS.md#phase-3) · [Scope](plan.md) · [Tasks](tasks.md)

| Criterion | Expected result | Evidence and candidate | Result |
| --- | --- | --- | --- |
| K1 | Agree history retention and capture entity transitions atomically with state changes. | Pending | UNKNOWN |
| K2 | Record authenticated MCP connections and actions with resource, time, source and outcome. | Pending | UNKNOWN |
| K3 | Serve only the account's activity while retaining deletion history and excluding secrets. | Pending | UNKNOWN |
| K4 | Compare two accounts, a deletion and a failed action and inspect history for exposed secrets. | Pending | UNKNOWN |

## Current handoff

2026-12-04 · Planned for Phase 3. Progress: 0 / 7 leaf tasks complete. Next: Developer takes F-011/T1 once the listed prerequisites are satisfied. PO confirms activity and state-history retention periods before retention logic. No candidate, task branch, worktree, PR or delivery evidence has been assigned.

2026-12-05 · Progress: 1 / 10 leaf tasks complete. Prerequisites integrated. The Product Owner accepted the typed, account-private activity feed and preservation of existing history without automatic expiry. Developer owns T1–T4 on `codex/feature/customer-activity-40` at `.worktrees/f-011` from `c1e0774a6cdc706cbc3e7552ac3a2c4171f02297`, after [ADR-0012](../../architecture/adr/0012-account-private-activity-history.md).

2026-12-05 · Progress: 5 / 10 leaf tasks complete. Developer verified the additive migration, privacy, authenticated MCP observations, replay and paged account view. The integrated candidate proceeds to Reviewer and Architect before independent acceptance.

2026-12-05 · Progress after reopening: 3 / 10 leaf tasks complete. Reviewer and Architect found that `c28a1805c9bf68c8caa33cc046be5ec0b067dd54` showed a definitive MCP publication failure as worker activity. Developer owns the exact-source correction and action attribution regression before re-review.

2026-12-05 · Progress after correcting source and resource attribution: 5 / 10 leaf tasks complete. The Developer verified distinct publish, rollback and failed-apply results by executing the MCP flow and inspecting the owned dashboard. The correction returns to Reviewer and Architect before independent acceptance.

## Developer evidence

Build, lint, format and whitespace checks passed. Exact-source package tests with task-local bounded Node test concurrency passed 33 cases and skipped the opt-in real ClamAV case. The changed executable line map covered 388/415 lines (93.49%). The ordinary parallel process reached the host's PostgreSQL shared-memory limit during fixture startup. The bounded run used the same package tests without changing the source runner or host settings.

Local PostgreSQL and MCP tests confirmed that existing activity survives migration, a denied read omits foreign identifiers, removal replay and observation failure preserve the original response, rolled-back state leaves no ghost history, and owned pagination includes deterministic same-time ordering. Active and inactive account views passed.

The corrected source passed build, lint, format and the bounded 33-pass regression suite with the same optional ClamAV skip. Combined changed-line mapping measured 416/441 (94.33%). The loopback MCP and HTTP transfer fixtures verified exact action and source labels, proved resource references and unchanged success response when an observation insert failed.

## Final acceptance

| Required record | Status |
| --- | --- |
| Architecture decision and candidate assessment | Pending |
| Accepted commit and criterion results | Pending |
| Independent Tester and Reviewer reports | Pending |
| Product Owner decision, rationale and closure | Pending |
