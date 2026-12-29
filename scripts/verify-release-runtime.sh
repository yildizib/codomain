#!/usr/bin/env bash
set -euo pipefail

: "${CODOMAIN_VERIFICATION_RUN:?Run this script through verification-run.ts}"
export RELEASE_FIXTURE
RELEASE_FIXTURE=$(mktemp -d "${TMPDIR:?Missing run scratch directory}/release-runtime.XXXXXX")
trap 'find "$RELEASE_FIXTURE" -depth -delete' EXIT
export RELEASE_DOCKER
RELEASE_DOCKER=$(command -v docker)
export RELEASE_COMPOSE
if docker compose version >/dev/null 2>&1; then
  RELEASE_COMPOSE=plugin
else
  RELEASE_COMPOSE=$(command -v docker-compose)
fi
project=$CODOMAIN_VERIFICATION_RUN
export RELEASE_PROJECT=$project

for service in web api mcp worker; do
  docker build --label "org.codomain.verification.run=$project" \
    --file deployment/local/Dockerfile --target "$service" \
    --tag "$project-$service:local" .
done

mkdir "$RELEASE_FIXTURE/bin" "$RELEASE_FIXTURE/state" "$RELEASE_FIXTURE/ledger" "$RELEASE_FIXTURE/witness"
chmod 0777 "$RELEASE_FIXTURE/ledger" "$RELEASE_FIXTURE/witness"
fixture="$RELEASE_FIXTURE"
openssl rand -hex 24 > "$fixture/database"
openssl rand -hex 32 > "$fixture/identity"
# Synthetic keys only: the PostgreSQL and node container users must both be
# able to read their respective mounts regardless of the CI host uid.
chmod 0644 "$fixture/database" "$fixture/identity"
printf ':8080 {\n respond 204\n}\n' > "$fixture/Caddyfile"

cat > "$fixture/release.env" <<EOF
CODOMAIN_RELEASE=$(printf '%040d' 1)
CODOMAIN_POSTFIX_IMAGE=postfix@sha256:$(printf '%064d' 1)
CODOMAIN_PANEL_ORIGIN=https://panel.codomain.test
CODOMAIN_MCP_ORIGIN=https://mcp.codomain.test
CODOMAIN_SITE_SUFFIX=codomain.test
CODOMAIN_TERMS_VERSION=test
CODOMAIN_PRIVACY_VERSION=test
CODOMAIN_TRUSTED_PROXY_IP=172.31.237.2
CODOMAIN_BACKEND_SUBNET=172.31.237.0/24
CODOMAIN_SMTP_HOST=smtp
CODOMAIN_MAIL_FROM=no-reply@codomain.test
CODOMAIN_RECOVERY_LEDGER_DIRECTORY=$fixture/ledger
CODOMAIN_RECOVERY_WITNESS_DIRECTORY=$fixture/witness
CODOMAIN_DB_PASSWORD_PATH=$fixture/database
CODOMAIN_IDENTITY_KEY_PATH=$fixture/identity
CODOMAIN_CADDY_CONFIG=$fixture/Caddyfile
EOF
sed "s/^CODOMAIN_RELEASE=.*/CODOMAIN_RELEASE=$(printf '%040d' 2)/" \
  "$fixture/release.env" > "$fixture/unhealthy.env"

cat > "$fixture/override.yml" <<EOF
services:
  web: {image: "$project-web:local"}
  api: {image: "$project-api:local"}
  mcp: {image: "$project-mcp:local"}
  worker: {image: "$project-worker:local"}
  migrate: {image: "$project-worker:local"}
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
cat > "$fixture/unhealthy.yml" <<'EOF'
services:
  web:
    healthcheck:
      test: ["CMD", "false"]
      interval: 1s
      retries: 2
EOF

cat > "$fixture/bin/docker" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
# The override runs this run's own images, so the fixture releases only exist here.
if [[ "$1 ${!#}" == 'image codomain-'* ]]; then printf '%s\n' "${!#}" | cut -d: -f2; exit; fi
if [[ $1 != compose ]]; then exec "$RELEASE_DOCKER" "$@"; fi
shift
flags=()
while [[ $1 == --* ]]; do
  if [[ $1 == --env-file ]]; then settings=$2; fi
  flags+=("$1" "$2")
  shift 2
done
if [[ $1 != config ]]; then
  flags+=(-f "$RELEASE_FIXTURE/override.yml")
  if grep -Eqs '^CODOMAIN_RELEASE=.*2$' "$settings"; then
    flags+=(-f "$RELEASE_FIXTURE/unhealthy.yml")
  fi
fi
if [[ $RELEASE_COMPOSE == plugin ]]; then
  exec "$RELEASE_DOCKER" compose "${flags[@]}" "$@"
fi
exec "$RELEASE_COMPOSE" "${flags[@]}" "$@"
EOF
cat > "$fixture/bin/verify-backup" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
[[ $1 == "$RELEASE_PROJECT" && -r $2 && $3 =~ ^[0-9a-f]{64}$ ]]
printf '%s\n' "$3" > "$RELEASE_FIXTURE/verified-backup-fixture"
EOF
chmod +x "$fixture/bin/"*
export PATH="$fixture/bin:$PATH"
export CODOMAIN_DEPLOYMENT_STATE="$fixture/state"
export CODOMAIN_VERIFY_DEPLOYMENT_BACKUP="$fixture/bin/verify-backup"

deploy() {
  bash deployment/production/deploy.sh --owner-approved "$1" "$project" "$2"
}
deploy install "$fixture/release.env"
deploy upgrade "$fixture/release.env"
test -s "$fixture/verified-backup-fixture"
if deploy upgrade "$fixture/unhealthy.env"; then
  echo 'Unhealthy fixture was accepted.' >&2
  exit 1
fi
cmp "$fixture/release.env" "$fixture/state/$project/active.env"
cmp "$fixture/unhealthy.env" "$fixture/state/$project/rejected.env"
for service in web api mcp worker; do
  container=$(docker ps -q --filter "label=com.docker.compose.project=$project" \
    --filter "label=com.docker.compose.service=$service")
  test -n "$container"
  test "$(docker inspect --format '{{.State.Health.Status}}' "$container")" = healthy
done
test -z "$(docker ps -q --filter "label=com.docker.compose.project=$project" \
  --filter "label=com.docker.compose.service=caddy")"
echo 'PASS: real release containers installed, upgraded and restored all four healthy prior services after a candidate readiness failure.'
