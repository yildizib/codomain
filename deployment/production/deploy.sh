#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 4 || ${1:-} != --owner-approved || ! ${2:-} =~ ^(install|upgrade)$ ]]; then
  echo 'Usage: deploy.sh --owner-approved install|upgrade PROJECT RELEASE_ENV' >&2
  exit 2
fi
mode=$2
project=$3
candidate=$4
[[ $project =~ ^[a-z][a-z0-9-]+$ ]] || exit 2
directory=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
: "${CODOMAIN_DEPLOYMENT_STATE:?Set the protected deployment state directory}"
[[ $CODOMAIN_DEPLOYMENT_STATE == /* && -d $CODOMAIN_DEPLOYMENT_STATE ]]
umask 077
state="$CODOMAIN_DEPLOYMENT_STATE/$project"
lock="$CODOMAIN_DEPLOYMENT_STATE/.operation-$project"
mkdir "$lock" || { echo 'A deployment or restore is already active or requires operator recovery.' >&2; exit 1; }
trap 'rmdir "$lock"' EXIT
mkdir -p "$state"
if [[ -e "$state/lock" || -e "$state/restore-in-progress" || -e "$state/restore-retired" ]]; then
  echo 'The target requires operator recovery before deployment.' >&2
  exit 1
fi

active="$state/active.env"
next="$state/candidate.env"
compose() (
  local settings=$1
  shift
  local setting
  while IFS= read -r setting; do
    unset "$setting"
  done < <(grep -oE '\$\{CODOMAIN_[A-Z_]+:' "$directory/compose.yml" | cut -c3- | tr -d : | sort -u)
  docker compose --project-name "$project" --env-file "$settings" \
    --file "$directory/compose.yml" --profile tools --profile ingress "$@"
)
inspect_schema() {
  compose "$1" run -T --rm --no-deps migrate node apps/worker/dist/release-schema.js
}
fail() {
  printf '%s\n' "$1" >&2
  exit 1
}
# Every image must be on this host before anything changes, also for a rollback.
check_model() {
  local model release service revision
  model=$(compose "$1" config --format json)
  node "$directory/check-config.mjs" <<<"$model"
  release=$(jq -er '.services.worker.image | split(":")[1]' <<<"$model")
  for service in web api mcp worker scanner; do
    revision=$(docker image inspect \
      --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' \
      "codomain-$service:$release") || revision=
    [[ $revision == "$release" ]] ||
      fail "Build $release on this host first: codomain-$service is missing or belongs to another commit."
  done
}
target_model() {
  compose "$1" config --format json | jq -cS \
    'del(.services.web.image, .services.api.image, .services.mcp.image,
         .services.worker.image, .services.migrate.image,
         .services.clamav.image, .services["clamav-signatures"].image)'
}

[[ ! -e "$next" ]] || fail 'A previous candidate requires operator recovery.'
check_model "$candidate"
if [[ $mode == upgrade ]]; then
  [[ -f $active ]] || fail 'An upgrade requires the recorded active release.'
  check_model "$active"
fi
cp -- "$candidate" "$next"

if [[ $mode == install ]]; then
  [[ ! -e "$active" ]] || fail 'An active release already exists.'
  containers=$(docker ps -aq --filter "label=com.docker.compose.project=$project")
  volumes=$(docker volume ls -q --filter "label=com.docker.compose.project=$project")
  [[ -z $containers && -z $volumes ]] || fail 'Existing deployment resources require an upgrade or recovery.'
  compose "$next" up -d --wait --wait-timeout 90 postgres redis
  before=$(inspect_schema "$next")
  jq -e '.status == "empty"' <<<"$before" >/dev/null || fail 'Installation requires a verified empty schema.'
else
  old_target=$(target_model "$active")
  new_target=$(target_model "$next")
  [[ $old_target == "$new_target" ]] ||
    fail 'An image upgrade cannot change target configuration or storage bindings.'
  before=$(inspect_schema "$next")
  previous=$(inspect_schema "$active")
  jq -e '.status == "pending" or .status == "current"' <<<"$before" >/dev/null ||
    fail 'Candidate migration history is incompatible.'
  jq -e '.status == "current"' <<<"$previous" >/dev/null ||
    fail 'The active release is incompatible with the target schema.'
  : "${CODOMAIN_VERIFY_DEPLOYMENT_BACKUP:?Set an executable that performs and verifies the pre-deployment backup}"
  [[ $CODOMAIN_VERIFY_DEPLOYMENT_BACKUP == /* && -x $CODOMAIN_VERIFY_DEPLOYMENT_BACKUP ]] ||
    fail 'The backup verifier must be an absolute executable path.'
  # Stop ingress and application writers before taking the consistent backup.
  compose "$active" stop caddy worker mcp api
  "$CODOMAIN_VERIFY_DEPLOYMENT_BACKUP" "$project" "$active" "$(jq -er '.actual' <<<"$before")" ||
    fail 'Backup verification failed; ingress remains closed for operator recovery.'
fi

compose "$next" run -T --rm --no-deps migrate
after=$(inspect_schema "$next")
jq -e '.status == "current"' <<<"$after" >/dev/null ||
  fail 'Migration did not reach the candidate schema; ingress remains closed.'

if [[ $mode == install ]]; then
  compose "$next" run -T --rm --no-deps worker mkdir -p /var/lib/codomain/uploads/verified
fi
application=(web api mcp worker)
start_release() {
  compose "$1" up -d --no-deps smtp clamav-signatures clamav &&
    compose "$1" exec -T redis redis-cli DEL codomain:worker:critical-dispatch >/dev/null &&
    compose "$1" up -d --no-deps --wait --wait-timeout 90 "${application[@]}"
}
if start_release "$next"; then
  mv -- "$next" "$active"
  echo 'Candidate is ready. Ingress remains closed pending representative delivery and operator acceptance.'
  exit 0
fi

compose "$next" stop "${application[@]}"
if [[ $mode == upgrade ]]; then
  previous=$(inspect_schema "$active")
  if jq -e '.status == "current"' <<<"$previous" >/dev/null; then
    start_release "$active"
    mv -- "$next" "$state/rejected.env"
    fail 'Candidate health checks failed. Compatible services were restored; ingress remains closed for verification.'
  fi
fi
fail 'Candidate health checks failed and no compatible rollback was verified. Ingress remains closed.'
