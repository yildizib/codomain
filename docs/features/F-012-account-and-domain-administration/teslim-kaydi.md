# Delivery record · F-012

**Item:** Account and domain administration · **Phase:** 3 · **Status:** Sürüyor · [Issue #42](https://github.com/yildizib/codomain/issues/42)
**Product Owner:** primary agent · [Main task](../../TASKS.md#phase-3) · [Scope](plan.md) · [Tasks](tasks.md)

| Criterion | Expected result | Evidence and candidate | Result |
| --- | --- | --- | --- |
| K1 | Define disk accounting and hostname reuse with the PO and aggregate per-account usage. | Pending | UNKNOWN |
| K2 | Deliver privileged account and domain activation controls with attributed history. | Pending | UNKNOWN |
| K3 | Deliver domain deactivation and removal for owners through dashboard and MCP. | Pending | UNKNOWN |
| K4 | Verify domain-type counts, retained versions, disk usage, access boundaries and deletion history. | Pending | UNKNOWN |

## Current handoff

2026-12-04 · Planned for Phase 3. Progress: 0 / 7 leaf tasks complete. Next: Developer takes F-012/T1 once the listed prerequisites are satisfied. PO defines included disk usage and when a removed hostname becomes available again. No candidate, task branch, worktree, PR or delivery evidence has been assigned.

2026-12-10 · Progress: 0 / 10 leaf tasks complete. Prerequisites integrated. The Product Owner accepted recorded content byte accounting, terminal hostname reservation, explicitly provisioned Super Admin, and scoped owner/admin transitions. Architect records ADR-0013 on `codex/feature/account-domain-administration-42` in `.worktrees/f-012`, based on `675f744429566988d47edb4c1b803263d3ecd130`.

2026-12-10 · Progress: 1 / 10 leaf tasks complete. [ADR-0013](../../architecture/adr/0013-account-domain-administration.md) is accepted. Developer `f012_developer` owns T1–T4 on the assigned worktree. Next: scoped implementation and integrated candidate.

2026-12-10 · Progress: 4 / 10 leaf tasks complete. Developer reports local migration, admin/owner routes, exact accounting and live/TLS sibling checks passed. Integration build, package and changed-line coverage are being finalized. Reviewer and Tester prepared their independent checklists in parallel.

2026-12-10 · Progress: 4 / 10 leaf tasks complete. Build and package checks passed. Developer identified additional required rollback and reserved-name/quota assertions before freezing the candidate.

2026-12-10 · Progress: 5 / 10 leaf tasks complete. Developer reports the forced history-write failure left state and histories unchanged, and removed hostname reservation and replacement allocation passed. Full package and coverage refreshed; candidate proceeds to exact review.

## Developer evidence

Build, lint, format, and the sequential package run passed (34 tests, zero failures, one opt-in real ClamAV skip). c8 mapping covered 215/222 changed executable lines. Local PostgreSQL migration and app fixtures exercised default customer role, exact recorded byte accounting beyond JS safe integers, artifact deduplication, retained records, admin and owner routes, same-origin and role/session guards, actor history, live/TLS permission and sibling state. No external deployment was attempted.

## Final acceptance

| Required record | Status |
| --- | --- |
| Architecture decision and candidate assessment | Pending |
| Accepted commit and criterion results | Pending |
| Independent Tester and Reviewer reports | Pending |
| Product Owner decision, rationale and closure | Pending |
