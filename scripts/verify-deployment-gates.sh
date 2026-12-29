#!/usr/bin/env bash
set -euo pipefail

root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
# PostgreSQL's first start runs a temporary server that answers only on the local
# socket. A socket check calls it ready, and the first migration then fails.
for file in deployment/local/compose.yml deployment/production/compose.yml; do
  if ! grep 'test:.*pg_isready' "$file" | grep -Eq -- '-h"?,? "?127\.0\.0\.1'; then
    echo "$file must check PostgreSQL over TCP." >&2
    exit 1
  fi
done
export FIXTURE=$root
export CODOMAIN_DEPLOYMENT_STATE="$root/state"
mkdir "$root/bin" "$root/state" "$root/ledger" "$root/witness"
export PATH="$root/bin:$PATH"
printf '%048d\n' 0 > "$root/database"
printf '%064d\n' 0 > "$root/identity"
touch "$root/Caddyfile"
printf 'candidate\n' > "$root/current.env"

node --input-type=module > "$root/model" <<'NODE'
const root = process.env.FIXTURE;
const image = service => `codomain-${service}:${"a".repeat(40)}`;
const services = Object.fromEntries(["web", "api", "mcp", "worker", "migrate", "clamav", "clamav-signatures", "smtp", "caddy"].map(service => [service, { image: image(service) }]));
services.migrate.image = services.worker.image;
services.clamav.image = services["clamav-signatures"].image = image("scanner");
services.smtp.image = `postfix@sha256:${"a".repeat(64)}`;
services.api.environment = {
  CODOMAIN_PANEL_ORIGIN: "https://panel.codomain.test",
  CODOMAIN_MCP_ORIGIN: "https://mcp.codomain.test",
  CODOMAIN_SITE_SUFFIX: "codomain.test",
  CODOMAIN_TRUSTED_PROXY_IP: "172.31.0.2",
};
services.worker.volumes = [
  { target: "/var/lib/codomain-recovery", source: `${root}/ledger` },
  { target: "/var/lib/codomain-recovery-witness", source: `${root}/witness` },
];
services.caddy.volumes = [{ target: "/etc/caddy/Caddyfile", source: `${root}/Caddyfile` }];
const secrets = { database_password: { file: `${root}/database` }, identity_key: { file: `${root}/identity` } };
for (const service of Object.values(services))
  if (service.image.startsWith("codomain-")) service.pull_policy = "never";
console.log(JSON.stringify({ services, secrets }));
NODE

cat > "$root/bin/docker" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
if [[ $1 == ps || $1 == volume ]]; then
  if [[ $SCENARIO == occupied ]]; then echo 'existing-resource'; fi
  exit 0
