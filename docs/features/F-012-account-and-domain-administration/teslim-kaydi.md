# Delivery record · F-012

**Item:** Account and domain administration · **Phase:** 3 · **Status:** Accepted for develop integration · [Issue #42](https://github.com/yildizib/codomain/issues/42)
**Product Owner:** primary agent · [Main task](../../TASKS-prev1.md#phase-3) · [Scope](plan-prev1.md) · [Tasks](tasks-prev1.md)

| Criterion | Expected result | Evidence and candidate | Result |
| --- | --- | --- | --- |
| K1 | Define disk accounting and hostname reuse with the PO and aggregate per-account usage. | Exact decimal independent counts, deduplication, retained content and populated migration on `8b9e952`. | PASS |
| K2 | Deliver privileged account and domain activation controls with attributed history. | Active administrator and denial paths; before/after independent actor/source/time and preserved publication on account transition. | PASS |
| K3 | Deliver domain deactivation and removal for owners through dashboard and MCP. | All four owner paths, independent state, target offline, sibling bytes and TLS unchanged, selected version and canonical history preserved. | PASS |
| K4 | Verify domain-type counts, retained versions, disk usage, access boundaries and deletion history. | Both owners' terminal reservation, replacement allocation, private history and corrected activity regression passed. | PASS |

## Current handoff

2026-12-04 · Planned for Phase 3. Progress: 0 / 7 leaf tasks complete. Next: Developer takes F-012/T1 once the listed prerequisites are satisfied. PO defines included disk usage and when a removed hostname becomes available again. No candidate, task branch, worktree, PR or delivery evidence has been assigned.

2026-12-10 · Progress: 0 / 10 leaf tasks complete. Prerequisites integrated. The Product Owner accepted recorded content byte accounting, terminal hostname reservation, explicitly provisioned Super Admin, and scoped owner/admin transitions. Architect records ADR-0013 on `codex/feature/account-domain-administration-42` in `.worktrees/f-012`, based on `675f744429566988d47edb4c1b803263d3ecd130`.

2026-12-10 · Progress: 1 / 10 leaf tasks complete. [ADR-0013](../../architecture/adr/0013-account-domain-administration.md) is accepted. Developer `f012_developer` owns T1–T4 on the assigned worktree. Next: scoped implementation and integrated candidate.

2026-12-10 · Progress: 4 / 10 leaf tasks complete. Developer reports local migration, admin/owner routes, exact accounting and live/TLS sibling checks passed. Integration build, package and changed-line coverage are being finalized. Reviewer and Tester prepared their independent checklists in parallel.

2026-12-10 · Progress: 4 / 10 leaf tasks complete. Build and package checks passed. Developer identified additional required rollback and reserved-name/quota assertions before freezing the candidate.

2026-12-10 · Progress: 5 / 10 leaf tasks complete. Developer reports the forced history-write failure left state and histories unchanged, and removed hostname reservation and replacement allocation passed. Full package and coverage refreshed; candidate proceeds to exact review.

2026-12-10 · Progress after reopening: 3 / 10 leaf tasks complete. The Architect found a cross-ADR activity gap on `53013d2545089c29230035b290a5dda55f33a404`. The Developer must preserve existing atomic transitions and record known authenticated domain-change replay and denial outcomes with safe typed fields. [Open issue finding](https://github.com/yildizib/codomain/issues/42#issuecomment-7583936057).

2026-12-10 · Progress after corrective implementation: 5 / 10 leaf tasks complete. Developer reports replay, denial and failure outcomes from dashboard and MCP, projected ownership, malformed exclusion and forced observation-write failure passed. The refreshed integrated package is ready for re-review; the issue finding stays open until verification.

2026-12-10 · Progress: 9 / 10 leaf tasks complete. Reviewer, Architect and independent Testers accepted exact `8b9e952bc577a029f243b9e65bac7343b3dcbad7`. The earlier activity finding is closed with [independent evidence](https://github.com/yildizib/codomain/issues/42#issuecomment-7584165835). Application CI is inapplicable. Developer owns integration and scoped cleanup.

2026-12-10 · Progress: 10 / 10 leaf tasks complete. [PR #43](https://github.com/yildizib/codomain/pull/43) merged into develop at `f0c39e45fd2081c92d70efc7874f7b586b2734e5` with the same tree as accepted `81cef163`. Issue #42 closed and task-only worktree and branch refs removed; [verified archive and cleanup record](https://github.com/yildizib/codomain/issues/42#issuecomment-7584260957).

## Developer evidence

Build, lint, format, and the sequential package run passed (34 tests, zero failures, one opt-in real ClamAV skip). c8 mapping covered 215/222 changed executable lines. Local PostgreSQL migration and app fixtures exercised default customer role, exact recorded byte accounting beyond JS safe integers, artifact deduplication, retained records, admin and owner routes, same-origin and role/session guards, actor history, live/TLS permission and sibling state. No external deployment was attempted.

Corrected activity source: build, lint and format passed. Sequential package 34 PASS, 0 failed, one opt-in ClamAV skip. Combined changed executable line map 251/253 (99.21%). Actual dashboard and MCP outcome cases include one canonical transition, scoped replay, omitted denied resource and preserved result on observation failure.

## Final acceptance

| Required record | Status |
| --- | --- |
| Architecture decision and candidate assessment | Exact `8b9e952` conforms to [ADR-0013](../../architecture/adr/0013-account-domain-administration.md) and ADR-0012. Account/domain rules reside in shared administration service; HTTP handlers retain request/rendering responsibility. |
| Accepted commit and criterion results | Tested source `8b9e952bc577a029f243b9e65bac7343b3dcbad7`. K1–K4 PASS. |
| Independent Tester and Reviewer reports | [Exact-source acceptance evidence](https://github.com/yildizib/codomain/issues/42#issuecomment-7584176862); [earlier finding and verified correction](https://github.com/yildizib/codomain/issues/42#issuecomment-7584165835). Independent full suite 34 PASS, one opt-in real ClamAV skip. |
| Repository CI | Inapplicable. No tracked application workflow or required develop rule. |
| Product Owner decision, rationale and closure | Accepted based on exact independent accounting, actor/history, role/ownership, sibling availability, terminal reservation and prior activity regression. [Integration and cleanup record](https://github.com/yildizib/codomain/issues/42). |
