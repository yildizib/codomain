#!/usr/bin/env bash
set -euo pipefail
: "${CODOMAIN_VERIFICATION_RUN:?Run through verification-run.ts --docker}"
: "${TMPDIR:?Missing run scratch directory}"
project=$CODOMAIN_VERIFICATION_RUN
source="${project}-source"
empty="${project}-empty"
export RESTORE_FIXTURE
RESTORE_FIXTURE=$(mktemp -d "$TMPDIR/restore-runtime.XXXXXX")
fixture=$RESTORE_FIXTURE
cp scripts/seed-restore-runtime.ts "$fixture/seed-restore-runtime.ts"
chmod 0644 "$fixture/seed-restore-runtime.ts"
cp apps/worker/test/scoped-restore-worker-fixture.ts "$fixture/"
chmod 0644 "$fixture/scoped-restore-worker-fixture.ts"
cp scripts/verify-scoped-recovery-journey.ts "$fixture/"
chmod 0644 "$fixture/verify-scoped-recovery-journey.ts"
for scope in version site account; do
  cp "apps/worker/test/scoped-$scope-restore.integration.ts" "$fixture/"
  chmod 0644 "$fixture/scoped-$scope-restore.integration.ts"
done
export RESTORE_REAL_DOCKER
RESTORE_REAL_DOCKER=$(command -v docker)
export RESTORE_COMPOSE=plugin
if ! docker compose version >/dev/null 2>&1; then RESTORE_COMPOSE=$(command -v docker-compose); fi
cleanup_source() {
  local result=$?
  if (( result != 0 )) && [[ -f $fixture/release.env ]]; then
    compose_run "$project" "$fixture/release.env" logs --no-color --tail 20 caddy api mcp worker || true
  fi
  if [[ -f $fixture/source.env ]]; then
    docker rm --force --volumes "$source-browser" "$source-recovery-worker" >/dev/null 2>&1 || true
    if (( result != 0 )); then
      compose_run "$source" "$fixture/source.env" logs --no-color --tail 20 caddy api worker || true
    fi
    compose_run "$source" "$fixture/source.env" down --volumes --remove-orphans
    test -z "$("$RESTORE_REAL_DOCKER" ps -aq --filter "label=com.docker.compose.project=$source")"
    test -z "$("$RESTORE_REAL_DOCKER" volume ls -q --filter "label=com.docker.compose.project=$source")"
  fi
}
trap cleanup_source EXIT

dockerfile=deployment/local/Dockerfile
if ! docker buildx version >/dev/null 2>&1; then
  dockerfile="$fixture/Dockerfile"
  awk '
    /^COPY --chmod=0755 / {
      print "USER root"
      sub(/ --chmod=0755/, "")
      print
      print "RUN chmod 0755 " $3
      print "USER node"
      next
    }
    { print }
  ' deployment/local/Dockerfile > "$dockerfile"
fi
for service in web api mcp worker; do
  docker build --label "org.codomain.verification.run=$project" --target "$service" \
    --tag "$project-$service:local" -f "$dockerfile" .
done
mkdir "$fixture"/{bin,backups,ledger,witness,staging,state,tls}
# This test double only substitutes local mounts for NFS and external mail/scanning.
# The fixture containers run as node; Linux CI's host UID may be different.
chmod 0777 "$fixture"/{backups,ledger,witness,staging}
openssl rand -hex 24 > "$fixture/database"
openssl rand -hex 32 > "$fixture/identity"
chmod 0644 "$fixture/database" "$fixture/identity"
openssl req -new -x509 -nodes -newkey rsa:2048 -days 1 -subj /CN=restored.codomain.test \
  -addext 'subjectAltName=DNS:restored.codomain.test,DNS:second.codomain.test,DNS:panel.codomain.test' -keyout "$fixture/tls/site.key" \
  -out "$fixture/tls/site.crt" > "$fixture/tls-fixture.log" 2>&1
