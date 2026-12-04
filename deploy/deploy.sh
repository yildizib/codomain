#!/bin/sh
set -eu
cd "$(dirname "$0")"
: "${APP_IMAGE:?set APP_IMAGE to an immutable digest}"
case "$APP_IMAGE" in
  *@sha256:*) digest=${APP_IMAGE##*@sha256:};;
  *) echo 'APP_IMAGE must be pinned by sha256 digest' >&2; exit 1;;
esac
case "$digest" in *[!0-9a-f]*|'') echo 'invalid image digest' >&2; exit 1;; esac
[ "${#digest}" -eq 64 ] || { echo 'invalid image digest' >&2; exit 1; }
for volume in codomain_postgres codomain_quarantine codomain_content codomain_caddy_data; do
  docker volume inspect "$volume" >/dev/null || { echo "missing required volume: $volume" >&2; exit 1; }
done
docker compose -f compose.yml config --quiet
docker compose -f compose.yml pull
docker compose -f compose.yml up -d --wait postgres
docker compose -f compose.yml --profile migration run --rm --no-deps migrate
docker compose -f compose.yml up -d --remove-orphans
