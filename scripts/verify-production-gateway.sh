#!/usr/bin/env bash
set -euo pipefail

# Runs the production Caddyfile in the pinned Caddy image, in front of stand-ins
# for the application. Only the certificate issuer differs from production.
root=$(mktemp -d)
project="codomain-gateway-$$"
finish() {
  local result=$?
  if (( result != 0 )); then docker logs "$project-gateway" 2>&1 | tail -20 >&2 || true; fi
  docker rm --force "$project-gateway" "$project-application" >/dev/null 2>&1 || true
  docker network rm "$project" >/dev/null 2>&1 || true
  rm -rf -- "$root" || result=1
  exit "$result"
}
trap finish EXIT
fail() { echo "FAIL: $*" >&2; exit 1; }

mkdir "$root/ledger" "$root/witness" "$root/backups"
cat > "$root/release.env" <<ENV
CODOMAIN_RELEASE=$(printf '%040d' 1)
CODOMAIN_POSTFIX_IMAGE=postfix@sha256:$(printf '%064d' 1)
CODOMAIN_PANEL_ORIGIN=https://panel.example.test
CODOMAIN_MCP_ORIGIN=https://panel.example.test
CODOMAIN_SITE_SUFFIX=example.test
CODOMAIN_TERMS_VERSION=test
CODOMAIN_PRIVACY_VERSION=test
CODOMAIN_TRUSTED_PROXY_IP=172.31.238.250
CODOMAIN_BACKEND_SUBNET=172.31.238.0/24
CODOMAIN_SMTP_HOST=smtp
CODOMAIN_MAIL_FROM=no-reply@example.test
CODOMAIN_RECOVERY_LEDGER_DIRECTORY=$root/ledger
CODOMAIN_RECOVERY_WITNESS_DIRECTORY=$root/witness
CODOMAIN_BACKUP_DIRECTORY=$root/backups
CODOMAIN_DB_PASSWORD_PATH=$root/database
CODOMAIN_IDENTITY_KEY_PATH=$root/identity
CODOMAIN_CADDY_CONFIG=$PWD/deployment/production/Caddyfile
ENV
model() {
  env "$@" docker compose --project-name "$project" --env-file "$root/release.env" \
    --file deployment/production/compose.yml --file deployment/production/compose.backup.yml \
    --profile ingress --profile tools config --format json
}

# Settings the application supports must also reach it in production.
model > "$root/model.json"
jq -e '
  def mount($service; $target): .services[$service].volumes[] | select(.target == $target);
  .services.api.environment.CODOMAIN_BACKUP_STATUS_DIRECTORY as $status |
  mount("api"; $status).source == mount("backup"; $status).source and
  mount("api"; $status).read_only and (mount("backup"; $status).read_only | not) and
  .services.api.environment.CODOMAIN_GOOGLE_CLIENT_ID == "" and
  .services.api.environment.CODOMAIN_GOOGLE_CLIENT_SECRET_FILE == ""
' "$root/model.json" >/dev/null || fail 'backup status or Google defaults'
jq -e '[.services[] | select(.restart) | .logging.options["max-size"] and .logging.options["max-file"]] | all' \
  "$root/model.json" >/dev/null || fail 'unbounded service logs'
model CODOMAIN_GOOGLE_CLIENT_ID=client CODOMAIN_GOOGLE_CLIENT_SECRET_PATH="$root/google" |
  jq -e --arg file "$root/google" '
    .services.api.environment.CODOMAIN_GOOGLE_CLIENT_ID == "client" and
    .services.api.environment.CODOMAIN_GOOGLE_CLIENT_SECRET_FILE == "/run/secrets/google_client_secret" and
    .secrets.google_client_secret.file == $file and
    any(.services.api.secrets[]; .source == "google_client_secret")
  ' >/dev/null || fail 'Google sign-in settings'