chmod 0644 "$fixture/tls/"*
mkdir -m 0700 "$fixture/tls/private"
install -m 0600 "$fixture/tls/site.key" "$fixture/tls/private/site.key"
cat > "$fixture/Caddyfile" <<'EOF'
{
  auto_https disable_redirects
}
https://restored.codomain.test, https://second.codomain.test {
  tls /data/site.crt /data/site.key
  reverse_proxy api:3001 {
    rewrite /_delivery/customer
    header_up Host api
    header_up X-Codomain-Draft-Host {host}
    header_up X-Codomain-Draft-Uri {http.request.orig_uri}
  }
}
https://panel.codomain.test {
  tls /data/site.crt /data/site.key
  handle /api/* {
    reverse_proxy api:3001 {
      header_up X-Codomain-Client-IP {client_ip}
    }
  }
  handle {
    reverse_proxy web:3000
  }
}
EOF
# Keep the HTTPS fixture on the same private resolver and file-serving route
# used by the local deployment. Compose publishes only the TLS port.
awk '/^\(customer_hosts\) \{|^:8081 \{/ { emit=1 } emit { print } /^}/ { emit=0 }' \
  deployment/local/Caddyfile >> "$fixture/Caddyfile"
record=site-70b86131-6ff2-48e0-99d9-3ebc358143ef.json
printf '{"kind":"site","id":"70b86131-6ff2-48e0-99d9-3ebc358143ef","at":"2026-01-01T00:00:00.000Z"}\n' \
  > "$fixture/ledger/$record"
cp "$fixture/ledger/$record" "$fixture/witness/$record"
cat > "$fixture/nfs-double.js" <<'EOF'
export async function verifyRecoveryNfsMount() {}
export async function withRecoveryNfsMount(path, operation) {
  return operation(path);
}
EOF
cat > "$fixture/override.yml" <<EOF
services:
  web: {image: "$project-web:local"}
  api: {image: "$project-api:local"}
  mcp: {image: "$project-mcp:local"}
  worker:
    image: "$project-worker:local"
    volumes: [ &nfs "$fixture/nfs-double.js:/workspace/modules/operations/dist/infrastructure/recovery-mount.js:ro" ]
  migrate:
    image: "$project-worker:local"
    volumes:
      - *nfs
      - "$fixture/seed-restore-runtime.ts:/workspace/scripts/seed-restore-runtime.ts:ro"
  caddy:
    ports: !override ["127.0.0.1::443"]
  smtp:
    image: axllent/mailpit:v1.27.10@sha256:b1f1be18af530d939a11ee8820b379e0c88eeec204d904bfad68862adced3a5a
    environment: {MP_SMTP_BIND_ADDR: "0.0.0.0:25"}
  clamav: &scanner
    image: "$project-worker:local"
    entrypoint: ["sleep"]
    command: ["infinity"]
    healthcheck: {disable: true}
  clamav-signatures: *scanner
EOF
cat > "$fixture/restore-override.yml" <<EOF
services:
  restore-stage: &stage
    image: "$project-worker:local"
    volumes: ["$fixture/nfs-double.js:/workspace/modules/operations/dist/infrastructure/recovery-mount.js:ro"]
  restore-audit: *stage
  restore-content: {image: "$project-worker:local"}
  restore-tls:
    image: "$project-worker:local"
    volumes: ["$fixture/tls:/fixture-tls:ro"]
EOF
cat > "$fixture/backup-override.yml" <<EOF
services:
  backup: &backup
    image: "$project-worker:local"
    volumes: ["$fixture/nfs-double.js:/workspace/modules/operations/dist/infrastructure/recovery-mount.js:ro"]
  backup-retention: *backup
EOF
cat > "$fixture/bin/docker" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
# The override runs this run's own images, so the fixture releases only exist here.
if [[ "$1 ${!#}" == 'image codomain-'* ]]; then printf '%s\n' "${!#}" | cut -d: -f2; exit; fi
if [[ $1 != compose ]]; then exec "$RESTORE_REAL_DOCKER" "$@"; fi
shift
if [[ $1 == version ]]; then
  if [[ $RESTORE_COMPOSE == plugin ]]; then exec "$RESTORE_REAL_DOCKER" compose "$@"; fi
  exec "$RESTORE_COMPOSE" "$@"
fi
flags=()
extra=()
while [[ $1 == --* ]]; do
  case "$2" in
    */compose.restore.yml) extra+=(-f "$RESTORE_FIXTURE/restore-override.yml") ;;
    */compose.backup.yml) extra+=(-f "$RESTORE_FIXTURE/backup-override.yml") ;;
  esac
  flags+=("$1" "$2")
  shift 2
