#!/usr/bin/env bash
set -euo pipefail

# Runs the production backup service against storage as Caddy leaves it: owned by
# root and closed to everyone else.
root=$(mktemp -d)
project="codomain-backup-tls-$$"
image=node:26.8.2-bookworm-slim@sha256:cd9f682fa2885cd1056e830424764158570061c59736a1da836bc3d73df095ae
export CODOMAIN_CADDY_CONFIG="$root/Caddyfile" CODOMAIN_BACKUP_DIRECTORY="$root/backups"
export CODOMAIN_RELEASE=fixture
unset CODOMAIN_BACKUP_RELEASE
mkdir "$root/backups"
chmod 0777 "$root/backups"
echo fixture > "$CODOMAIN_CADDY_CONFIG"
cat > "$root/fixture.yml" <<YML
services:
  backup: {image: "$image", pull_policy: missing}
  backup-retention: {image: "$image", pull_policy: missing}
volumes:
  file-data:
  caddy-data:
  backup-status:
YML
compose() {
  docker compose --project-name "$project" --file deployment/production/compose.backup.yml \
    --file "$root/fixture.yml" --profile tools "$@"
}
finish() {
  local result=$?
  compose down --volumes --remove-orphans >/dev/null 2>&1 || result=1
  rm -rf -- "$root" || result=1
  exit "$result"
}
trap finish EXIT

compose create backup
docker run --rm --user 0:0 --network none -v "${project}_caddy-data:/data" \
  "$image" sh -c '
    umask 077
    mkdir -p /data/caddy/certificates
    echo private-key > /data/caddy/certificates/site.key
    # A restore keeps the staged owner on files inside root-only directories.
    mkdir /data/restored
    echo restored-key > /data/restored/site.key
    chown node:node /data/restored/site.key'

received=$(echo 'dump fixture' | compose run -T --rm --no-deps backup bash -euo pipefail -c '
  [[ $(id -u):$(id -g) == 1000:1000 ]]
  grep -Eq "^CapEff:[[:space:]]+0+$" /proc/self/status
  grep -Eq "^NoNewPrivs:[[:space:]]+1$" /proc/self/status
  [[ $(cat /var/lib/codomain-tls/caddy/certificates/site.key) == private-key ]]
  [[ $(cat /var/lib/codomain-tls/restored/site.key) == restored-key ]]
  touch /var/lib/codomain-backups/written
  [[ $(stat -c %u /var/lib/codomain-backups/written) == 1000 ]]
  node -e "process.stdout.write(require(\"node:fs\").readFileSync(\"/dev/stdin\"))"
')
[[ $received == 'dump fixture' ]]

# Retention needs neither the content nor the TLS keys, only the private files
# that earlier backups left on the destination.
compose run -T --rm --no-deps backup bash -euo pipefail -c '
  umask 077
  mkdir /var/lib/codomain-backups/private
  echo expired > /var/lib/codomain-backups/private/object' < /dev/null
compose run -T --rm --no-deps backup-retention bash -euo pipefail -c '
  [[ $(id -u) == 1000 ]]
  for hidden in /var/lib/codomain /var/lib/codomain-caddy /var/lib/codomain-tls; do
    if [[ -e $hidden ]]; then echo "Retention can see $hidden." >&2; exit 1; fi
  done
  [[ $(cat /var/lib/codomain-backups/private/object) == expired ]]
  rm -r /var/lib/codomain-backups/private
  grep -E "^(CapBnd|NoNewPrivs):" /proc/self/status >&2
  grep -Eq "^CapBnd:[[:space:]]+0+$" /proc/self/status
  grep -Eq "^NoNewPrivs:[[:space:]]+1$" /proc/self/status' < /dev/null

# An incomplete copy must stop the capture.
docker run --rm --user 0:0 --network none -v "${project}_caddy-data:/data" \
  "$image" sh -c 'head -c 257M /dev/zero > /data/caddy/oversized'
if compose run -T --rm --no-deps backup touch /var/lib/codomain-backups/incomplete \
  < /dev/null 2> "$root/incomplete.log"; then
  echo 'The backup command ran without the complete TLS storage.' >&2
  exit 1
fi
grep -q 'No space left on device' "$root/incomplete.log" || { cat "$root/incomplete.log" >&2; exit 1; }
[[ ! -e $root/backups/incomplete ]]
echo 'PASS: the unprivileged backup reads private and restored TLS storage, retention cannot see it, and an incomplete copy stops the backup.'
