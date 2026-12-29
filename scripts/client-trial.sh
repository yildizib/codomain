#!/usr/bin/env bash
# Keeps a disposable stack open for MCP trials until the stop file appears.
# It uses fixed local ports (80, 8443 and 9222), so only one trial can run at a time.
# Set CODOMAIN_TRIAL_VERSION to try the published release images instead of a local build.
# Private packages need an earlier `docker login ghcr.io` with permission to read packages.
set -euo pipefail

: "${CODOMAIN_VERIFICATION_RUN:?Run this script through verification-run.ts}"
: "${CODOMAIN_TRIAL_DIRECTORY:?Set a private directory for trial accounts and evidence}"
umask 077
mkdir -p "$CODOMAIN_TRIAL_DIRECTORY"
[[ ! -e $CODOMAIN_TRIAL_DIRECTORY/environment.json ]] ||
  { echo "The trial directory already belongs to another run." >&2; exit 1; }

export CODOMAIN_DB_PASSWORD="$(openssl rand -hex 24)"
export CODOMAIN_IDENTITY_KEY="$(openssl rand -hex 32)"
export CODOMAIN_TERMS_VERSION=trial-terms CODOMAIN_PRIVACY_VERSION=trial-privacy
# Browsers and macOS resolve *.localhost to this computer, so issued links open unchanged.
export CODOMAIN_SITE_SUFFIX=codomain.localhost
export CODOMAIN_HTTP_PORT=80 CODOMAIN_HTTPS_PORT=8443
export CODOMAIN_PANEL_ORIGIN=http://localhost CODOMAIN_MCP_ORIGIN=https://localhost:8443
unset CODOMAIN_ACCOUNT_LINK_LIMITS CODOMAIN_PANEL_SESSION_LIMIT
unset CODOMAIN_GOOGLE_CLIENT_ID CODOMAIN_GOOGLE_CLIENT_SECRET

compose=(docker compose -p "$CODOMAIN_VERIFICATION_RUN" -f deployment/local/compose.yml)
images='{}'
if [[ -n ${CODOMAIN_TRIAL_VERSION:-} ]]; then
  registry=${CODOMAIN_TRIAL_REGISTRY:-ghcr.io/yildizib/codomain}
  candidate=$CODOMAIN_TRIAL_DIRECTORY/candidate.json
  for service in web api mcp worker scanner; do
    image=$registry-$service:$CODOMAIN_TRIAL_VERSION
    docker pull --quiet --platform linux/amd64 "$image" >/dev/null
    revision=$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image")
    [[ $revision == "$(git rev-parse HEAD)" ]] ||
      { echo "$image was built from $revision, not from this checkout." >&2; exit 1; }
    digest=$(docker image inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$image" |
      awk -v prefix="$registry-$service@" 'index($0, prefix) == 1 { print; exit }')
    [[ -n $digest ]] || { echo "$image has no registry digest." >&2; exit 1; }
    images=$(jq -c --arg service "$service" --arg digest "$digest" '.[$service] = $digest' <<<"$images")
  done
  # Compose reads JSON as YAML. Every service runs its own image by digest.
  jq '. as $i | {services: ({web: $i.web, api: $i.api, mcp: $i.mcp, worker: $i.worker,
    migrate: $i.worker, clamav: $i.scanner, "clamav-signatures": $i.scanner}
    | map_values({image: ., platform: "linux/amd64", pull_policy: "never"}))}' \
    <<<"$images" > "$candidate"
  compose+=(-f "$candidate")
else
  for image in workspace scanner; do
    context=(-f deployment/local/Dockerfile .)
    [[ $image == workspace ]] || context=(deployment/local/clamav)
    docker build --label "org.codomain.verification.run=$CODOMAIN_VERIFICATION_RUN" \
      -t "$CODOMAIN_VERIFICATION_RUN-$image:local" "${context[@]}"
    images=$(jq -c --arg image "$image" --arg id \
      "$(docker image inspect --format '{{.Id}}' "$CODOMAIN_VERIFICATION_RUN-$image:local")" \
      '.[$image] = $id' <<<"$images")
  done
fi
compose+=(--profile tools)
"${compose[@]}" up -d --wait --wait-timeout 45 postgres redis
"${compose[@]}" run --rm --no-deps migrate
"${compose[@]}" up -d --wait --wait-timeout 600 clamav
"${compose[@]}" up -d --wait --wait-timeout 90 smtp api mcp web worker caddy
# The image's own start script splits the resolver rule at its spaces.
docker run -d --label "com.docker.compose.project=$CODOMAIN_VERIFICATION_RUN" \
  --name "$CODOMAIN_VERIFICATION_RUN-browser" --network "${CODOMAIN_VERIFICATION_RUN}_edge" \
  -p 127.0.0.1:9222:9222 --entrypoint /bin/sh \
  chromedp/headless-shell@sha256:4e0b5aa7371da0f37d5aec4287254ee074753ad220a25206332a11459ae2e0b0 \
  -c 'socat TCP4-LISTEN:9222,fork TCP4:127.0.0.1:9223 &
    exec /headless-shell/headless-shell --no-sandbox --use-gl=angle --use-angle=swiftshader \
      --remote-debugging-port=9223 "--host-resolver-rules=MAP *.codomain.localhost:80 caddy:8080"' \
  >/dev/null

"${compose[@]}" exec -T caddy cat /data/caddy/pki/authorities/local/root.crt \
  > "$CODOMAIN_TRIAL_DIRECTORY/root.crt"
# Container health does not prove that the published ports accept connections yet.
curl -fsS --retry 30 --retry-delay 1 --retry-connrefused -o /dev/null http://localhost/
curl -fsS --retry 30 --retry-delay 1 --retry-connrefused -o /dev/null \
  --cacert "$CODOMAIN_TRIAL_DIRECTORY/root.crt" https://localhost:8443/mcp.md
curl -fsS --retry 30 --retry-delay 1 --retry-all-errors -o /dev/null \
  http://127.0.0.1:9222/json/version
jq -n --arg run "$CODOMAIN_VERIFICATION_RUN" --arg revision "$(git rev-parse HEAD)" \
  --arg changes "$(git status --porcelain)" \
  --arg version "${CODOMAIN_TRIAL_VERSION:-local build}" --argjson images "$images" \
  '{run: $run, revision: $revision, changes: ($changes | split("\n")), version: $version, images: $images}' \
  > "$CODOMAIN_TRIAL_DIRECTORY/environment.json"
"${compose[@]}" exec -T worker node apps/worker/dist/admin-bootstrap.js |
  node scripts/client-trial.ts administrator
echo "READY: create $CODOMAIN_TRIAL_DIRECTORY/stop to end the trial."
until [[ -e $CODOMAIN_TRIAL_DIRECTORY/stop ]]; do sleep 2; done