done
if [[ $1 != config ]]; then flags+=(-f "$RESTORE_FIXTURE/override.yml" ${extra[@]+"${extra[@]}"}); fi
if [[ $RESTORE_COMPOSE == plugin ]]; then exec "$RESTORE_REAL_DOCKER" compose "${flags[@]}" "$@"; fi
exec "$RESTORE_COMPOSE" "${flags[@]}" "$@"
EOF
cat > "$fixture/release.env" <<EOF
CODOMAIN_RELEASE=$(printf '%040d' 1)
CODOMAIN_POSTFIX_IMAGE=postfix@sha256:$(printf '%064d' 1)
CODOMAIN_PANEL_ORIGIN=https://panel.codomain.test
CODOMAIN_MCP_ORIGIN=https://mcp.codomain.test
CODOMAIN_SITE_SUFFIX=codomain.test
CODOMAIN_TERMS_VERSION=test
CODOMAIN_PRIVACY_VERSION=test
CODOMAIN_TRUSTED_PROXY_IP=172.31.237.250
CODOMAIN_BACKEND_SUBNET=172.31.237.0/24
CODOMAIN_SMTP_HOST=smtp
CODOMAIN_MAIL_FROM=no-reply@codomain.test
CODOMAIN_RECOVERY_LEDGER_DIRECTORY=$fixture/ledger
CODOMAIN_RECOVERY_WITNESS_DIRECTORY=$fixture/witness
CODOMAIN_BACKUP_DIRECTORY=$fixture/backups
CODOMAIN_RESTORE_STAGE_DIRECTORY=$fixture/staging
CODOMAIN_DB_PASSWORD_PATH=$fixture/database
CODOMAIN_IDENTITY_KEY_PATH=$fixture/identity
CODOMAIN_CADDY_CONFIG=$fixture/Caddyfile
EOF
sed 's/172\.31\.237\./172.31.238./g' "$fixture/release.env" > "$fixture/source.env"
cat > "$fixture/bin/check-delivery" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
docker compose --project-name "$1" --env-file "$2" --file deployment/production/compose.yml \
  --profile tools --profile ingress exec -T web node -e '
    Promise.all([fetch("http://api:3001/_maintenance/landing"), fetch("http://mcp:3002/mcp/health")])
      .then(([api, mcp]) => { if (api.status !== 204 || !mcp.ok) process.exitCode = 1; });
  '
EOF
chmod +x "$fixture/bin/"*
export PATH="$fixture/bin:$PATH"
export CODOMAIN_DEPLOYMENT_STATE="$fixture/state"
export CODOMAIN_BACKUP_FAILURE_ALERT=/usr/bin/false
export CODOMAIN_RESTORE_OPERATOR=disposable-fixture
export CODOMAIN_VERIFY_RESTORED_RELEASE="$fixture/bin/check-delivery"
export CODOMAIN_INTEGRATION_FIXTURE=disposable
compose_run() {
  local name=$1 settings=$2
  shift 2
  docker compose --project-name "$name" --env-file "$settings" --file deployment/production/compose.yml \
    --file deployment/production/compose.restore.yml --profile tools --profile ingress "$@"
}
fixture_data() {
  local name=$1 settings=$2
  shift 2
  compose_run "$name" "$settings" run -T --rm --no-deps -e CODOMAIN_INTEGRATION_FIXTURE \
    migrate node scripts/seed-restore-runtime.ts "$@"
}
compose_run "$source" "$fixture/source.env" up -d --wait --wait-timeout 90 postgres
compose_run "$source" "$fixture/source.env" run -T --rm --no-deps migrate
scope_ids=$(fixture_data "$source" "$fixture/source.env")
compose_run "$source" "$fixture/source.env" run -T --rm --no-deps restore-tls \
  node -e 'require("node:fs").cpSync("/fixture-tls", "/var/lib/codomain-tls", {recursive:true})'
schema=$(compose_run "$source" "$fixture/source.env" run -T --rm --no-deps migrate \
  node apps/worker/dist/release-schema.js | jq -er '.actual')
point=$(bash deployment/production/backup.sh "$source" "$fixture/source.env" "$schema" |
  sed -nE 's/^Verified recovery point ([a-f0-9-]+)\.$/\1/p')
[[ $point =~ ^[a-f0-9-]{36}$ ]]
# After the backup, the second customer is permanently deleted and the surviving
# customer's credential is revoked. The Worker records both in the independent
# ledger and its witness, which the restore must apply to the older backup.
compose_run "$source" "$fixture/source.env" run -T --rm --no-deps -e CODOMAIN_INTEGRATION_FIXTURE \
  -v "$fixture/seed-restore-runtime.ts:/workspace/scripts/seed-restore-runtime.ts:ro" \
  worker node scripts/seed-restore-runtime.ts delete-after-backup
