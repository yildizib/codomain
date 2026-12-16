# Controlled release preparation

See [F-060](../../docs/features/F-060-controlled-deployment/plan.md). This directory defines the candidate services and preflight inputs. Production deployment and opening public access require separate owner authorization.

## Release inputs

- Dispatch **Publish release images** on `develop` for a reviewed revision. Record the Web, API, MCP, Worker and scanner digests from the run summary. Use the exact digests for a release; tags identify the version and commit for lookup.
- Set `CODOMAIN_WEB_IMAGE`, `CODOMAIN_API_IMAGE`, `CODOMAIN_MCP_IMAGE`, `CODOMAIN_WORKER_IMAGE`, `CODOMAIN_SCANNER_IMAGE` and `CODOMAIN_POSTFIX_IMAGE` in the operator-managed environment file. Use the configured Postfix image for this environment.
- Configure `CODOMAIN_PANEL_ORIGIN`, `CODOMAIN_MCP_ORIGIN`, `CODOMAIN_SITE_SUFFIX`, `CODOMAIN_TERMS_VERSION`, `CODOMAIN_PRIVACY_VERSION`, `CODOMAIN_MAIL_FROM` and `CODOMAIN_SMTP_HOST`. Set the isolated `CODOMAIN_BACKEND_SUBNET` and the Caddy address within it as `CODOMAIN_TRUSTED_PROXY_IP`.
- Set `CODOMAIN_CADDY_CONFIG` to the reviewed production Caddyfile. It must handle TLS, panel/API and MCP routing, and the internal customer resolver and read-only delivery routes. The `ingress` profile controls the public Caddy ports.
- Set `CODOMAIN_DB_PASSWORD_PATH` and `CODOMAIN_IDENTITY_KEY_PATH` to protected host files that the intended container users can read. Use an environment-specific database password and 256-bit hexadecimal identity key. File-backed Compose secrets use host file ownership and permissions; do not grant world access. Keep key recovery copies independently of backups.
- Set `CODOMAIN_RECOVERY_LEDGER_DIRECTORY` to the existing independent recovery location. Confirm the expected mount and available space separately. A directory remaining after an unmount is not evidence that independent storage is available.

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
