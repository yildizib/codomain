# Controlled release preparation

See [F-060](../../docs/features/F-060-controlled-deployment/plan.md). This directory defines the candidate services and preflight inputs. Production deployment and opening public access require separate owner authorization.

## Release inputs

- Dispatch **Publish release images** on `develop` for a reviewed revision. Record the Web, API, MCP, Worker and scanner digests from the run summary. Use the exact digests for a release; tags identify the version and commit for lookup.
- Set `CODOMAIN_WEB_IMAGE`, `CODOMAIN_API_IMAGE`, `CODOMAIN_MCP_IMAGE`, `CODOMAIN_WORKER_IMAGE`, `CODOMAIN_SCANNER_IMAGE` and `CODOMAIN_POSTFIX_IMAGE` in the operator-managed environment file. Use the configured Postfix image for this environment.
- Configure `CODOMAIN_PANEL_ORIGIN`, `CODOMAIN_MCP_ORIGIN`, `CODOMAIN_SITE_SUFFIX`, `CODOMAIN_TERMS_VERSION`, `CODOMAIN_PRIVACY_VERSION`, `CODOMAIN_MAIL_FROM` and `CODOMAIN_SMTP_HOST`. Set the isolated `CODOMAIN_BACKEND_SUBNET` and the Caddy address within it as `CODOMAIN_TRUSTED_PROXY_IP`.
- Set `CODOMAIN_CADDY_CONFIG` to the reviewed production Caddyfile. It must handle TLS, panel/API and MCP routing, and the internal customer resolver and read-only delivery routes. The `ingress` profile controls the public Caddy ports.
- Set `CODOMAIN_DB_PASSWORD_PATH` and `CODOMAIN_IDENTITY_KEY_PATH` to protected host files that the intended container users can read. Use an environment-specific database password and 256-bit hexadecimal identity key. File-backed Compose secrets use host file ownership and permissions; do not grant world access. Keep key recovery copies independently of backups.
- Set `CODOMAIN_RECOVERY_LEDGER_DIRECTORY` and `CODOMAIN_RECOVERY_WITNESS_DIRECTORY` to separate, protected NFS destinations outside dated backups. The Worker requires both copies before marking a recovery record protected. Confirm the expected mounts, independent administration and available space separately.

## Read-only checks

Run from the repository root with a protected operator environment file:

```bash
set -o pipefail
docker compose --env-file /path/to/release.env \
  -f deployment/production/compose.yml --profile ingress --profile tools \
  config --format json | node deployment/production/check-config.mjs
```

On an already isolated target PostgreSQL stack, inspect the schema with the candidate Worker:

```bash
docker compose --env-file /path/to/release.env \
  -f deployment/production/compose.yml --profile tools \
  run --rm --no-deps migrate node apps/worker/dist/release-schema.js
```

The command reports `empty`, `pending`, `current` or `incompatible` with fingerprints of known and applied migration histories. It does not modify the target. An empty PostgreSQL schema alone does not prove a verified empty installation. A matching history alone does not prove the release is healthy; verify readiness, representative delivery and actual queue progress. Preserve the current release and a verified backup before upgrading. Unknown migration history blocks deployment; an image rollback never reverses a migration.

## Candidate rehearsal

On the disposable host, set `CODOMAIN_DEPLOYMENT_STATE` to a protected absolute directory. For an upgrade, set `CODOMAIN_VERIFY_DEPLOYMENT_BACKUP` to the absolute path of the trusted backup executable. It receives the Compose project name, previous release environment file and current database migration fingerprint. It must create and verify the target's backup and return failure if verification or independent storage fails. The rehearsal substitutes a test double for this integration; F-061 supplies the independent backup path.

```bash
bash deployment/production/deploy.sh --owner-approved install codomain-rehearsal /path/to/release.env
```