second_files() {
  docker run --rm --user 0:0 --network none --label "com.docker.compose.project=$source" --entrypoint sh \
    -v "$1:/content:ro" "$project-worker:local" -c 'find /content/uploads/verified -type f | wc -l'
}
[[ $(second_files "${source}_file-data") == 1 ]]
start=$(date +%s)
bash deployment/production/restore.sh load "$project" "$fixture/release.env" "$point"
fixture_data "$project" "$fixture/release.env" check-deleted
[[ $(second_files "${project}_file-data") == 1 ]]
printf '%s\n' 'PASS: the account deleted and the credential revoked after the backup are absent and unusable after loading it.'
[[ $(compose_run "$project" "$fixture/release.env" exec -T redis redis-cli DBSIZE) == 0 ]]
cutover() {
  bash deployment/production/restore-cutover.sh --owner-approved "$1" \
    "$empty" "$fixture/release.env" "$project" "$fixture/release.env"
}
cutover switch
test -z "$(docker ps -q --filter "label=com.docker.compose.project=$project" --filter label=com.docker.compose.service=caddy)"
cutover admit
port=$(compose_run "$project" "$fixture/release.env" port caddy 443 | awk -F: '{print $NF}')
response=$(curl --fail --silent --show-error --retry 8 --retry-connrefused \
  --resolve "restored.codomain.test:$port:127.0.0.1" --cacert "$fixture/tls/site.crt" \
  "https://restored.codomain.test:$port/")
[[ $response == 'Restored customer content' ]]
deleted_status=$(curl --silent --show-error --output "$fixture/deleted-response" --write-out '%{http_code}' \
  --resolve "second.codomain.test:$port:127.0.0.1" --cacert "$fixture/tls/site.crt" \
  "https://second.codomain.test:$port/")
[[ $deleted_status == 404 ]]
if grep -q 'Second customer content' "$fixture/deleted-response"; then exit 1; fi
test -s "$fixture/state/$project/cutover-audit-ids"
printf 'PASS: point=%s clean restore=%s seconds, fresh Redis, verified TLS and published customer bytes.\n' \
  "$point" "$(( $(date +%s) - start ))"

# Back up the restored system after its ingress has run, then restore that backup.
tls_inventory() {
  docker run --rm --user 0:0 --network none --label "com.docker.compose.project=$project" --entrypoint sh \
    -v "${project}_caddy-data:/tls:ro" "$project-worker:local" \
    -c 'cd /tls && find . -type f -exec sha256sum {} +' | LC_ALL=C sort
}
compose_run "$project" "$fixture/release.env" stop caddy worker mcp api
restored_point=$(bash deployment/production/backup.sh "$project" "$fixture/release.env" "$schema" "$point" |
  sed -nE 's/^Verified recovery point ([a-f0-9-]+)\.$/\1/p')
[[ $restored_point =~ ^[a-f0-9-]{36}$ ]]
tls_inventory > "$fixture/tls-before"
grep -q ' \./caddy/' "$fixture/tls-before"
grep -q ' \./private/site\.key$' "$fixture/tls-before"
compose_run "$project" "$fixture/release.env" down --volumes --remove-orphans
mkdir "$fixture/reloaded-state"
CODOMAIN_DEPLOYMENT_STATE="$fixture/reloaded-state" \
  bash deployment/production/restore.sh load "$project" "$fixture/release.env" "$restored_point"
tls_inventory > "$fixture/tls-after"
diff "$fixture/tls-before" "$fixture/tls-after"
printf '%s\n' 'PASS: a restored system can be backed up after ingress ran, and that backup restores the exact TLS storage.'

