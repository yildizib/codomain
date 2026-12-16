#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 3 || ${1:-} != inspect || ! ${2:-} =~ ^[a-z][a-z0-9-]+$ ]]; then
  echo 'Usage: restore.sh inspect PROJECT RELEASE_ENV' >&2
  exit 2
fi
project=$2
settings=$3
directory=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
: "${CODOMAIN_DEPLOYMENT_STATE:?Set the protected deployment state directory}"
if [[ $CODOMAIN_DEPLOYMENT_STATE != /* || ! -d $CODOMAIN_DEPLOYMENT_STATE ||
      ! -r $CODOMAIN_DEPLOYMENT_STATE || ! -x $CODOMAIN_DEPLOYMENT_STATE ]]; then
  echo 'The deployment state directory cannot be inspected.' >&2
  exit 1
fi

compose_settings=$(grep -hoE '\$\{CODOMAIN_[A-Z_]+:' "$directory/compose.yml" |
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
    --file "$directory/compose.yml" --profile tools --profile ingress "$@"
)

config=$(compose config --format json)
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
