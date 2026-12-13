# Delivery record · F-004

**Item:** Durable MCP uploads · **Phase:** 1 · **Status:** Tamamlandı
**Product Owner:** primary agent · [Main task](../../TASKS-prev1.md#phase-1) · [Scope](plan-prev1.md) · [Tasks](tasks-prev1.md)

| Criterion | Expected result | Evidence and candidate | Result |
| --- | --- | --- | --- |
| K1 | Authorize the target site and persist transferred bytes in private quarantine. | [Tester report](test-d667b48.md) · d667b48 | PASS |
| K2 | Finalize a durable upload and insert its operation and Worker job together. | [Tester report](test-d667b48.md) · d667b48 | PASS |
| K3 | Handle repeated and conflicting request keys including retry on another instance. | [Tester report](test-d667b48.md) · d667b48 | PASS |
| K4 | Restart with accepted work pending and verify one operation, one job and matching bytes. | [Tester report](test-d667b48.md) · d667b48 | PASS |

## Current handoff

2026-12-05 · 8 / 8 leaf tasks complete. Accepted d667b48c441df9ef841ee58d23330a9151caf91b. The Developer owns delivery via [PR 25](https://github.com/yildizib/codomain/pull/25). Preserve the dirty channel worktree pending explicit cleanup approval.

### Previous pause

2026-12-04 · Paused at the user's request. 3 / 8 leaf tasks complete. No further implementation, tests, CI polling, merges, pushes or cleanup until the user explicitly resumes. [Issue 24](https://github.com/yildizib/codomain/issues/24) and [draft PR 25](https://github.com/yildizib/codomain/pull/25) remain open. The last observed pushed PR head was fce9edc; the integration checkout has newer local work. Recheck the remote after resumption.

| Checkout | Last local revision | Preserved work |
| --- | --- | --- |
| develop | 9ce08ad | F-003 merged, including its F-002 prerequisite. |
| .worktrees/f-004 · feature/durable-uploads-24 | ce10516 | Uncommitted test/registration.test.js adds a two-instance restart test. coverage/ is an older result. The PO handoff and task register are uncommitted. |
| .worktrees/f-004-channels · feature/upload-channels-24 | b122c9f | Uncommitted test/registration.test.js contains an optional Codex app-server test; src/database.ts is modified. Temporary src/upload-storage.ts, src/uploads.ts, node_modules symlink and build outputs are preserved. |
| .worktrees/f-004-storage · feature/quarantine-storage-24 | 28b3e68 | Filesystem writer and tests delivered; clean tracked state. |

The Developer reported 5/5 on an earlier run. The unfinished restart test was interrupted and has no result. The channel Developer observed one upload_start, HTTP PUT and upload_finalize via a real Codex app-server in an isolated configuration; a repeat encountered port 25440 in use. The real Codex end-to-end run through trusted Caddy HTTPS, candidate coverage, independent Tester/Reviewer reports, architecture assessment and final acceptance remain open. Both active Developers stopped and reported their test processes stopped.

On explicit resume, first inspect the worktrees, preserved diffs and current PR head. Reconcile both partial tests without overwriting them, use isolated ports, then verify trusted local HTTPS and two-instance restart with matching persisted bytes, one operation and one pending job. The public domain and VPS are unavailable; public DNS, ACME and external ingress remain open Phase 1 evidence.

## Final acceptance

The PO accepted d667b48c441df9ef841ee58d23330a9151caf91b. K1–K4 passed. The [Tester](test-d667b48.md) verified durable bytes, current authorization, one operation and one pending job across restart, and rollback on failed job insertion. The [Reviewer](review-d667b48.md) confirmed the Architect's exact-commit assessment and measured 403/410 changed executable lines covered. The full build and five tests passed. The separate real Codex fixture passed through Caddy with a trusted local CA. Public DNS, public ACME and external VPS evidence remain open.
