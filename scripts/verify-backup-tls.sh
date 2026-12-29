#!/usr/bin/env bash
set -euo pipefail

# Runs the production backup service against storage as Caddy leaves it: owned by
# root and closed to everyone else.
root=$(mktemp -d)
project="codomain-backup-tls-$$"
export CODOMAIN_WORKER_IMAGE=node:26.8.2-bookworm-slim@sha256:cd9f682fa2885cd1056e830424764158570061c59736a1da836bc3d73df095ae
export CODOMAIN_CADDY_CONFIG="$root/Caddyfile" CODOMAIN_BACKUP_DIRECTORY="$root/backups"
unset CODOMAIN_BACKUP_WORKER_IMAGE
mkdir "$root/backups"
chmod 0777 "$root/backups"
echo fixture > "$CODOMAIN_CADDY_CONFIG"
cat > "$root/volumes.yml" <<'YML'
volumes:
  file-data:
  caddy-data:
YML
compose() {
  docker compose --project-name "$project" --file deployment/production/compose.backup.yml \
    --file "$root/volumes.yml" --profile tools "$@"
}
finish() {
  local result=$?
  compose down --volumes >/dev/null 2>&1 || result=1
  rm -rf -- "$root" || result=1
  exit "$result"
}
trap finish EXIT

compose create backup >/dev/null 2>&1
docker run --rm --user 0:0 --network none -v "${project}_caddy-data:/data" \
  "$CODOMAIN_WORKER_IMAGE" sh -c '
    umask 077
    mkdir -p /data/caddy/certificates
    echo private-key > /data/caddy/certificates/site.key'

received=$(echo 'dump fixture' | compose run -T --rm --no-deps backup bash -euo pipefail -c '
  [[ $(id -u):$(id -g) == 1000:1000 ]]
  grep -Eq "^CapEff:[[:space:]]+0+$" /proc/self/status
  grep -Eq "^NoNewPrivs:[[:space:]]+1$" /proc/self/status
  [[ $(cat /var/lib/codomain-tls/caddy/certificates/site.key) == private-key ]]
  touch /var/lib/codomain-backups/written
  [[ $(stat -c %u /var/lib/codomain-backups/written) == 1000 ]]
  node -e "process.stdout.write(require(\"node:fs\").readFileSync(\"/dev/stdin\"))"
')
[[ $received == 'dump fixture' ]]

# A command without input, such as retention, uses the same service.
compose run -T --rm --no-deps backup node -e 'process.exitCode = process.getuid() === 1000 ? 0 : 1' < /dev/null

# Unreadable storage must stop the capture instead of leaving it incomplete.
docker run --rm --user 0:0 --network none -v "${project}_caddy-data:/data" \
  "$CODOMAIN_WORKER_IMAGE" chown -R 1234:1234 /data/caddy
if compose run -T --rm --no-deps backup touch /var/lib/codomain-backups/incomplete \
  < /dev/null 2>/dev/null; then
  echo 'The backup command ran without the complete TLS storage.' >&2
  exit 1
fi
[[ ! -e $root/backups/incomplete ]]
echo 'PASS: the unprivileged backup reads private Caddy storage, keeps its write identity and stops when a TLS file is unreadable.'
