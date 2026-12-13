# Delivery record · F-011

**Item:** Customer activity history · **Phase:** 3 · **Status:** Accepted for develop integration · [Issue #40](https://github.com/yildizib/codomain/issues/40)
**Product Owner:** primary agent · [Main task](../../TASKS-prev1.md#phase-3) · [Scope](plan-prev1.md) · [Tasks](tasks-prev1.md)

| Criterion | Expected result | Evidence and candidate | Result |
| --- | --- | --- | --- |
| K1 | Preserve transactional state history and retained removals. | `3c95ac1`: populated migration and independently read retained removal/replay passed. | PASS |
| K2 | Record authenticated MCP connections and known action outcomes with safe source and resource attribution. | `3c95ac1`: actual MCP and HTTP outcomes, rollback/failure attribution and isolated observation failures passed. | PASS |
| K3 | Provide a paged account-private view to verified active and inactive customers. | `3c95ac1`: two-account and foreign-cursor isolation, same-time paging and no-store passed. | PASS |
| K4 | Verify deletion, failure and exclusion of private targets and secret values. | `3c95ac1`: one retained removal, separate replay, denied target omission and rendered secret checks passed. | PASS |

## Current handoff

2026-12-04 · Planned for Phase 3. Progress: 0 / 7 leaf tasks complete. Next: Developer takes F-011/T1 once the listed prerequisites are satisfied. PO confirms activity and state-history retention periods before retention logic. No candidate, task branch, worktree, PR or delivery evidence has been assigned.

2026-12-05 · Progress: 1 / 10 leaf tasks complete. Prerequisites integrated. The Product Owner accepted the typed, account-private activity feed and preservation of existing history without automatic expiry. Developer owns T1–T4 on `codex/feature/customer-activity-40` at `.worktrees/f-011` from `c1e0774a6cdc706cbc3e7552ac3a2c4171f02297`, after [ADR-0012](../../architecture/adr/0012-account-private-activity-history.md).

2026-12-05 · Progress: 5 / 10 leaf tasks complete. Developer verified the additive migration, privacy, authenticated MCP observations, replay and paged account view. The integrated candidate proceeds to Reviewer and Architect before independent acceptance.

2026-12-05 · Progress after reopening: 3 / 10 leaf tasks complete. Reviewer and Architect found that `c28a1805c9bf68c8caa33cc046be5ec0b067dd54` showed a definitive MCP publication failure as worker activity. Developer owns the exact-source correction and action attribution regression before re-review.

2026-12-05 · Progress after correcting source and resource attribution: 5 / 10 leaf tasks complete. The Developer verified distinct publish, rollback and failed-apply results by executing the MCP flow and inspecting the owned dashboard. The correction returns to Reviewer and Architect before independent acceptance.

2026-12-05 · Progress after acceptance: 9 / 10 leaf tasks complete. Reviewer, Architect and independent Tester cleared exact `3c95ac1324badb37319f5ea606cc59546f47a64f`. Independent Docker-backed PostgreSQL fixtures passed after host fixture startup limits. The Developer owns integration and scoped cleanup, with closure in [issue #40](https://github.com/yildizib/codomain/issues/40).

## Developer evidence

Build, lint, format and whitespace checks passed. Exact-source package tests with task-local bounded Node test concurrency passed 33 cases and skipped the opt-in real ClamAV case. The changed executable line map covered 388/415 lines (93.49%). The ordinary parallel process reached the host's PostgreSQL shared-memory limit during fixture startup. The bounded run used the same package tests without changing the source runner or host settings.

Local PostgreSQL and MCP tests confirmed that existing activity survives migration, a denied read omits foreign identifiers, removal replay and observation failure preserve the original response, rolled-back state leaves no ghost history, and owned pagination includes deterministic same-time ordering. Active and inactive account views passed.

The corrected source passed build, lint, format and the bounded 33-pass regression suite with the same optional ClamAV skip. Combined changed-line mapping measured 416/441 (94.33%). The loopback MCP and HTTP transfer fixtures verified exact action and source labels, proved resource references and unchanged success response when an observation insert failed.

## Final acceptance

| Required record | Status |
| --- | --- |
| Architecture decision and candidate assessment | Exact tested source `3c95ac1` conforms to [ADR-0012](../../architecture/adr/0012-account-private-activity-history.md). The controller delegates activity persistence and projection to the dedicated module. |
| Accepted commit and criterion results | Tested source `3c95ac1324badb37319f5ea606cc59546f47a64f`. K1–K4 passed. |
| Independent Tester and Reviewer reports | [Exact-source acceptance evidence](https://github.com/yildizib/codomain/issues/40#issuecomment-7434800148) records the Reviewer, Architect, Tester and Developer results and the host PostgreSQL limitation. Bounded package suite 33 PASS with one opt-in real ClamAV skip. |
| Repository CI | Inapplicable. No tracked application workflow or required develop rule. |
| Product Owner decision, rationale and closure | Accepted private owned history and nonduplicating action observations after Docker-backed independent verification. Public HTTPS remains a separate deployment track. [Integration and cleanup record](https://github.com/yildizib/codomain/issues/40). |
