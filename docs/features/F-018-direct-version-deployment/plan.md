# F-018 Version preview and direct publication

Deliver version preview and direct publication for Codomain. Applies to [release criteria](../../PLAN.md#acceptance-criteria) K3–K4. Dependencies: F-017.

Use account, credential and site transactions. Bind a forced deploy to the observed deployment revision. Use capability IDs over HTTP on the approved nested customer routes and preserve legacy link grants. Test fresh deploy, concurrent deploy, failed switch, retry, historical version selection and removal.

The [architecture decision](../../architecture/adr/0019-working-drafts-and-platform-deployment.md) and [quality profile](../../quality-profile.md) apply where relevant. A Developer supplies fixed-candidate implementation and build evidence. An independent Tester verifies the applicable criteria and errors. Reviewer and QA verify the same candidate before Product Owner acceptance.
