#!/usr/bin/env bash
set -euo pipefail

: "${CODOMAIN_VERIFICATION_RUN:?Run this script through verification-run.ts}"
export CODOMAIN_DB_PASSWORD="$(openssl rand -hex 24)"
export CODOMAIN_INTEGRATION_FIXTURE=disposable

if docker compose version >/dev/null 2>&1; then
  compose=(docker compose)
else
  compose=(docker-compose)
fi
compose+=(-p "$CODOMAIN_VERIFICATION_RUN" -f deployment/local/compose.yml)

"${compose[@]}" --profile tools config --quiet
docker build --label "org.codomain.verification.run=$CODOMAIN_VERIFICATION_RUN" \
  -t "$CODOMAIN_VERIFICATION_RUN-workspace:local" -f deployment/local/Dockerfile .
docker build --label "org.codomain.verification.run=$CODOMAIN_VERIFICATION_RUN" \
  -t "$CODOMAIN_VERIFICATION_RUN-scanner:local" deployment/local/clamav
"${compose[@]}" up -d --wait --wait-timeout 45 postgres redis
"${compose[@]}" run --rm --no-deps migrate
"${compose[@]}" run --rm --no-deps -e CODOMAIN_INTEGRATION_FIXTURE \
  --entrypoint node migrate apps/worker/test/reliable-jobs.integration.ts
"${compose[@]}" restart redis
"${compose[@]}" up -d --wait --wait-timeout 45 redis
"${compose[@]}" run --rm --no-deps -e CODOMAIN_INTEGRATION_FIXTURE \
  --entrypoint node migrate apps/worker/test/reliable-jobs.integration.ts --after-restart
"${compose[@]}" run --rm --no-deps -e CODOMAIN_INTEGRATION_FIXTURE \
  --entrypoint node migrate apps/worker/test/password-identity.integration.ts
"${compose[@]}" run --rm --no-deps -e CODOMAIN_INTEGRATION_FIXTURE \
  --entrypoint node migrate apps/worker/test/site-allocation.integration.ts
"${compose[@]}" run --rm --no-deps -e CODOMAIN_INTEGRATION_FIXTURE \
  --entrypoint node migrate apps/worker/test/draft-leases.integration.ts
"${compose[@]}" run --rm --no-deps -e CODOMAIN_INTEGRATION_FIXTURE \
  --entrypoint node migrate apps/worker/test/upload-admission.integration.ts
"${compose[@]}" run --rm --no-deps -e CODOMAIN_INTEGRATION_FIXTURE \
  --entrypoint node migrate apps/worker/test/mcp-credentials.integration.ts
"${compose[@]}" run --rm --no-deps -e CODOMAIN_INTEGRATION_FIXTURE \
  --entrypoint node migrate apps/worker/test/mcp-operations.integration.ts

export CODOMAIN_HTTP_PORT=0
export CODOMAIN_HTTPS_PORT=0
export CODOMAIN_IDENTITY_KEY="$(openssl rand -hex 32)"
export CODOMAIN_TERMS_VERSION=fixture-terms CODOMAIN_PRIVACY_VERSION=fixture-privacy
unset CODOMAIN_ACCOUNT_LINK_LIMITS
unset CODOMAIN_PANEL_SESSION_LIMIT CODOMAIN_GOOGLE_CLIENT_ID CODOMAIN_GOOGLE_CLIENT_SECRET
"${compose[@]}" up -d --wait --wait-timeout 45 caddy smtp
address="$("${compose[@]}" port caddy 8080)"
export CODOMAIN_PANEL_ORIGIN="http://localhost:${address##*:}"
https_address="$("${compose[@]}" port caddy 8443)"
export CODOMAIN_MCP_ORIGIN="https://localhost:${https_address##*:}"
export CODOMAIN_MCP_CA="$("${compose[@]}" exec -T caddy cat /data/caddy/pki/authorities/local/root.crt)"
"${compose[@]}" --profile tools up -d --wait --wait-timeout 45 --no-build api web worker mcp
node scripts/verify-admin-access.ts
node scripts/verify-customer-access.ts
node scripts/verify-password-journey.ts
