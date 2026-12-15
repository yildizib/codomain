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