compose_run "$project" "$fixture/release.env" down --volumes --remove-orphans
export CODOMAIN_DEPLOYMENT_STATE="$fixture/occupied-state"
mkdir -p "$CODOMAIN_DEPLOYMENT_STATE/$source"
cp "$fixture/source.env" "$CODOMAIN_DEPLOYMENT_STATE/$source/active.env"
printf '%s\n' "$source" > "$CODOMAIN_DEPLOYMENT_STATE/active-project"
fixture_data "$source" "$fixture/source.env" advance-floor
compose_run "$source" "$fixture/source.env" up -d --no-deps --wait --wait-timeout 90 redis
bash deployment/production/restore.sh load "$project" "$fixture/release.env" "$point"
private_address() {
  docker inspect "$1-$2-1" |
    jq -er --arg network "${1}_backend" '.[0].NetworkSettings.Networks[$network].IPAddress | select(length > 0)'
}
current_address=$(private_address "$source" postgres)
archived_address=$(private_address "$project" postgres)
current_redis=$(private_address "$source" redis)
scoped_preview() {
  jq -c --arg scope "$1" 'if $scope == "account" then del(.siteId, .versionId)
    elif $scope == "site" then del(.versionId) else . end | .scope = $scope' <<<"$scope_ids" |
    docker run --rm -i --user 0:0 --label "com.docker.compose.project=$project" \
      --network "${source}_backend" --network "${project}_backend" \
      -e "CODOMAIN_DB_HOST=$current_address" \
      -e "CODOMAIN_SCOPED_RESTORE_SOURCE_HOST=$archived_address" \
      -e "CODOMAIN_REDIS_HOST=$current_redis" \
      -e CODOMAIN_DB_PASSWORD_FILE=/fixture-password \
      -v "$fixture/database:/fixture-password:ro" \
      -v "$fixture/ledger:/fixture-ledger:ro" \
      -v "$fixture/witness:/fixture-witness:ro" \
      -v "$CODOMAIN_DEPLOYMENT_STATE/$project:/fixture-state:ro" \
      -v "$fixture/nfs-double.js:/workspace/modules/operations/dist/infrastructure/recovery-mount.js:ro" \
      "$project-worker:local" sh -ec '
        export CODOMAIN_SCOPED_RESTORE_SOURCE_PASSWORD="$CODOMAIN_DB_PASSWORD"
        exec node apps/worker/dist/preview-scoped-restore.js /fixture-state /fixture-ledger /fixture-witness --publish
      '
}
manifest=$(jq -er '.manifestSha256' "$CODOMAIN_DEPLOYMENT_STATE/$project/load-complete")
for scope in account site version; do
  preview=$(scoped_preview "$scope")
  jq -e --arg scope "$scope" --arg manifest "$manifest" \
    '.target.scope == $scope and .backupManifestSha256 == $manifest and
     (.previewSha256 | test("^[a-f0-9]{64}$")) and
     (.sites | length == 1) and .sites[0].minimumVersionFloor == 7 and
     .sites[0].versions[0].files == {added:["index.html"],removed:["current-only.html"],replaced:[]}' <<<"$preview" >/dev/null
  key="codomain:admin:scoped-restore-preview:$(jq -er '.previewSha256' <<<"$preview")"
  [[ $(compose_run "$source" "$fixture/source.env" exec -T redis redis-cli GET "$key") == "$preview" ]]
  ttl=$(compose_run "$source" "$fixture/source.env" exec -T redis redis-cli TTL "$key")
  (( ttl > 0 && ttl <= 900 ))
done
printf '%s\n' 'PASS: scoped account, site and version previews report live file loss and publish to current Redis with expiry.'
scope_account=$(jq -er '.accountId' <<<"$scope_ids")
scope_site=$(jq -er '.siteId' <<<"$scope_ids")
scope_version=$(jq -er '.versionId' <<<"$scope_ids")
for scope in version site account; do
  docker run --rm --user 0:0 --label "com.docker.compose.project=$project" \
    --network "${source}_backend" --network "${project}_backend" \
    -e "CODOMAIN_DB_HOST=$current_address" \
    -e "CODOMAIN_SCOPED_RESTORE_SOURCE_HOST=$archived_address" \
    -e "CODOMAIN_REDIS_HOST=$current_redis" -e CODOMAIN_INTEGRATION_FIXTURE \
    -e CODOMAIN_DB_PASSWORD_FILE=/fixture-password \
    -v "$fixture/database:/fixture-password:ro" \
    -v "$fixture/ledger:/fixture-ledger:ro" \
    -v "$fixture/witness:/fixture-witness:ro" \
    -v "$fixture/backups:/fixture-backups" \
    -v "$CODOMAIN_DEPLOYMENT_STATE:/fixture-deployment" \
    -v "${source}_file-data:/current-content" \
    -v "${project}_file-data:/archived-content:ro" \
    -v "$fixture/nfs-double.js:/workspace/modules/operations/dist/infrastructure/recovery-mount.js:ro" \
    -v "$fixture/scoped-restore-worker-fixture.ts:/workspace/apps/worker/test/scoped-restore-worker-fixture.ts:ro" \
    -v "$fixture/scoped-$scope-restore.integration.ts:/workspace/apps/worker/test/scoped-$scope-restore.integration.ts:ro" \
    "$project-worker:local" sh -ec '
      export CODOMAIN_SCOPED_RESTORE_SOURCE_PASSWORD="$CODOMAIN_DB_PASSWORD"
      exec node "apps/worker/test/$0" "$@"
    ' "scoped-$scope-restore.integration.ts" "/fixture-deployment/$project" "$scope_account" "$scope_site" "$scope_version"
