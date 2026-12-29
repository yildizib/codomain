# F-065 — Review release evidence and blockers

[Checklist](tasks.md) · [Delivery record](delivery-record.md) · [#204](https://github.com/yildizib/codomain/issues/204)

The review starts from the merged commit `92bd155`, the release candidate left by [F-064](../F-064-client-qualification/plan.md) and [F-071](../F-071-server-build/plan.md). A fix found here moves the candidate to the commit that contains it, and the affected checks run again on that commit.

1. Repeat the full checks and rehearsals on the candidate.
2. Exercise denied access, concurrency, quota, interruption and recovery on running images.
3. Audit every panel page for accessibility, both languages and mobile widths.
4. Review migrations, security, data integrity, operations, coverage and cleanup.
5. Fix the blockers, each with a test that failed first, and repeat the affected checks.
6. Keep the migrations of every module in `infrastructure/migrations/`, without changing their class names or order.
7. License Codomain under AGPL-3.0-or-later, as the owner decided on 2026-12-29: the full text in `LICENSE`, the notice in the README and the identifier in every package.
8. Record the evidence and ask the owner to accept the candidate.

Acceptance does not authorize deployment, which is F-066. Real infrastructure is [#162](https://github.com/yildizib/codomain/issues/162).
