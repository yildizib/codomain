# Delivery record · F-013

**Item:** Live quota configuration · **Phase:** 3 · **Status:** Sürüyor · [Issue #44](https://github.com/yildizib/codomain/issues/44)
**Product Owner:** primary agent · [Main task](../../TASKS.md#phase-3) · [Scope](plan.md) · [Tasks](tasks.md)

| Criterion | Expected result | Evidence and candidate | Result |
| --- | --- | --- | --- |
| K1 | Resolve reduced-quota behavior and store the setting and audit entry in one transaction. | Pending | UNKNOWN |
| K2 | Load settings at startup, subscribe to committed updates and reload on reconnection. | Pending | UNKNOWN |
| K3 | Use the shared allowance in concurrent dashboard and MCP allocations. | Pending | UNKNOWN |
| K4 | Change the quota with a disconnected instance, reconnect and race allocations at the boundary. | Pending | UNKNOWN |

## Current handoff

2026-12-04 · Planned for Phase 3. Progress: 0 / 7 leaf tasks complete. Next: Developer takes F-013/T1 once the listed prerequisites are satisfied. PO decides how a reduced allowance affects existing over-quota accounts. No candidate, task branch, worktree, PR or delivery evidence has been assigned.

2026-12-10 · Progress: 0 / 10 leaf tasks complete. Prerequisites integrated, including F-012 merge and cleanup reconciliation. Product Owner accepted non-destructive reduction and authoritative allocations with advisory startup/refresh/reconnect cache. Architect records ADR-0014 in `.worktrees/f-013` on `codex/feature/live-quota-44` from `f0c39e45fd2081c92d70efc7874f7b586b2734e5`.

2026-12-10 · Progress: 1 / 10 leaf tasks complete. [ADR-0014](../../architecture/adr/0014-live-quota-configuration.md) accepted. Developer `f013_developer` owns T1–T4 on the assigned worktree.

2026-12-10 · Progress: 5 / 10 leaf tasks complete. Developer integrated verification passed, including actual Web/MCP listener disconnect and authoritative allocation, and serialized save/allocation. Reviewer and Architect receive the exact candidate before independent acceptance.

2026-12-10 · Progress after reopening: 2 / 10 leaf tasks complete. Reviewer on `32010692606652e3ba405c765a64d1972a67089a` required combined reconnect/new-limit race and refresh-read failure recovery. [Issue finding](https://github.com/yildizib/codomain/issues/44#issuecomment-7584520819). Developer will add the targeted assertions following the Architect's same-source assessment.

2026-12-10 · Same-candidate Architect assessment also found a cache refresh generation/startup coordination deviation. Developer must ensure the new connection can publish its initial value independently of retired connection work, with clean startup failure resource handling and targeted regressions. [Architect issue finding](https://github.com/yildizib/codomain/issues/44#issuecomment-7584536734).

2026-12-10 · Progress after correction: 5 / 10 leaf tasks complete. Developer reports actual PostgreSQL read failure invalidation/recovery, startup notification waiting, old-generation refresh isolation and restored Web/MCP final-slot race. Both issue findings remain open until independent verification.

## Developer evidence

Build, lint and format passed; full sequential suite 35 passed, zero failed and one opt-in real ClamAV skipped. Targeted c8 mapped 156/167 changed executable lines (93.41%). Local PostgreSQL fixtures preserved nondefault migrated settings, tested authorized and denied saves, atomic audit and rollback, no-op and malformed submissions. Two actual Web/MCP processes reloaded after disconnect; while advisory unavailable, authoritative allocation refused at zero. Database lock wait evidence verified the queued save/allocation ordering. No external deployment.

Corrected source: full build, lint, format, 35 sequential passes and one opt-in skip. Targeted cumulative mapping 175/183 (95.63%). Actual read failure invalidated then recovered the cache; deterministic tests held notification and prior-generation callbacks to verify current connection isolation. Two real services reconnected after a limit change, raced the last slot at the new limit and produced only one success.

## Final acceptance

| Required record | Status |
| --- | --- |
| Architecture decision and candidate assessment | Pending |
| Accepted commit and criterion results | Pending |
| Independent Tester and Reviewer reports | Pending |
| Product Owner decision, rationale and closure | Pending |
