# F-071 — Build and run the release on the server

[Checklist](tasks.md) · [Delivery record](delivery-record.md) · [#202](https://github.com/yildizib/codomain/issues/202)

On 2026-12-29 the owner decided that no container images are published. The server fetches the code, builds the images from the Docker files and runs them. This replaces the published images and digests from [F-060](../F-060-controlled-deployment/plan.md).

1. Build the five Codomain images from one full commit, using only committed files. Tag and label them with that commit and never rebuild a finished image.
2. Select a release with one setting, `CODOMAIN_RELEASE`. Never pull a Codomain image.
3. Before any change, require every image of the candidate release and, for an upgrade, of the active release.
4. Record the commit in each recovery point, so a clean server can build the same release.
5. Remove the image publishing workflow.
6. Rehearse deployment, rollback, recovery and the MCP journey, and measure the cost of a build.

Production deployment is F-066. Real infrastructure is [#162](https://github.com/yildizib/codomain/issues/162).