image=$(jq -er .services.caddy.image "$root/model.json")
mkdir -p "$root/files/uploads/verified/account"
echo 'customer page' > "$root/files/uploads/verified/account/page"
chmod -R a+rX "$root"
# The stand-in names the service and echoes what the gateway forwarded.
cat > "$root/application" <<'CADDY'
{
	admin off
	auto_https off
}
(echo) {
	respond "{args[0]} {method} {uri} ip={header.X-Codomain-Client-IP} proto={header.X-Forwarded-Proto} cookie={header.Cookie} host={header.X-Codomain-Draft-Host}" 200
}
:3000 {
	import echo web
}
:3001 {
	respond /_maintenance/* 204
	handle /_delivery/draft {
		header X-Codomain-Private-Cache "no-store"
		header X-Codomain-Draft-Type "text/html; charset=utf-8"
		header X-Codomain-Draft-File "/account/page"
		header X-Codomain-Draft-Status "200"
		respond 204
	}
	import echo api
}
:3002 {
	import echo mcp
}
CADDY
# Development and tests cannot reach a public certificate issuer.
sed '1,/^{$/ s/^{$/{\
	local_certs/' deployment/production/Caddyfile > "$root/gateway"
grep -q local_certs "$root/gateway"

docker network create "$project" >/dev/null
docker run -d --name "$project-application" --network "$project" \
  --network-alias web --network-alias api --network-alias mcp \
  -v "$root/application:/etc/caddy/Caddyfile:ro" "$image" >/dev/null
docker run -d --name "$project-gateway" --network "$project" \
  -e CODOMAIN_SITE_SUFFIX=example.test -e CODOMAIN_PANEL_ORIGIN=https://panel.example.test \
  -v "$root/gateway:/etc/caddy/Caddyfile:ro" -v "$root/files:/var/lib/codomain:ro" \
  -p 127.0.0.1::80 -p 127.0.0.1::443 -p 127.0.0.1::8080 -p 127.0.0.1::8081 "$image" >/dev/null
port() { docker port "$project-gateway" "$1/tcp" | head -1 | sed 's/.*://'; }
http=$(port 80) https=$(port 443) health=$(port 8080) internal=$(port 8081)
panel=(--insecure --connect-to "panel.example.test:443:127.0.0.1:$https")
for _ in $(seq 60); do
  if curl -fsS "${panel[@]}" https://panel.example.test/ >/dev/null 2>&1; then break; fi
  sleep 0.5
done

request() { curl -sS -i --max-time 10 "$@" | tr -d '\r'; }
expect() {
  local name=$1 pattern=$2 response=$3
  grep -Eiq -- "$pattern" <<<"$response" || { printf '%s\n' "$response" >&2; fail "$name"; }
}
refuse() {
  local name=$1 pattern=$2 response=$3
  if grep -Eiq -- "$pattern" <<<"$response"; then printf '%s\n' "$response" >&2; fail "$name"; fi
}

page=$(request "${panel[@]}" https://panel.example.test/)
expect 'panel page' '^web GET / ' "$page"
expect 'HSTS' '^strict-transport-security: max-age=31536000$' "$page"
expect 'framing' "^content-security-policy: frame-ancestors 'none'$" "$page"
expect 'content type sniffing' '^x-content-type-options: nosniff$' "$page"
expect 'link privacy' '^referrer-policy: no-referrer$' "$page"
api=$(request "${panel[@]}" -H 'X-Codomain-Client-IP: 203.0.113.9' https://panel.example.test/api/v1/status)
expect 'panel API' '^api GET /api/v1/status ' "$api"
refuse 'forged client address' '203\.0\.113\.9' "$api"
expect 'MCP over HTTPS' '^mcp POST /mcp .*proto=https' "$(request "${panel[@]}" -X POST https://panel.example.test/mcp)"
for path in /_maintenance/landing /_delivery/draft /development/mail/; do
  refuse "internal path $path" '^(api|web|mcp) ' "$(request "${panel[@]}" "https://panel.example.test$path")"
done

plain() { request -H "Host: $1" "${@:3}" "http://127.0.0.1:$http$2"; }
expect 'panel redirect' '^location: https://panel\.example\.test/account\?a=1$' "$(plain panel.example.test '/account?a=1')"
expect 'plaintext MCP' '^HTTP/1.1 403' "$(plain panel.example.test /mcp -X POST)"
expect 'plaintext API' '^HTTP/1.1 403' "$(plain panel.example.test /api/v1/account/login -X POST)"
customer=$(plain shop.example.test /about -H 'Cookie: session=secret')
expect 'customer site over HTTP' '^api GET /_delivery/customer .*host=shop\.example\.test' "$customer"
refuse 'customer cookies' 'secret' "$customer"
expect 'draft link' '^x-robots-tag: noindex, nofollow$' "$(plain draft-a.example.test /)"
expect 'customer writes' '^HTTP/1.1 404' "$(plain shop.example.test / -X POST)"
expect 'unknown host' '^HTTP/1.1 404' "$(plain unrelated.test /)"
expect 'health probe' '^HTTP/1.1 204' "$(request -H 'Host: localhost' "http://127.0.0.1:$health/health")"
file=$(request -H 'Host: shop.example.test' "http://127.0.0.1:$internal/")
expect 'verified file' '^customer page$' "$file"
expect 'file type' '^content-type: text/html' "$file"
refuse 'internal file path' '^x-codomain-draft-file' "$file"
echo 'PASS: production gateway routes panel, MCP and customer traffic, and Compose supplies the supported settings.'