done
# An administrator recovers a lost live page in the panel, over the same HTTPS
# ingress that serves the customer's site.
journey() {
  docker run --rm -i --label "com.docker.compose.project=$source" \
    -e CODOMAIN_INTEGRATION_FIXTURE \
    -v "$fixture/verify-scoped-recovery-journey.ts:/workspace/scripts/verify-scoped-recovery-journey.ts:ro" \
    "$@"
}
backup_journey() {
  journey --network none --user 0:0 -v "$fixture/backups:/fixture-backups" "$project-worker:local" \
    node scripts/verify-scoped-recovery-journey.ts "$1" /fixture-backups/scoped-restores "${@:2}"
}
fixture_data "$source" "$fixture/source.env" lose-live-page
# The scoped checks above ran as root. The recovery Worker and retention below
# run as the image's user, which must own what they share with the application.
docker run --rm --user 0:0 --label "com.docker.compose.project=$source" --entrypoint chown \
  -v "$fixture/backups:/fixture-backups" -v "${source}_file-data:/current-content" \
  "$project-worker:local" -R node:node /fixture-backups/scoped-restores /current-content/uploads
chmod a+rwx "$CODOMAIN_DEPLOYMENT_STATE"
chmod -R a+rX "$CODOMAIN_DEPLOYMENT_STATE/$project"
compose_run "$source" "$fixture/source.env" up -d --no-deps --wait --wait-timeout 120 smtp api web worker caddy
setup_token=$(compose_run "$source" "$fixture/source.env" exec -T worker codomain-with-secrets node apps/worker/dist/admin-bootstrap.js)
jq -c 'del(.versionId) | .scope = "site"' <<<"$scope_ids" |
  docker run --rm -i --name "$source-recovery-worker" \
    --label "com.docker.compose.project=$source" \
    --network "${source}_backend" --network "${project}_backend" \
    -e "CODOMAIN_DB_HOST=$current_address" \
    -e "CODOMAIN_SCOPED_RESTORE_SOURCE_HOST=$archived_address" \
    -e "CODOMAIN_REDIS_HOST=$current_redis" \
    -e CODOMAIN_DB_PASSWORD_FILE=/fixture-password \
    -v "$fixture/database:/fixture-password:ro" \
    -v "$fixture/ledger:/fixture-ledger:ro" \
    -v "$fixture/witness:/fixture-witness:ro" \
    -v "$fixture/backups:/fixture-backups" \
    -v "$CODOMAIN_DEPLOYMENT_STATE:/fixture-deployment" \
    -v "${source}_file-data:/current-content" \
    -v "${project}_file-data:/archived-content:ro" \
    -v "$fixture/nfs-double.js:/workspace/modules/operations/dist/infrastructure/recovery-mount.js:ro" \
    "$project-worker:local" sh -ec '
      export CODOMAIN_SCOPED_RESTORE_SOURCE_PASSWORD="$CODOMAIN_DB_PASSWORD"
      exec node apps/worker/dist/preview-scoped-restore.js "$0" /fixture-ledger /fixture-witness \
        --serve /fixture-backups /current-content/uploads /archived-content/uploads
    ' "/fixture-deployment/$project" > "$fixture/recovery-worker.log" &
recovery_worker=$!
for _ in {1..60}; do
  if [[ -s $fixture/recovery-worker.log ]] || ! kill -0 "$recovery_worker" 2>/dev/null; then break; fi
  sleep 1
done
docker run -d --name "$source-browser" --label "com.docker.compose.project=$source" \
  --network "${source}_backend" \
  --add-host panel.codomain.test:172.31.238.250 --add-host restored.codomain.test:172.31.238.250 \
  chromedp/headless-shell@sha256:4e0b5aa7371da0f37d5aec4287254ee074753ad220a25206332a11459ae2e0b0 \
  --ignore-certificate-errors >/dev/null
