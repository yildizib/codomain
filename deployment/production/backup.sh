#!/usr/bin/env bash
set -euo pipefail
umask 077

if [[ $# -lt 3 || $# -gt 4 || ! ${1:-} =~ ^[a-z][a-z0-9-]+$ || ! ${3:-} =~ ^[a-f0-9]{64}$ ]]; then
  echo 'Usage: backup.sh PROJECT RELEASE_ENV SCHEMA_FINGERPRINT [PARENT_ID]' >&2
  exit 2
fi
project=$1
settings=$2
schema=$3
parent=${4:-}
if [[ -n $parent && $parent != latest && ! $parent =~ ^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$ ]]; then
  echo 'Invalid parent recovery point ID.' >&2
  exit 2
fi
: "${CODOMAIN_BACKUP_FAILURE_ALERT:?Set an absolute executable for backup failure alerts}"
if [[ $CODOMAIN_BACKUP_FAILURE_ALERT != /* || ! -x $CODOMAIN_BACKUP_FAILURE_ALERT ]]; then
  echo 'The backup failure alert must be an absolute executable path.' >&2
  exit 2
fi
spool=
finish() {
  local result=$?
  if [[ -n $spool ]]; then rm -f -- "$spool" || result=1; fi
  if (( result != 0 )); then
    "$CODOMAIN_BACKUP_FAILURE_ALERT" "$project" "backup-failed" ||
      echo 'Backup failure alert could not be delivered.' >&2
  fi
  exit "$result"
}
trap finish EXIT

directory=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
compose_settings=$(grep -hoE '\$\{CODOMAIN_[A-Z_]+:' "$directory"/compose{,.backup}.yml |
  cut -c3- | tr -d : | sort -u)
compose() (
  local setting backup_release=${CODOMAIN_BACKUP_RELEASE:-}
  while IFS= read -r setting; do
    unset "$setting"
  done <<<"$compose_settings"
  if [[ -n $backup_release ]]; then
    [[ $backup_release =~ ^[a-f0-9]{40}$ ]] || exit 2
    export CODOMAIN_BACKUP_RELEASE="$backup_release"
  fi
  docker compose --project-name "$project" --env-file "$settings" \
    --file "$directory/compose.yml" --file "$directory/compose.backup.yml" \
    --profile tools --profile ingress "$@"
)

running=$(compose ps --status running --services)
if grep -Eq '^(caddy|api|mcp|worker)$' <<<"$running"; then
  echo 'Stop ingress and application writers before capturing a recovery point.' >&2
  exit 1
fi
expected=$(compose run -T --rm --no-deps migrate node apps/worker/dist/release-schema.js)
if ! jq -e --arg schema "$schema" '.status == "current" and .actual == $schema' <<<"$expected" >/dev/null; then
  echo 'The running database does not match the supplied release schema.' >&2
  exit 1
fi
# The recovery point names the commit, so a clean host can build the same release.
release=$(compose config --format json |
  jq -er '.services.worker.image | capture("^codomain-worker:(?<commit>[a-f0-9]{40})$").commit')

spool=$(mktemp)
compose exec -T postgres pg_dump \
  --format=custom --no-owner --no-privileges --username=codomain --dbname=codomain > "$spool"
compose exec -T postgres pg_restore --list < "$spool" >/dev/null

arguments=(
  --destination /var/lib/codomain-backups
  --database /dev/stdin
  --content /var/lib/codomain/uploads/verified
  --configuration /var/lib/codomain-configuration
  --tls /var/lib/codomain-tls
  --status /var/lib/codomain-backup-status
  --release "$release"
  --schema "$schema"
)
if [[ -n $parent ]]; then arguments+=(--parent "$parent"); fi
compose run -T --rm --no-deps backup node apps/worker/dist/capture-recovery-point.js \
  "${arguments[@]}" < "$spool"
