# T-007 Encrypted offsite checkpoint

Deliver encrypted offsite checkpoint for Codomain. Applies to [release criteria](../../PLAN.md#acceptance-criteria) K8. Dependencies: F-017, F-018.

Keep the prior backup policy decisions open until the operator supplies an authorized destination. Verify all referenced data and ingress fencing in a private restore.

The [architecture decision](../../architecture/adr/0019-working-drafts-and-platform-deployment.md) and [quality profile](../../quality-profile.md) apply where relevant. A Developer supplies fixed-candidate implementation and build evidence. An independent Tester verifies the applicable criteria and errors. Reviewer and QA verify the same candidate before Product Owner acceptance.
