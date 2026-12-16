# F-062 — Timed clean-VPS recovery

Use a disposable, clean VPS and controlled accounts, sites and credentials. Production ingress, real NFS, and external services require owner authorization and are tracked under [#162](https://github.com/yildizib/codomain/issues/162). This procedure records the measured recovery evidence for T14.02. The targets are **RPO ≤ 24 hours** and **RTO ≤ 8 hours**.

## Establish the source evidence

1. Publish a fixture site whose current content has a recorded hash and UTC write time. Create a draft link, a preview link, a credential, and a disposable account or site that can be deleted. Record IDs and outcomes without retaining secret values in the report.
2. Take and verify a recovery point. Record its ID, completion time, image digests and schema fingerprint. Make a controlled committed content change after the point and record its UTC write time. Revoke the credential and links, apply the planned deletion and suspension, and verify the independent witness protects those changes before simulating loss. Use a deliberately interrupted external delivery to establish the non-replay check.
3. Record the simulated incident time in UTC. Keep the backup, current ledger, independent witness, required application key versions and configured external endpoints available. Prepare a separate release environment and Caddyfile matching the archive. Verify that the clean VPS has no pre-existing target resources; use the occupied-target backup and rollback procedure if it does.

## Recover and verify

1. Start the recovery clock at the incident declaration. Provision the standard runtime and protected mounts, stage the chosen point and load the isolated project with [`restore.sh`](../../../deployment/production/README.md#full-recovery-staging). Capture start/end times and command evidence for inspection, staging, database import, content checks, and identity reconciliation. Confirm Redis did not inherit sessions.
2. Use the [cutover procedure](../../../deployment/production/README.md#cutover-and-switch-back) to verify representative delivery with ingress closed. Exercise the previous-project backup and switch-back path separately on a disposable occupied target. Preserve its backup and prior volumes until acceptance.
3. With owner approval, admit the disposable recovery environment. Confirm the known published content through HTTPS, successful fresh sign-in and a representative read-only MCP request. Confirm revoked credentials, deleted content, old draft/preview links and old login challenges stay unavailable. Verify the known repeatable work resumes and the interrupted external delivery was not repeated.
4. Record the first instant at which all representative checks pass. Preserve the cutover and rollback audit, resource cleanup, CI candidate SHA, and test evidence. Stop the disposable ingress before cleanup.

## Record the outcome

- **Recovery point:** selected ID, completed-at UTC timestamp, schema and image digests.
- **Measured RPO:** elapsed time between the newest verified recovered write and the last acknowledged source write before the incident. List the deliberately lost writes and any remaining uncertainty. Do not substitute backup file age for confirmed data loss.
- **Measured RTO:** elapsed time from incident declaration to verified service and representative content. Include provisioning, verification and switch-over, and record which stages dominated.
- **Result:** pass or fail against each target; access, delivery, audit and rollback evidence; known timing limitations and any follow-up on #162.

The local command `node scripts/verification-run.ts --docker -- bash scripts/verify-restore-runtime.sh` rehearses clean recovery using disposable containers and local doubles for NFS and external services. Its timing starts after the fixture backup is ready and is not a production RPO or RTO measurement.