panel_backup=$(head -n 1 "$fixture/recovery-worker.log" |
  jq -c --arg token "$setup_token" '{token: $token, preview: .}' |
  journey --network "container:$source-browser" -e NODE_EXTRA_CA_CERTS=/fixture-tls/site.crt \
    -v "$fixture/tls:/fixture-tls:ro" "$project-worker:local" \
    node scripts/verify-scoped-recovery-journey.ts panel)
wait "$recovery_worker"
docker rm --force --volumes "$source-browser" >/dev/null
backup=$(tail -n 1 "$fixture/recovery-worker.log" | jq -ec '.backup')
backup_id=$(jq -er '.id' <<<"$backup")
[[ $panel_backup == "$backup_id" ]]
backup_journey verify-backup "$backup_id" "$(jq -er '.sha256' <<<"$backup")"
printf '%s\n' 'PASS: panel preview, email code and recovery returned the lost live page over HTTPS; the prior state has a verified backup.'

aged=$(backup_journey age-other-backups "$backup_id")
run_retention() {
  docker compose --project-name "$source" --env-file "$fixture/source.env" \
    --file deployment/production/compose.yml --file deployment/production/compose.backup.yml \
    --profile tools --profile ingress run -T --rm --no-deps backup-retention \
    node apps/worker/dist/prune-recovery-points.js --destination /var/lib/codomain-backups
}
pruned=$(run_retention)
grep -q "^Removed $aged scoped restore backups older than 30 days" <<<"$pruned"
backup_journey verify-backup "$backup_id" "$(jq -er '.sha256' <<<"$backup")"
printf 'PASS: retention removed %s scoped backups older than 30 days and kept the current one restorable.\n' "$aged"
compose_run "$source" "$fixture/source.env" rm --stop --force caddy web api worker smtp
# Ingress has run, so the TLS volume now holds Caddy's root-only storage.
docker run --rm --user 0:0 --label "com.docker.compose.project=$source" --entrypoint sh \
  -v "${source}_caddy-data:/tls:ro" "$project-worker:local" \
  -c 'cd /tls && find caddy -type f | sed "s|^|tls/|"' | LC_ALL=C sort > "$fixture/caddy-storage"
[[ -s $fixture/caddy-storage ]]

occupied_cutover() {
  bash deployment/production/restore-cutover.sh --owner-approved "$1" \
    "$source" "$fixture/source.env" "$project" "$fixture/release.env"
}
occupied_cutover switch
grep -Eq '^Verified recovery point [a-f0-9-]{36}\.$' \
  "$CODOMAIN_DEPLOYMENT_STATE/$project/pre-restore-backup.log"
occupied_point=$(sed -nE 's/^Verified recovery point ([a-f0-9-]{36})\.$/\1/p' \
  "$CODOMAIN_DEPLOYMENT_STATE/$project/pre-restore-backup.log")
docker run --rm --user 0:0 --label "com.docker.compose.project=$source" --entrypoint cat \
  -v "$fixture/backups:/backups:ro" "$project-worker:local" "/backups/manifests/$occupied_point.json" |
  jq -r '.files | keys[] | select(startswith("tls/caddy/"))' | LC_ALL=C sort > "$fixture/archived-caddy-storage"
diff "$fixture/caddy-storage" "$fixture/archived-caddy-storage"
printf '%s\n' 'PASS: the backup taken after ingress ran contains all of the private Caddy storage.'
grep -q '^Removed 0 expired recovery points' <<<"$(run_retention)"
printf '%s\n' 'PASS: retention keeps the backup taken after ingress ran.'
fixture_data "$project" "$fixture/release.env" check-floor
[[ $(cat "$CODOMAIN_DEPLOYMENT_STATE/active-project") == "$project" ]]
occupied_cutover switch-back
[[ $(cat "$CODOMAIN_DEPLOYMENT_STATE/active-project") == "$source" ]]
fixture_data "$source" "$fixture/source.env" check-floor
for name in "$project" "$source"; do
  test -z "$(docker ps -q --filter "label=com.docker.compose.project=$name" --filter label=com.docker.compose.service=caddy)"
done
printf '%s\n' 'PASS: occupied-target incremental backup, preserved version floor and switch-back with ingress closed.'