fi
if [[ $1 == image ]]; then
  if [[ $SCENARIO == missing-image && ${!#} == codomain-mcp:* ]]; then exit 1; fi
  if [[ $SCENARIO == wrong-image && ${!#} == codomain-mcp:* ]]; then printf '%040d\n' 0; exit 0; fi
  printf '%s\n' "${!#}" | cut -d: -f2
  exit 0
fi
shift
while [[ $1 == --* ]]; do
  if [[ $1 == --env-file ]]; then settings=$(cat "$2"); fi
  shift 2
done
printf '%s %s\n' "$settings" "$*" >> "$FIXTURE/calls"
case $1 in
  config) cat "$FIXTURE/model" ;;
  run)
    if [[ $* == *release-schema.js ]]; then
      status=current
      if [[ $settings == candidate ]]; then
        if [[ $SCENARIO == install && ! -f $FIXTURE/migrated ]]; then status=empty; fi
        if [[ $SCENARIO == incompatible ]]; then status=incompatible; fi
      elif [[ $SCENARIO == recovery && -f $FIXTURE/migrated ]]; then
        status=incompatible
      fi
      printf '{"status":"%s","actual":"fixture"}\n' "$status"
    else
      touch "$FIXTURE/migrated"
    fi
    ;;
  up)
    if [[ $* == *'web api mcp worker'* && $settings == candidate && $SCENARIO =~ ^(rollback|recovery)$ ]]; then exit 1; fi
    ;;
esac
SH
cat > "$root/bin/verify-backup" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' 'backup verified' >> "$FIXTURE/calls"
[[ $SCENARIO != backup-failure ]]
SH
chmod +x "$root/bin/docker" "$root/bin/verify-backup"
export CODOMAIN_VERIFY_DEPLOYMENT_BACKUP="$root/bin/verify-backup"

deploy() {
  bash deployment/production/deploy.sh "$@"
}
start_case() {
  export SCENARIO=$1
  rm -f "$root/migrated"
  : > "$root/calls"
  if [[ ${2:-} == upgrade ]]; then
    mkdir "$root/state/$SCENARIO"
    printf 'previous\n' > "$root/state/$SCENARIO/active.env"
  fi
}
expect_failure() {
  local result=0
  deploy "$@" || result=$?
  # Exit 2 means that the script refused its arguments and tested nothing.
  if (( result != 1 )); then echo "Unexpected deployment result: $result." >&2; exit 1; fi
}

start_case install
if deploy install install "$root/current.env"; then exit 1; fi
test ! -s "$root/calls"
deploy --owner-approved install install "$root/current.env"
grep -Fx candidate "$root/state/install/active.env"
test "$(grep -c 'candidate run -T --rm --no-deps migrate$' "$root/calls")" -eq 1
if grep -Eq 'up .*caddy' "$root/calls"; then exit 1; fi

start_case occupied
expect_failure --owner-approved install occupied "$root/current.env"
test ! -f "$root/migrated"

start_case upgrade upgrade
deploy --owner-approved upgrade upgrade "$root/current.env"
grep -Fx candidate "$root/state/upgrade/active.env"
awk '/^backup verified$/ { verified=1 } /candidate run -T --rm --no-deps migrate$/ { if (!verified) exit 1; migrated=1 } END { if (!migrated) exit 1 }' "$root/calls"

for scenario in missing-image wrong-image; do
  start_case "$scenario" upgrade
  expect_failure --owner-approved upgrade "$scenario" "$root/current.env"
  test ! -f "$root/migrated"
  test ! -e "$root/state/$scenario/candidate.env"
  if grep -Eq 'run|stop|up|backup verified' "$root/calls"; then exit 1; fi
done

# Every Codomain image comes from the one recorded commit, and a configured
# Google client needs its secret.
check_model() {
  jq "$1" "$root/model" | node deployment/production/check-config.mjs
}
check_model .
printf 'fixture-google-client-secret\n' > "$root/google"
check_model '.services.api.environment.CODOMAIN_GOOGLE_CLIENT_ID = "client" |
  .secrets.google_client_secret.file = env.FIXTURE + "/google"'
for change in \
  '.services.web.image = "codomain-web:latest"' \
  '.services.web.image = "codomain-web:" + ("b" * 40)' \
  '.services.web.image = "ghcr.io/fixture/codomain-web:" + ("a" * 40)' \
  '.services.api.image = "codomain-web:" + ("a" * 40)' \
  '.services.migrate.image = "codomain-worker:" + ("b" * 40)' \
  '.services["clamav-signatures"].image = "codomain-scanner:" + ("b" * 40)' \
  '.services.mcp.pull_policy = "missing"' \
  '.services.api.environment.CODOMAIN_GOOGLE_CLIENT_ID = "client"' \
  '.services.api.environment.CODOMAIN_GOOGLE_CLIENT_ID = "client" | .secrets.google_client_secret.file = "/dev/null"'; do
  if check_model "$change" 2>/dev/null; then echo "Accepted: $change" >&2; exit 1; fi
done

start_case incompatible upgrade
expect_failure --owner-approved upgrade incompatible "$root/current.env"
test ! -f "$root/migrated"
if grep -Eq 'stop|backup verified' "$root/calls"; then exit 1; fi

start_case backup-failure upgrade
expect_failure --owner-approved upgrade backup-failure "$root/current.env"
test ! -f "$root/migrated"
grep -Fxq 'backup verified' "$root/calls"

start_case rollback upgrade
expect_failure --owner-approved upgrade rollback "$root/current.env"
grep -Fx previous "$root/state/rollback/active.env"
grep -Fx candidate "$root/state/rollback/rejected.env"
grep -E '^previous up .*web api mcp worker$' "$root/calls"

start_case recovery upgrade
expect_failure --owner-approved upgrade recovery "$root/current.env"
test -f "$root/state/recovery/candidate.env"
if grep -Eq '^previous up|up .*caddy' "$root/calls"; then exit 1; fi

echo 'PASS: owner approval, empty target, verified backup, incompatible schema, failed readiness and safe rollback gates.'
