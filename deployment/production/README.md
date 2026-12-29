# Controlled release preparation

See [F-060](../../docs/features/F-060-controlled-deployment/plan.md). This directory defines the candidate services and preflight inputs. Production deployment and opening public access require separate owner authorization.

## Release inputs

- Set `CODOMAIN_RELEASE` in the operator-managed environment file to the full 40-character commit of the approved revision. All Codomain images come from this commit. Build them on this host first, as described below; Compose never pulls them.
- Set `CODOMAIN_POSTFIX_IMAGE` to the configured Postfix image for this environment, pinned by digest.
- Configure `CODOMAIN_PANEL_ORIGIN`, `CODOMAIN_MCP_ORIGIN`, `CODOMAIN_SITE_SUFFIX`, `CODOMAIN_TERMS_VERSION`, `CODOMAIN_PRIVACY_VERSION`, `CODOMAIN_MAIL_FROM` and `CODOMAIN_SMTP_HOST`. Set a distinct `CODOMAIN_BACKEND_SUBNET` for each project that can coexist during recovery. Choose an unallocated Caddy address as `CODOMAIN_TRUSTED_PROXY_IP`, with room for the other containers to start before Caddy (for example, `.250` in a dedicated `/24`).
- Set `CODOMAIN_CADDY_CONFIG` to the absolute path of the reviewed gateway configuration, normally [`Caddyfile`](Caddyfile) in this directory. It serves the panel, REST API and MCP on `CODOMAIN_PANEL_ORIGIN` over HTTPS and customer sites over HTTP, so give `CODOMAIN_MCP_ORIGIN` the same value. Caddy obtains the panel certificate itself. The `ingress` profile controls the public Caddy ports. `bash scripts/verify-production-gateway.sh` runs this file in the pinned Caddy image.
- Set `CODOMAIN_DB_PASSWORD_PATH` and `CODOMAIN_IDENTITY_KEY_PATH` to protected host files that the intended container users can read. Use an environment-specific database password and 256-bit hexadecimal identity key. File-backed Compose secrets use host file ownership and permissions; do not grant world access. Keep key recovery copies independently of backups.
- Set `CODOMAIN_RECOVERY_LEDGER_DIRECTORY` and `CODOMAIN_RECOVERY_WITNESS_DIRECTORY` to separate, protected NFS destinations outside dated backups. The Worker requires both copies before marking a recovery record protected. Confirm the expected mounts, independent administration and available space separately.
- Set `CODOMAIN_BACKUP_DIRECTORY` to the mounted NFS backup destination. Compose needs it from step 4 of the first installation. [Independent backups](#independent-backups) describes it.
- To offer Google sign-in, set `CODOMAIN_GOOGLE_CLIENT_ID` and `CODOMAIN_GOOGLE_CLIENT_SECRET_PATH`. Without them the Google button answers that the service is unavailable.

The application containers run as UID 1000. Make that user the owner of the identity key, database password and Google secret files with mode `0400`; PostgreSQL reads the password as root. Run the preflight check and `deploy.sh` as UID 1000 or root, because they read the same files. Grant UID 1000 write access to the ledger, witness and backup destinations.

## First installation

The server needs Docker with Compose v2, Git, Node.js 22.1 or later, `jq`, the mounted NFS destinations and DNS records for the panel, the customer suffix (`*.SUFFIX`) and mail. Until step 8, let the firewall admit ports 80 and 443 only from the operator, because customers can register as soon as the first administrator exists. The panel certificate needs port 80 or 443 reachable from the certificate issuer; open them briefly for step 4 if the firewall blocks it.

1. Prepare the release inputs above in a protected `RELEASE_ENV` file and [build the approved commit](#build-on-the-server).
2. Run the [read-only checks](#read-only-checks).
3. Install. `deploy.sh` proves the target is empty, migrates the database and starts the services without public access:

   ```bash
   export CODOMAIN_DEPLOYMENT_STATE=/protected/absolute/directory
   bash deployment/production/deploy.sh --owner-approved install PROJECT RELEASE_ENV
   ```

4. Define this helper in the operator's shell, open the gateway and check that the panel answers over HTTPS:

   ```bash
   codomain() { docker compose --project-name PROJECT --env-file RELEASE_ENV \
     --file deployment/production/compose.yml --file deployment/production/compose.backup.yml \
     --profile ingress --profile tools "$@"; }
   codomain up -d --no-deps caddy
   ```

5. Issue the single-use administrator token. It is valid for 30 minutes. Enter it at `/admin/setup`, complete the email check and store the recovery codes:

   ```bash
   codomain run -T --rm --no-deps worker node apps/worker/dist/admin-bootstrap.js
   ```

6. In the panel, take **Registration** into maintenance. Check mail delivery, publication, rollback and MCP with controlled data.
7. Take the initial full backup, then start the same containers again:

   ```bash
   export CODOMAIN_BACKUP_FAILURE_ALERT=/absolute/path/to/alert
   schema=$(codomain run -T --rm --no-deps migrate node apps/worker/dist/release-schema.js | jq -er .actual)
   codomain stop caddy worker mcp api
   bash deployment/production/backup.sh PROJECT RELEASE_ENV "$schema"
   codomain start api mcp worker caddy
   ```

   The administration status page then shows the time of this backup.

8. After the owner authorizes the release, open the firewall and end the registration maintenance.

## Build on the server

No Codomain image is published. In a clone of the repository on the server, fetch and check out the approved commit, then build it:

```bash
git fetch origin && git checkout --detach COMMIT
bash deployment/production/build.sh COMMIT
```

The script builds `codomain-web`, `codomain-api`, `codomain-mcp`, `codomain-worker` and `codomain-scanner`, each tagged and labelled with the commit. It uses only committed files. It never rebuilds a finished image, so it can continue after a failed build. The running release is not touched, but the build uses its memory, processors and disk. See the [measured cost](../../docs/features/F-071-server-build/delivery-record.md). The server needs outbound access to Docker Hub, the npm registry and the Alpine package mirrors.

`deploy.sh` and `restore-cutover.sh` stop before any change when an image is missing or its label names another commit. For an upgrade it also requires the images of the active release, because a failed upgrade returns to them without a build. Keep the images of the active and previous releases. After an upgrade is accepted, remove an older release by its commit:

```bash
for service in web api mcp worker scanner; do docker image rm "codomain-$service:OLD_COMMIT"; done
```

Each recovery point records the commit as `release`, and `restore.sh stage` prints it. On a clean server, use a commit whose schema matches the point; the recorded one does. Build it, set it as `CODOMAIN_RELEASE`, then continue with the full recovery. A rebuild uses the same code, lockfile and pinned base images, but its image digests can differ. It also depends on the download sources above being reachable, so include that in the recovery time.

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

Set `CODOMAIN_BACKUP_DIRECTORY` in the protected release environment to the mounted NFS destination. Its object and manifest directories are created only inside the verified mount. The time of the last success is also written to the `backup-status` volume, which is all the API can read. Give the Worker read access to verified content, the reviewed Caddyfile and the Caddy TLS volume, and write access only to the backup destination. The backup tool does not mount Redis, application encryption keys or the current security ledger.

Caddy keeps its TLS storage readable only by root. The `backup` service therefore starts as root, copies that storage to a private in-memory directory of at most 256 MB and then runs the command as `node` (UID 1000) without capabilities. Only UID 1000 writes to the backup destination, so grant that user write access on the NFS export; `root_squash` can stay on. If the copy fails, the backup stops before it writes a recovery point. The memory can be swapped, so disable or encrypt swap on the host.

The 256 MB limit holds roughly 21,000 certificates. Past it, every backup stops with `No space left on device` and raises the failure alert; existing recovery points stay intact. Check the storage size before each upgrade, while Caddy is still running, from the repository root:

```bash
docker compose --project-name PROJECT --env-file RELEASE_ENV \
  --file deployment/production/compose.yml --profile ingress \
  exec caddy du -sh /data
```

When it passes 200 MB, raise `size=` of the `backup` service's `tmpfs` in `compose.backup.yml` through a reviewed change, and confirm that the host has that much free memory during a backup.

Set `CODOMAIN_VERIFY_DEPLOYMENT_BACKUP` to the absolute path of `backup.sh` to take a full pre-upgrade backup. Set `CODOMAIN_BACKUP_FAILURE_ALERT` to the operator's absolute executable for failure alerts. It receives the project name and the redacted `backup-failed` event if the backup fails. The backup requires ingress and application writers to be stopped, checks the active schema, and uses the PostgreSQL container's native `pg_dump` and `pg_restore --list`. A private temporary file stages the database dump until the dump command succeeds; normal exit removes this file. A standalone invocation accepts the project name, release environment file, current schema fingerprint and, optionally, the ID of a verified parent for an incremental backup. Each recovery point contains a consistent database dump and a file inventory; unchanged bytes reuse previously stored compressed objects.

An explicit retention run uses the `backup-retention` service in `compose.backup.yml`, which mounts only the backup destination, and the Worker command `node apps/worker/dist/prune-recovery-points.js --destination /var/lib/codomain-backups`. The defaults are 7 daily, 4 weekly and 6 monthly points. Retention verifies the remaining chains and preserves their ancestors before removing expired manifests or unreferenced objects. The same run then removes scoped pre-restore backups older than 30 days. Nothing schedules this run, so older backups remain until an operator starts it. Nothing schedules backups either, and each one stops the published sites while it runs.

With application writers stopped, the Worker command `node apps/worker/dist/recovery-ledger-checkpoint.js --directory /var/lib/codomain-recovery --witness /var/lib/codomain-recovery-witness` compares the two independent copies. It rejects a lost tail, an empty witness and mismatched records. An independently retained expected fingerprint may be provided instead with `--expected`. A fingerprint obtained from the same ledger without independent evidence is an observation, not authorization to reopen access.

## Full recovery staging

`bash deployment/production/restore.sh inspect PROJECT RELEASE_ENV` checks deployment state and Docker resources without creating any resources. Failure to inspect returns a nonzero status; it does not report an empty target.

For staging, set `CODOMAIN_RESTORE_STAGE_DIRECTORY` in the release environment to a protected, separate host directory that the Worker can write. Run `bash deployment/production/restore.sh stage PROJECT RELEASE_ENV POINT_ID_OR_UTC_DATE`. Use a point UUID, a UTC day (`YYYY-MM-DD`), or a timestamp ending in `Z`. Date selection uses the latest completed point at or before the requested time (end of day for a day). The networkless tool mounts the ledger, witness and backup read-only, verifies the witness and selected chain, and prints the isolated host path and resolved point ID.

Run `bash deployment/production/restore.sh load ISOLATED_PROJECT RELEASE_ENV POINT_ID` to import a point into a verified-empty Compose project. `load` verifies and stages the selected point itself. Use a separate project and release environment with a non-overlapping backend subnet when the prior stack is still present. Only PostgreSQL and a fresh Redis stay running. The restored schema must match the recovery image; the isolated import then retires draft and preview links in one transaction. The deployment state records the selected point and staged location in `restore-in-progress`; the deployment command refuses that project, including after a partial import. Loading is preparation only: reconciliation, configuration and TLS validation, and authorization to switch traffic must precede admission.

The isolated import checks the archive's schema fingerprint and reads current ledger records that match the independent witness. It rejects pending changes in the archive that lack independent records. Reconciliation applies account, site and version deletions, identity restrictions, and session and credential revocations. It clears restored one-time identity challenges and their queued login and account-link messages. `reconciled-ledger` records the applied fingerprint.

Before loading, provide a reviewed `CODOMAIN_CADDY_CONFIG` that matches the archived `configuration/Caddyfile` byte-for-byte. The candidate uses a separate Caddy data volume for restored TLS files. After copying the files, the loader checks their digest, length and database ownership, then removes unreferenced bytes from the isolated copy. A `load-complete` receipt binds the point, ledger and rendered Compose configuration. This receipt does not reopen traffic.

The isolated import retires incomplete external deliveries and uploads instead of dispatching them from the restored database. Historical export downloads expire; generate new exports after admission. Local SEO analysis can be rescheduled after its inputs pass content verification.

### Scoped impact verification

For a read-only scoped preview, run the recovery Worker command in a protected operator environment that can reach the current PostgreSQL database and the fenced isolated database. Use the current database settings (`CODOMAIN_DB_HOST`, `CODOMAIN_DB_PORT`, `CODOMAIN_DB_PASSWORD`) and the corresponding `CODOMAIN_SCOPED_RESTORE_SOURCE_HOST`, `CODOMAIN_SCOPED_RESTORE_SOURCE_PORT` and `CODOMAIN_SCOPED_RESTORE_SOURCE_PASSWORD` for the isolated database. Provide passwords through the trusted runtime environment. Do not publish database ports to run this command.

```bash
node apps/worker/dist/preview-scoped-restore.js "$ISOLATED_STATE" "$LEDGER_MOUNT" "$WITNESS_MOUNT" < scope.json
```

`scope.json` uses `scope` (`account`, `site` or `version`) and `accountId`, plus `siteId` for site or version scope and `versionId` for version scope. `ISOLATED_STATE` is the protected project state directory created by `restore.sh load`. The command requires its verified load receipt and matching database audit record. It reports a point ID, manifest and preview digests, and the scoped file and publication impact on standard output. The output can contain private paths and should stay in the protected operator environment.

To review and authorize the preview in Super Admin, add `--publish` after `"$WITNESS_MOUNT"` and point `CODOMAIN_REDIS_HOST` at the current application's private Redis service. The Worker publishes the verified preview for 15 minutes. In **Scoped recovery**, enter its `previewSha256`, inspect the selected scope and impact, and enter a reason, administrator password and email code. This authorizes only that target, manifest and preview; it does not replace any data. A preview published with `--publish` is for review only, because no Worker waits to apply it.

To apply a preview, start the same command with `--serve BACKUP_MOUNT CURRENT_UPLOAD_ROOT ISOLATED_UPLOAD_ROOT` after the three preview paths instead of `--publish`:

```bash
node apps/worker/dist/preview-scoped-restore.js "$ISOLATED_STATE" "$LEDGER_MOUNT" "$WITNESS_MOUNT" \
  --serve "$BACKUP_MOUNT" "$CURRENT_UPLOADS" "$ISOLATED_UPLOADS" < scope.json
```

Run this Worker as the image's default user, or as another user whose files the application and the retention run can read and remove. Use the current application's verified upload volume, the fenced source's restored upload volume, the separate NFS backup mount and the current private Redis endpoint. The Worker publishes the preview, prints it and waits up to 15 minutes for one request. Authorize the preview in **Scoped recovery**, then select **Start recovery**. If no Worker is waiting, or the authorization does not match, the panel reports that no request was sent. After a Worker is stopped by force, wait 30 seconds before starting another for the same preview.

The Worker accepts one request, rechecks the administrator session, fence and protection records, takes a verified backup and replaces the scope in one transaction. It then exits. The request carries a digest of the session, never its token. The first run claims the grant and must finish within 60 minutes. A failed run can retry only the same command within that deadline, through a newly started Worker with the same preview.

The panel shows progress and the outcome from the audit log: `restore.<scope>.replaced` with the backup ID, or `restore.<scope>.failed`. If the Worker stops without recording an outcome, the panel reports it as unknown and never sends the request again. Look up the request ID, which is the audit record ID, before you start another recovery. An account, site or version that no longer exists returns under its archived ID. Permanently deleted data and trashed versions are refused.

For a site, the Worker replaces its settings, address, versions, live selection and draft in one transaction, or restores an absent site. Versions absent from the archive leave the site and stay in the backup. Current suspension, limits, version counter, activity and usage are kept; the draft lease, pending uploads and private links are closed. It refuses a site that is in trash or permanently deleted, an archived version that was permanently deleted, and an address or name used by another site. An address that the restore replaces stays reserved for two hours. A result above the site limit is allowed and counts as overage.

For an account, the Worker applies the same replacement to all its sites in one transaction and restores the language and onboarding progress. Email, consent, password, sessions, sign-in codes, MCP tokens, notification choices, restrictions and limits stay as they are now. Sites created after the recovery point leave the account and stay in the backup. A site archived in trash returns to trash with a new seven-day window. An absent account returns with its archived email, consent and notification choices, but with access closed: the customer must set a new password by email, then link Google and create MCP tokens again. The Worker refuses a restricted or deletion-pending owner, a permanently deleted account, site or version, and an archived email used by another account.

Each action stores the prior scoped metadata and its verified, compressed file objects under `scoped-restores` on the independent backup mount. It rechecks the evidence and consumes the grant in the same PostgreSQL transaction as replacing file references, revoking private links in the scope and recording success. A version action preserves the current publication selection; every action preserves the allocation counter. Scoped backup files remain independent of full-point retention: the explicit retention run keeps each one for at least 30 days, then deletes it together with objects that no remaining scoped backup needs. After that, the replaced state can no longer be recovered from it. An unreadable scoped manifest stops the scoped deletion. Capture and retention exclude each other through `scoped-restores/.lock`. If a Worker was killed and left this directory behind, confirm that no restore or retention run is active before removing it.

### Cutover and switch-back

Set `CODOMAIN_RESTORE_OPERATOR` to the recorded operator ID. Set `CODOMAIN_VERIFY_RESTORED_RELEASE` to a reviewed absolute executable that receives the project name and release environment. It must verify representative delivery while public ports are closed. An occupied source must have the previously recorded `active.env`. By default cutover takes a verified backup with the latest recovery point as parent, or creates a full backup when no point exists. Set `CODOMAIN_BACKUP_FAILURE_ALERT` as for scheduled backups. An existing trusted `CODOMAIN_VERIFY_DEPLOYMENT_BACKUP` hook may supply the same verified backup guarantee instead. For an empty source, supply the expected project name and release environment so the tool can prove its resources are absent.

```bash
bash deployment/production/restore-cutover.sh --owner-approved switch OLD_PROJECT OLD_ENV ISOLATED_PROJECT ISOLATED_ENV
bash deployment/production/restore-cutover.sh --owner-approved switch-back OLD_PROJECT OLD_ENV ISOLATED_PROJECT ISOLATED_ENV
bash deployment/production/restore-cutover.sh --owner-approved admit OLD_PROJECT OLD_ENV ISOLATED_PROJECT ISOLATED_ENV
```

`switch` stops the old ingress and writers, takes the required backup, applies the higher version counters from the quiesced source, and verifies candidate delivery. It atomically selects the candidate project in `active-project`, leaving Caddy stopped. `switch-back` restores the prior selection and readiness before public admission. Both projects retain their data. `admit` is a separate owner-approved action: it rechecks the ledger and source fence, starts the candidate Worker, then opens Caddy. If public admission may already have occurred, the CLI blocks automatic switch-back; preserve both targets and reconcile writes before deciding which one to serve.

Cutover steps are written to the independent backup mount's `restore-log` and imported into the candidate's administrator audit. The state directory preserves the load receipt, pre-restore backup output, cutover record and ingress markers. See the [clean-VPS measurement procedure](../../docs/features/F-062-full-recovery/clean-vps-rehearsal.md).