Use `upgrade` with the same project name after an accepted install. The script serializes changes for that project, verifies the previous release and target bindings, gates upgrades on backup verification, and runs migrations from the candidate Worker. It keeps ingress closed during the rehearsal. If the candidate fails readiness, it automatically restores the prior application images only if the previous Worker still recognizes the resulting migration history. A retained `candidate.env` after failure requires operator recovery; leave ingress closed and preserve the active release and backup. This rehearsal does not establish a method for keeping published sites online during a real upgrade. Verify the production ingress and upgrade continuity under [#162](https://github.com/yildizib/codomain/issues/162).

## Independent backups

Set `CODOMAIN_BACKUP_DIRECTORY` in the protected release environment to the mounted NFS destination. Its object and manifest directories are created only inside the verified mount. Give the Worker read access to verified content, the reviewed Caddyfile and the Caddy TLS volume, and write access only to the backup destination. The backup tool does not mount Redis, application encryption keys or the current security ledger.

Set `CODOMAIN_VERIFY_DEPLOYMENT_BACKUP` to the absolute path of `backup.sh` to take a full pre-upgrade backup. Set `CODOMAIN_BACKUP_FAILURE_ALERT` to the operator's absolute executable for failure alerts. It receives the project name and the redacted `backup-failed` event if the backup fails. The backup requires ingress and application writers to be stopped, checks the active schema, and uses the PostgreSQL container's native `pg_dump` and `pg_restore --list`. A private temporary file stages the database dump until the dump command succeeds; normal exit removes this file. A standalone invocation accepts the project name, release environment file, current schema fingerprint and, optionally, the ID of a verified parent for an incremental backup. Each recovery point contains a consistent database dump and a file inventory; unchanged bytes reuse previously stored compressed objects.

An explicit retention run uses the `backup` service in `compose.backup.yml` and the Worker command `node apps/worker/dist/prune-recovery-points.js --destination /var/lib/codomain-backups`. The defaults are 7 daily, 4 weekly and 6 monthly points. Retention verifies the remaining chains and preserves their ancestors before removing expired manifests or unreferenced objects.

With application writers stopped, the Worker command `node apps/worker/dist/recovery-ledger-checkpoint.js --directory /var/lib/codomain-recovery --witness /var/lib/codomain-recovery-witness` compares the two independent copies. It rejects a lost tail, an empty witness and mismatched records. An independently retained expected fingerprint may be provided instead with `--expected`. A fingerprint obtained from the same ledger without independent evidence is an observation, not authorization to reopen access.

## Full recovery staging

`bash deployment/production/restore.sh inspect PROJECT RELEASE_ENV` checks deployment state and Docker resources without creating any resources. Failure to inspect returns a nonzero status; it does not report an empty target.

For staging, set `CODOMAIN_RESTORE_STAGE_DIRECTORY` in the release environment to a protected, separate host directory that the Worker can write. Then run `bash deployment/production/restore.sh stage PROJECT RELEASE_ENV POINT_ID`. The staging tool has no network and mounts the ledger, witness and backup read-only. It verifies the witness first and materializes the chosen point into a new child directory. It prints the host path and never replaces active PostgreSQL or content volumes.

Run `bash deployment/production/restore.sh load ISOLATED_PROJECT RELEASE_ENV POINT_ID` to import a point into a verified-empty Compose project. `load` verifies and stages the selected point itself. Use a separate project and release environment with a non-overlapping backend subnet when the prior stack is still present. Only PostgreSQL and a fresh Redis stay running. The restored schema must match the recovery image; the isolated import then retires draft and preview links in one transaction. The deployment state records the selected point and staged location in `restore-in-progress`; the deployment command refuses that project, including after a partial import. Loading is preparation only: reconciliation, configuration and TLS validation, and authorization to switch traffic must precede admission.

The isolated import checks the archive's schema fingerprint and reads current ledger records that match the independent witness. It rejects pending changes in the archive that lack independent records. Reconciliation applies account, site and version deletions, identity restrictions, and session and credential revocations. It clears restored one-time identity challenges and their queued login and account-link messages. `reconciled-ledger` records the applied fingerprint.

Before loading, provide a reviewed `CODOMAIN_CADDY_CONFIG` that matches the archived `configuration/Caddyfile` byte-for-byte. The candidate uses a separate Caddy data volume for restored TLS files. After copying the files, the loader checks their digest, length and database ownership, then removes unreferenced bytes from the isolated copy. A `load-complete` receipt binds the point, ledger and rendered Compose configuration. This receipt does not reopen traffic.

The isolated import retires incomplete external deliveries and uploads instead of dispatching them from the restored database. Historical export downloads expire; generate new exports after admission. Local SEO analysis can be rescheduled after its inputs pass content verification.
