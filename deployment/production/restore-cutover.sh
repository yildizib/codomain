#!/usr/bin/env bash
set -euo pipefail
if [[ $# -ne 6 || ${1:-} != --owner-approved ||
      ! ${2:-} =~ ^(switch|admit|switch-back)$ ||
      ! ${3:-} =~ ^[a-z][a-z0-9-]+$ || ! ${5:-} =~ ^[a-z][a-z0-9-]+$ || $3 == "$5" ]]; then
  echo 'Usage: restore-cutover.sh --owner-approved switch|admit|switch-back PREVIOUS_PROJECT PREVIOUS_ENV ISOLATED_PROJECT ISOLATED_ENV' >&2
  exit 2
fi
phase=$2
previous=$3
previous_env=$4
candidate=$5
candidate_env=$6
directory=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
root=${CODOMAIN_DEPLOYMENT_STATE:?Set the protected deployment state directory}
: "${CODOMAIN_RESTORE_OPERATOR:?Set the restore operator identifier}"
: "${CODOMAIN_VERIFY_RESTORED_RELEASE:?Set an executable for representative delivery checks}"
[[ $root == /* && -d $root &&
   $CODOMAIN_VERIFY_RESTORED_RELEASE == /* && -x $CODOMAIN_VERIFY_RESTORED_RELEASE &&
   $CODOMAIN_RESTORE_OPERATOR =~ ^[a-zA-Z0-9._-]{1,80}$ ]]
umask 077
state="$root/$candidate"
source_state="$root/$previous"
pointer="$root/active-project"
plan="$state/cutover-plan"
locks=()
audit_ready=false
opening_ingress=false
starting_worker=false
finish() {
  local result=$?
  if (( result != 0 )) && [[ $opening_ingress == true || $starting_worker == true ]]; then
    candidate_compose stop caddy worker || echo 'Could not confirm candidate ingress and Worker stopped.' >&2
  fi
  if (( result != 0 )) && [[ $audit_ready == true ]]; then
    audit failed || echo 'Independent failure audit could not be recorded.' >&2
    echo 'Restore cutover did not complete. Check the persisted ingress and operation state.' >&2
  fi
  if (( ${#locks[@]} > 0 )); then rmdir -- "${locks[@]}" || result=1; fi
  exit "$result"
}
trap finish EXIT
for lock in "$root/.restore-cutover" "$root/.operation-$previous" "$root/.operation-$candidate"; do
  mkdir "$lock" || { echo 'A deployment or recovery operation already holds this target.' >&2; exit 1; }
  locks+=("$lock")
done
fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

compose_settings=$(grep -hoE '\$\{CODOMAIN_[A-Z_]+:' "$directory"/compose{,.restore}.yml |
  cut -c3- | tr -d : | sort -u)
if docker compose version >/dev/null 2>&1; then
  compose_cli=(docker compose)
else
  compose_cli=(docker-compose)
fi
compose_for() (
  local variant=$1 project=$2 settings=$3 setting
  shift 3
  while IFS= read -r setting; do unset "$setting"; done <<<"$compose_settings"
  local files=(--file "$directory/compose.yml")
  if [[ $variant != base ]]; then files+=(--file "$directory/compose.restore.yml"); fi
  if [[ $variant == boundary-source ]]; then
    export CODOMAIN_RELEASE="$recovery_release"
    export CODOMAIN_RESTORE_STAGE_DIRECTORY="$stage_parent"
  fi
  "${compose_cli[@]}" --project-name "$project" --env-file "$settings" \
    "${files[@]}" --profile tools --profile ingress "$@"
)
candidate_compose() { compose_for restore "$candidate" "$candidate_env" "$@"; }
source_compose() { compose_for base "$previous" "$previous_env" "$@"; }
audit() {
  candidate_compose run -T --rm --no-deps restore-audit node apps/worker/dist/record-restore-audit.js \
    /var/lib/codomain-backups "$operation" "$CODOMAIN_RESTORE_OPERATOR" \
    "$previous" "$candidate" "$point" "$phase" "$1" >> "$state/cutover-audit-ids"
}
import_audit() {
  candidate_compose run -T --rm --no-deps migrate node apps/worker/dist/import-restore-audit.js \
    /var/lib/codomain-backups "$operation" "$candidate" < "$state/cutover-audit-ids"
}
set_active() {
  printf '%s\n' "$1" > "$root/.active-project-$operation"
  mv -- "$root/.active-project-$operation" "$pointer"
}
apply_boundary() {
  candidate_compose run -T --rm --no-deps migrate node apps/worker/dist/recovery-boundary.js \
    apply /var/lib/codomain-recovery /var/lib/codomain-recovery-witness "$ledger" < "$state/source-boundary.json"
}
check_candidate() {
  local config hash caddy_config caddy_sha
  config=$(candidate_compose config --format json)
  hash=$(jq -cS . <<<"$config" | openssl dgst -sha256 -r | awk '{print $1}')
  jq -e --arg hash "$hash" '.configurationSha256 == $hash' "$state/load-complete" >/dev/null ||
    fail 'The candidate configuration changed after isolated loading.'
  node "$directory/check-config.mjs" <<<"$config"
  caddy_config=$(jq -er '.services.caddy.volumes[] | select(.target == "/etc/caddy/Caddyfile" and .read_only) | .source' <<<"$config")
  caddy_sha=$(openssl dgst -sha256 -r < "$caddy_config" | awk '{print $1}')
  jq -e --arg hash "$caddy_sha" '.caddySha256 == $hash' "$state/load-complete" >/dev/null ||
    fail 'The candidate Caddyfile changed after isolated loading.'
  recovery_release=$(jq -er '.services.migrate.image | capture("^codomain-worker:(?<commit>[a-f0-9]{40})$").commit' <<<"$config")
  bash "$directory/check-images.sh" "$recovery_release"
  stage_parent=$(jq -er '.services["restore-stage"].volumes[] | select(.target == "/var/lib/codomain-restore-stage") | .source' <<<"$config")
}
validate_ingress() {
  "$@" run -T --rm --no-deps --entrypoint caddy caddy validate --config /etc/caddy/Caddyfile
}

[[ -f $state/restore-in-progress && -f $state/load-complete ]] ||
  fail 'The candidate has not completed a fenced isolated load.'
[[ ! -e "$state/admission-started" ]] ||
  fail 'Public admission was already attempted; preserve both targets for operator recovery.'
point=$(jq -er '.point | select(test("^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$"))' "$state/load-complete")
ledger=$(jq -er '.ledgerSha256 | select(test("^[a-f0-9]{64}$"))' "$state/load-complete")
active=
if [[ -e $pointer ]]; then active=$(cat -- "$pointer"); fi

if [[ $phase == switch ]]; then
  [[ ! -e $plan && ( -z $active || $active == "$previous" ) ]] ||
    fail 'The source is not the recorded active target or a cutover is already recorded.'
  check_candidate
  occupancy=$(bash "$directory/restore.sh" inspect "$previous" "$previous_env")
  occupied=false
  if [[ $occupancy == occupied ]]; then
    occupied=true
    [[ -f "$source_state/active.env" && ! -e "$source_state/candidate.env" &&
       ! -e "$source_state/restore-in-progress" && ! -e "$source_state/restore-retired" ]] ||
      fail 'Only a recorded active source release can be backed up and switched.'
    cmp -s -- "$previous_env" "$source_state/active.env" || fail 'The previous release environment is unrecognized.'
    if [[ -n ${CODOMAIN_VERIFY_DEPLOYMENT_BACKUP:-} ]]; then
      [[ $CODOMAIN_VERIFY_DEPLOYMENT_BACKUP == /* && -x $CODOMAIN_VERIFY_DEPLOYMENT_BACKUP ]]
    fi
  elif [[ $occupancy != empty || -n $active ]]; then
    fail 'The previous target could not be verified empty.'
  fi
  operation=$(openssl rand -hex 16)
  cp -- "$previous_env" "$state/previous.env"
  jq -n --arg operation "$operation" --arg source "$previous" --arg point "$point" \
    --argjson occupied "$occupied" \
    '{operation: $operation, source: $source, point: $point, occupied: $occupied}' > "$state/.cutover-plan"
  mv -- "$state/.cutover-plan" "$plan"
  audit_ready=true
  audit started
  if [[ $occupied == true ]]; then
    printf '%s\n' "$operation" > "$source_state/restore-retired"
    source_compose stop caddy worker mcp api
    schema=$(source_compose run -T --rm --no-deps migrate node apps/worker/dist/release-schema.js |
      jq -er 'select(.status == "current") | .actual | select(test("^[a-f0-9]{64}$"))')
    if [[ -n ${CODOMAIN_VERIFY_DEPLOYMENT_BACKUP:-} ]]; then
      "$CODOMAIN_VERIFY_DEPLOYMENT_BACKUP" "$previous" "$previous_env" "$schema" > "$state/pre-restore-backup.log" 2>&1
    else
      CODOMAIN_BACKUP_RELEASE="$recovery_release" \
        bash "$directory/backup.sh" "$previous" "$previous_env" "$schema" latest > "$state/pre-restore-backup.log" 2>&1
    fi
    compose_for boundary-source "$previous" "$previous_env" run -T --rm --no-deps migrate \
      node apps/worker/dist/recovery-boundary.js capture /var/lib/codomain-recovery /var/lib/codomain-recovery-witness "$ledger" \
      > "$state/source-boundary.json"
  else
    jq -n --arg ledger "$ledger" '{ledgerSha256: $ledger, sites: []}' > "$state/source-boundary.json"
  fi
  apply_boundary
  candidate_compose up -d --no-deps --wait --wait-timeout 90 web api mcp
  validate_ingress candidate_compose
  "$CODOMAIN_VERIFY_RESTORED_RELEASE" "$candidate" "$candidate_env"
  set_active "$candidate"
  audit succeeded
  import_audit
  printf '%s\n' "$operation" > "$state/candidate-ready"
  printf '%s\n' 'Switched database and content together; ingress remains closed.'
  exit 0
fi

operation=$(jq -er --arg source "$previous" --arg point "$point" \
  'select(.source == $source and .point == $point) | .operation | select(test("^[a-f0-9]{32}$"))' "$plan")
occupied=$(jq -r '.occupied' "$plan")
cmp -s -- "$previous_env" "$state/previous.env" || fail 'The saved previous release environment changed.'
audit_ready=true
audit started
if [[ $phase == switch-back ]]; then
  [[ -z $active || $active == "$previous" || $active == "$candidate" ]] ||
    fail 'The selected target belongs to another operation.'
  candidate_compose stop caddy worker mcp api web
  if [[ $occupied == true ]]; then
    [[ $(cat -- "$source_state/restore-retired") == "$operation" ]] ||
      fail 'The previous target is not fenced by this operation.'
    source_compose run -T --rm --no-deps migrate node apps/worker/dist/release-schema.js |
      jq -e '.status == "current"' >/dev/null
    source_compose up -d --no-deps --wait --wait-timeout 90 web api mcp worker
    validate_ingress source_compose
    "$CODOMAIN_VERIFY_RESTORED_RELEASE" "$previous" "$previous_env"
    set_active "$previous"
    audit succeeded
    rm -- "$source_state/restore-retired"
  else
    if [[ $active == "$candidate" ]]; then rm -- "$pointer"; fi
    audit succeeded
  fi
  printf '%s\n' 'Previous database and content selection restored; ingress remains closed.'
  exit 0
fi

[[ $active == "$candidate" ]] || fail 'Switch to the fenced candidate before admitting access.'
[[ -f "$state/candidate-ready" && $(cat -- "$state/candidate-ready") == "$operation" ]] ||
  fail 'The candidate did not complete readiness and representative delivery checks.'
check_candidate
if [[ $occupied == true ]]; then
  [[ $(cat -- "$source_state/restore-retired") == "$operation" ]] ||
    fail 'The prior target lost its cutover fence.'
  source_running=$(source_compose ps --status running --services)
  if grep -Eq '^(caddy|worker|mcp|api)$' <<<"$source_running"; then
    fail 'The prior target still serves or writes.'
  fi
fi
apply_boundary
candidate_compose up -d --no-deps smtp clamav-signatures clamav
starting_worker=true
candidate_compose up -d --no-deps --wait --wait-timeout 90 worker
printf '%s\n' "$operation" > "$state/admission-started"
opening_ingress=true
candidate_compose up -d --no-deps --wait --wait-timeout 90 caddy
audit succeeded
import_audit
cp -- "$candidate_env" "$state/active.env"
mv -- "$state/restore-in-progress" "$state/accepted-restore"
printf '%s\n' 'Candidate admitted; prior data remains preserved.'
