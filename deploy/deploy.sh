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
case "${STATIC_PLATFORM_PREVIEW:-false}:${CADDYFILE:-Caddyfile}" in
  false:Caddyfile) ;;
  true:Caddyfile.static-pilot)
    : "${SERVICE_HOST:?set SERVICE_HOST}"
    [ "${PLATFORM_BASE_DOMAIN:-}" = "$SERVICE_HOST" ] &&
      [ "${PREVIEW_BASE_DOMAIN:-}" = "$SERVICE_HOST" ] &&
      [ "${PUBLIC_ORIGIN:-}" = "https://$SERVICE_HOST" ] || {
        echo 'static pilot requires the same service, platform and preview hostname and matching HTTPS origin' >&2
        exit 1
      };;
  *) echo 'CADDYFILE and STATIC_PLATFORM_PREVIEW must select the same profile' >&2; exit 1;;
esac
if docker compose version >/dev/null 2>&1; then
  compose() { docker compose "$@"; }
elif command -v docker-compose >/dev/null 2>&1; then
  compose() { docker-compose "$@"; }
else
  echo "Docker Compose is required" >&2; exit 1
fi
for volume in codomain_postgres codomain_quarantine codomain_content codomain_caddy_data codomain_https codomain_caddy_admin; do
  docker volume inspect "$volume" >/dev/null || { echo "missing required volume: $volume" >&2; exit 1; }
done
docker run --rm --entrypoint node -v codomain_https:/check "$APP_IMAGE" -e \
  "const f=require('fs'); for(const p of ['/check/custom','/check/custom/generations','/check/custom/selected']) { const s=f.lstatSync(p); if(!s.isDirectory() || s.isSymbolicLink() || (s.mode & 0o077)) throw Error('unsafe private HTTPS directory'); f.accessSync(p, f.constants.W_OK); }" || {
  echo "private HTTPS directories are not prepared or writable" >&2; exit 1;
}
docker run --rm --entrypoint node -v codomain_caddy_admin:/check "$APP_IMAGE" -e \
  "require('fs').accessSync('/check', require('fs').constants.W_OK)" || {
  echo "Caddy admin socket directory is not writable by the application user" >&2; exit 1;
}
compose -f compose.yml config --quiet
compose -f compose.yml pull
# Do not change volume ownership on an existing deployment.
for volume in codomain_quarantine codomain_content; do
  docker run --rm --entrypoint node -v "$volume:/check" "$APP_IMAGE" -e \
    "require('fs').accessSync('/check', require('fs').constants.W_OK)" || {
    echo "volume is not writable by the application user: $volume" >&2; exit 1;
  }
done
if [ "${STATIC_PLATFORM_PREVIEW:-false}" = true ]; then
  # Do not leave an older ingress serving while pilot application state changes.
  compose -f compose.yml stop caddy
fi
compose -f compose.yml up -d --wait postgres
compose -f compose.yml --profile migration run --rm --no-deps migrate
compose -f compose.yml up -d --wait --remove-orphans
