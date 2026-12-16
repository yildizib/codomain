# F-060 · T12.01 — Prepare controlled deployment

[Checklist](tasks.md) · [Delivery record](delivery-record.md) · [#181](https://github.com/yildizib/codomain/issues/181)

1. Build independently selectable Web, API, MCP and Worker images from the same source revision. Publish matching version and commit tags through an explicitly triggered GitHub Actions workflow. Use immutable digests as deployment inputs.
2. Define the production Compose configuration and validate target settings and mounted secrets before starting a change. Use the Worker image for the controlled TypeORM migration and keep administrative CLI commands off the network.
3. Gate an empty install on evidence that no existing release or state is present. Gate an upgrade on a verified pre-deployment backup and a reviewed, compatible previous release.
4. Rehearse readiness failure, incompatible schema and compatible rollback separately on disposable infrastructure. Keep access closed when the state of the target or rollback safety cannot be established.
5. Record local and CI evidence. Actual VPS and external-service acceptance are tracked in [#162](https://github.com/yildizib/codomain/issues/162); the first production deployment is F-066.
