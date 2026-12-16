#!/usr/bin/env bash
set -euo pipefail

if [[ ! ${2:-} =~ ^[a-z][a-z0-9-]+$ ]] ||
  ! { [[ ${1:-} == inspect && $# -eq 3 ]] ||
      [[ ${1:-} == stage && $# -eq 4 && ${4:-} =~ ^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$ ]]; }; then
  echo 'Usage: restore.sh inspect PROJECT RELEASE_ENV | stage PROJECT RELEASE_ENV POINT_ID' >&2
  exit 2
fi
project=$2
settings=$3
directory=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
compose_files=(--file "$directory/compose.yml")
files=("$directory/compose.yml")
if [[ $1 == stage ]]; then
  compose_files+=(--file "$directory/compose.restore.yml")
  files+=("$directory/compose.restore.yml")
fi
compose_settings=$(grep -hoE '\$\{CODOMAIN_[A-Z_]+:' "${files[@]}" |
  cut -c3- | tr -d : | sort -u)
if docker compose version >/dev/null 2>&1; then
  compose_cli=(docker compose)
else
  compose_cli=(docker-compose)
fi
compose() (
  local setting
  while IFS= read -r setting; do
    unset "$setting"
  done <<<"$compose_settings"
  "${compose_cli[@]}" --project-name "$project" --env-file "$settings" \
    "${compose_files[@]}" --profile tools --profile ingress "$@"
)

config=$(compose config --format json)
if [[ $1 == stage ]]; then
  witness=$(compose run -T --rm --no-deps restore-stage \
    node apps/worker/dist/recovery-ledger-checkpoint.js \
    --directory /var/lib/codomain-recovery --witness /var/lib/codomain-recovery-witness)
  jq -e '.verified == true' <<<"$witness" >/dev/null
  staged=$(compose run -T --rm --no-deps restore-stage \
    node apps/worker/dist/stage-recovery-point.js \
    --source /var/lib/codomain-backups --point "$4" \
    --destination /var/lib/codomain-restore-stage)
  parent=$(jq -er '.services["restore-stage"].volumes[] | select(.target == "/var/lib/codomain-restore-stage") | .source' <<<"$config")
  jq -e --arg parent "$parent" --arg id "$4" \
    'select(.id == $id and (.directory | test("^/var/lib/codomain-restore-stage/codomain-restore-[A-Za-z0-9]+$"))) |
     .directory = ($parent + "/" + (.directory | split("/") | last))' <<<"$staged"
  exit 0
fi
: "${CODOMAIN_DEPLOYMENT_STATE:?Set the protected deployment state directory}"
if [[ $CODOMAIN_DEPLOYMENT_STATE != /* || ! -d $CODOMAIN_DEPLOYMENT_STATE ||
      ! -r $CODOMAIN_DEPLOYMENT_STATE || ! -x $CODOMAIN_DEPLOYMENT_STATE ]]; then
  echo 'The deployment state directory cannot be inspected.' >&2
  exit 1
fi
data_names=$(jq -er '
  [.volumes["postgres-data"].name, .volumes["file-data"].name, .volumes["redis-data"].name]
  | if all(.[]; type == "string" and length > 0) and (unique | length == 3)
    then .[] else error("Cannot identify distinct restore target volumes.") end
' <<<"$config")
containers=$(docker ps -aq --filter "label=com.docker.compose.project=$project")
project_volumes=$(docker volume ls -q --filter "label=com.docker.compose.project=$project")
volumes=$(docker volume ls -q)
state="$CODOMAIN_DEPLOYMENT_STATE/$project"

if [[ -e $state || -L $state || -n $containers || -n $project_volumes ]]; then
  printf '%s\n' occupied
  exit 0
fi
while IFS= read -r name; do
  if grep -Fxq -- "$name" <<<"$volumes"; then
    printf '%s\n' occupied
    exit 0
  fi
done <<<"$data_names"
printf '%s\n' empty
