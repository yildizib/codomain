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
if docker compose version >/dev/null 2>&1; then
  compose() { docker compose "$@"; }
elif command -v docker-compose >/dev/null 2>&1; then
  compose() { docker-compose "$@"; }
else
  echo "Docker Compose is required" >&2; exit 1
fi
for volume in codomain_postgres codomain_quarantine codomain_content codomain_caddy_data; do
  docker volume inspect "$volume" >/dev/null || { echo "missing required volume: $volume" >&2; exit 1; }
done
compose -f compose.yml config --quiet
compose -f compose.yml pull
# Do not change volume ownership on an existing deployment.
for volume in codomain_quarantine codomain_content; do
  docker run --rm --entrypoint node -v "$volume:/check" "$APP_IMAGE" -e \
    "require('fs').accessSync('/check', require('fs').constants.W_OK)" || {
    echo "volume is not writable by the application user: $volume" >&2; exit 1;
  }
done
compose -f compose.yml up -d --wait postgres
compose -f compose.yml --profile migration run --rm --no-deps migrate
compose -f compose.yml up -d --wait --remove-orphans
