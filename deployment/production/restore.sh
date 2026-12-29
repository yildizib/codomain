#!/usr/bin/env bash
set -euo pipefail
selector='^([a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}|[0-9]{4}-[0-9]{2}-[0-9]{2}(T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{3})?Z)?)$'

if [[ ! ${2:-} =~ ^[a-z][a-z0-9-]+$ ]] ||
  ! { [[ ${1:-} == inspect && $# -eq 3 ]] ||
      [[ ${1:-} =~ ^(stage|load)$ && $# -eq 4 && ${4:-} =~ $selector ]]; }; then
  echo 'Usage: restore.sh inspect PROJECT RELEASE_ENV | stage PROJECT RELEASE_ENV POINT_ID_OR_UTC_DATE | load ISOLATED_PROJECT RELEASE_ENV POINT_ID_OR_UTC_DATE' >&2
  exit 2
fi
project=$2
settings=$3
directory=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
compose_files=(--file "$directory/compose.yml")
files=("$directory/compose.yml")
if [[ $1 != inspect ]]; then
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
stage_point() (
  set -e
  local point=$1 witness staged parent
  witness=$(compose run -T --rm --no-deps restore-stage \
    node apps/worker/dist/recovery-ledger-checkpoint.js \
    --directory /var/lib/codomain-recovery --witness /var/lib/codomain-recovery-witness)
  jq -e '.verified == true' <<<"$witness" >/dev/null
  staged=$(compose run -T --rm --no-deps restore-stage \
    node apps/worker/dist/stage-recovery-point.js \
    --source /var/lib/codomain-backups --point "$point" \
    --destination /var/lib/codomain-restore-stage)
  parent=$(jq -er '.services["restore-stage"].volumes[] | select(.target == "/var/lib/codomain-restore-stage") | .source' <<<"$config")
  jq -e --arg parent "$parent" --arg point "$point" \
    'select((.id == $point or .requested == $point) and
     (.id | test("^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$")) and
     (.directory | test("^/var/lib/codomain-restore-stage/codomain-restore-[A-Za-z0-9]+$"))) |
     .directory = ($parent + "/" + (.directory | split("/") | last))' <<<"$staged"
)
if [[ $1 == stage ]]; then
  stage_point "$4"
  exit
fi
: "${CODOMAIN_DEPLOYMENT_STATE:?Set the protected deployment state directory}"
if [[ $CODOMAIN_DEPLOYMENT_STATE != /* || ! -d $CODOMAIN_DEPLOYMENT_STATE ||
      ! -r $CODOMAIN_DEPLOYMENT_STATE || ! -x $CODOMAIN_DEPLOYMENT_STATE ]]; then
  echo 'The deployment state directory cannot be inspected.' >&2
  exit 1
fi
state="$CODOMAIN_DEPLOYMENT_STATE/$project"
if [[ $1 == load ]]; then
  lock="$CODOMAIN_DEPLOYMENT_STATE/.operation-$project"
  mkdir "$lock" || { echo 'The restore project is already in use.' >&2; exit 1; }
  trap 'rmdir "$lock"' EXIT
  if [[ $(bash "$directory/restore.sh" inspect "$project" "$settings") != empty ]]; then
    echo 'The isolated restore project could not be verified empty.' >&2
    exit 1
  fi
  parent=$(jq -er '.services["restore-content"].volumes[] | select(.target == "/var/lib/codomain-restore-stage") | .source' <<<"$config")
  receipt=$(stage_point "$4")
  point=$(jq -er '.id' <<<"$receipt")
  staged=$(jq -er '.directory' <<<"$receipt")
  schema=$(jq -er '.schema | select(test("^[a-f0-9]{64}$"))' <<<"$receipt")
  manifest=$(jq -er '.manifestSha256 | select(test("^[a-f0-9]{64}$"))' <<<"$receipt")
  caddy_config=$(jq -er '.services.caddy.volumes[] | select(.target == "/etc/caddy/Caddyfile" and .read_only) | .source' <<<"$config")
  [[ ${staged%/*} == "$parent" ]] || { echo 'The staged recovery location changed.' >&2; exit 1; }
  mount_path="/var/lib/codomain-restore-stage/${staged##*/}"
  archived_caddy_sha=$(compose run -T --rm --no-deps restore-stage cat "$mount_path/configuration/Caddyfile" |
    openssl dgst -sha256 -r | awk '{print $1}')
  caddy_sha=$(openssl dgst -sha256 -r < "$caddy_config" | awk '{print $1}')
  if [[ $archived_caddy_sha != "$caddy_sha" || ! -s $caddy_config ]]; then
    echo 'The reviewed Caddy configuration does not match the recovery point.' >&2
    exit 1
  fi
  umask 077
  mkdir "$state"
  printf '%s\n' "$receipt" > "$state/restore-in-progress"
  compose up -d --wait --wait-timeout 90 postgres redis
  compose run -T --rm --no-deps restore-stage cat "$mount_path/database.dump" |
    compose exec -T postgres pg_restore --exit-on-error --single-transaction \
      --no-owner --no-privileges --username=codomain --dbname=codomain
  reconciled=$(compose run -T --rm --no-deps migrate node apps/worker/dist/reconcile-restored-access.js \
    /var/lib/codomain-recovery /var/lib/codomain-recovery-witness "$schema")
  jq -er '.ledgerSha256 | select(test("^[a-f0-9]{64}$"))' <<<"$reconciled" > "$state/reconciled-ledger"
  compose run -T --rm --no-deps restore-content node --input-type=module -e '
    import { cp } from "node:fs/promises";
    const staged = `/var/lib/codomain-restore-stage/${process.argv[1]}`;
    const options = { recursive: true, force: false, errorOnExist: true };
    await cp(`${staged}/content`, "/var/lib/codomain/uploads/verified", options);
  ' "${staged##*/}"
  compose run -T --rm --no-deps restore-tls node --input-type=module -e '
    import { cp, readdir } from "node:fs/promises";
    const staged = `/var/lib/codomain-restore-stage/${process.argv[1]}/tls`;
    const target = "/var/lib/codomain-tls";
    if ((await readdir(target)).length) throw new Error("The TLS volume is not empty.");
    for (const name of await readdir(staged)) {
      await cp(`${staged}/${name}`, `${target}/${name}`, {
        recursive: true, force: false, errorOnExist: true,
      });
    }
  ' "${staged##*/}"
  load_id=$(compose run -T --rm --no-deps migrate node apps/worker/dist/verify-restored-content.js \
    --record-load "$point" "$manifest")
  if [[ ! $load_id =~ ^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$ ]]; then
    echo 'The isolated database did not record a verified load.' >&2
    exit 1
  fi
  configuration_sha=$(jq -cS . <<<"$config" | openssl dgst -sha256 -r | awk '{print $1}')
  jq -n --arg point "$point" --arg config "$configuration_sha" \
    --arg ledger "$(cat "$state/reconciled-ledger")" \
    --arg manifest "$manifest" \
    --arg load "$load_id" \
    --arg caddy "$caddy_sha" \
    '{point: $point, manifestSha256: $manifest, loadId: $load, configurationSha256: $config, ledgerSha256: $ledger, caddySha256: $caddy}' > "$state/.load-complete"
  mv -- "$state/.load-complete" "$state/load-complete"
  printf '%s\n' 'loaded; ingress remains closed'
  exit 0
fi
data_names=$(jq -er '
  [.volumes["postgres-data"].name, .volumes["file-data"].name, .volumes["redis-data"].name,
   .volumes["caddy-data"].name, .volumes["caddy-config"].name]
  | if all(.[]; type == "string" and length > 0) and (unique | length == 5)
    then .[] else error("Cannot identify distinct restore target volumes.") end
' <<<"$config")
containers=$(docker ps -aq --filter "label=com.docker.compose.project=$project")
project_volumes=$(docker volume ls -q --filter "label=com.docker.compose.project=$project")
volumes=$(docker volume ls -q)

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
