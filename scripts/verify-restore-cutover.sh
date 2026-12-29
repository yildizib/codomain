#!/usr/bin/env bash
set -euo pipefail
root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
export PATH="$root:$PATH"
export CODOMAIN_RESTORE_OPERATOR=fixture-operator
export CODOMAIN_VERIFY_DEPLOYMENT_BACKUP="$root/backup"
export CODOMAIN_VERIFY_RESTORED_RELEASE="$root/verify"
export CUTOVER_FIXTURE="$root"
export CUTOVER_SCENARIO=ok
export CUTOVER_POINT=70b86131-6ff2-48e0-99d9-3ebc358143ef
export CUTOVER_LEDGER
CUTOVER_LEDGER=$(printf '%064d' 1)
printf 'fixture Caddyfile\n' > "$root/Caddyfile"
mkdir -p "$root/staged/configuration"
cp "$root/Caddyfile" "$root/staged/configuration/Caddyfile"
jq -n --arg root "$root" '{
  services: {
    migrate: {image: ("codomain-worker:" + ("a" * 40))},
    caddy: {volumes: [{target: "/etc/caddy/Caddyfile", read_only: true, source: ($root + "/Caddyfile")}]},
    "restore-stage": {volumes: [{target: "/var/lib/codomain-restore-stage", source: $root}]}
  },
  volumes: {
    "postgres-data": {name: "fixture-postgres"},
    "redis-data": {name: "fixture-redis"},
    "file-data": {name: "fixture-file"},
    "caddy-data": {name: "fixture-tls"},
    "caddy-config": {name: "fixture-config"}
  }
}' > "$root/config.json"
config_hash=$(jq -cS . < "$root/config.json" | openssl dgst -sha256 -r | awk '{print $1}')
caddy_hash=$(openssl dgst -sha256 -r < "$root/Caddyfile" | awk '{print $1}')

cat > "$root/docker" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
case "$1" in
  ps|volume)
    [[ $CUTOVER_SCENARIO != unavailable ]] || exit 1
    exit 0 ;;
  image)
    image=${!#}
    [[ $CUTOVER_SCENARIO != "missing_${image%%:*}" ]] || exit 1
    printf '%s\n' "${image#*:}"
    exit 0 ;;
  compose) shift ;;
  *) exit 1 ;;
esac
[[ $1 != version ]] || exit 0
project=$2
case "$*" in
  *"config --format json"*) cat "$CUTOVER_FIXTURE/config.json" ;;
  *record-restore-audit.js*)
    printf 'audit:%s:%s\n' "${@: -2:1}" "${@: -1}" >> "$CODOMAIN_DEPLOYMENT_STATE/events"
    printf '%s\n' "$CUTOVER_POINT" ;;
  *release-schema.js*) jq -n --arg hash "$CUTOVER_LEDGER" '{status:"current", actual:$hash}' ;;
  *"recovery-boundary.js capture"*)
    echo 'capture-boundary' >> "$CODOMAIN_DEPLOYMENT_STATE/events"
    jq -n --arg hash "$CUTOVER_LEDGER" '{ledgerSha256:$hash, sites: []}' ;;
  *"recovery-boundary.js apply"*)
    echo 'apply-boundary' >> "$CODOMAIN_DEPLOYMENT_STATE/events"
    jq -e --arg hash "$CUTOVER_LEDGER" '.ledgerSha256 == $hash' >/dev/null
    [[ $CUTOVER_SCENARIO != stale_ledger ]] ;;
  *import-restore-audit.js*)
    grep -Fq "$CUTOVER_POINT"
    echo 'import-audit' >> "$CODOMAIN_DEPLOYMENT_STATE/events" ;;
  *"ps --status running --services"*)
    if [[ $CUTOVER_SCENARIO == previous_still_running ]]; then echo api; fi ;;
  *"stop caddy"*)
    echo "stop-ingress:$project" >> "$CODOMAIN_DEPLOYMENT_STATE/events" ;;
  *"up -d --no-deps --wait --wait-timeout 90 caddy"*)
    echo "start-ingress:$project" >> "$CODOMAIN_DEPLOYMENT_STATE/events"
    [[ $CUTOVER_SCENARIO != ingress_failed ]] ;;
  *"up -d --no-deps"*)
    echo "start-services:$project" >> "$CODOMAIN_DEPLOYMENT_STATE/events" ;;
  *"caddy validate"*)
    echo "validate-ingress:$project" >> "$CODOMAIN_DEPLOYMENT_STATE/events" ;;
  *) exit 2 ;;
esac
EOF
cat > "$root/backup" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
echo 'verified-backup' >> "$CODOMAIN_DEPLOYMENT_STATE/events"
[[ $CUTOVER_SCENARIO != backup_failed ]]
EOF
cat > "$root/verify" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
echo "verify-delivery:$1" >> "$CODOMAIN_DEPLOYMENT_STATE/events"
[[ $CUTOVER_SCENARIO != delivery_failed ]]
EOF
cat > "$root/node" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
[[ $1 == */check-config.mjs ]]
jq -e '.services.migrate.image' >/dev/null
EOF
chmod +x "$root"/{docker,backup,verify,node}
export CODOMAIN_DEPLOYMENT_STATE
fixture() {
  CODOMAIN_DEPLOYMENT_STATE="$root/$1"
  mkdir -p "$CODOMAIN_DEPLOYMENT_STATE/isolated-project"
  jq -n --arg point "$CUTOVER_POINT" --arg root "$root" '{id:$point, directory:($root + "/staged")}' \
    > "$CODOMAIN_DEPLOYMENT_STATE/isolated-project/restore-in-progress"
  jq -n --arg point "$CUTOVER_POINT" --arg config "$config_hash" --arg ledger "$CUTOVER_LEDGER" \
    --arg caddy "$caddy_hash" '{point:$point, configurationSha256:$config, ledgerSha256:$ledger, caddySha256:$caddy}' \
    > "$CODOMAIN_DEPLOYMENT_STATE/isolated-project/load-complete"
  : > "$CODOMAIN_DEPLOYMENT_STATE/events"
  if [[ ${2:-} == occupied ]]; then
    mkdir "$CODOMAIN_DEPLOYMENT_STATE/previous-project"
    cp "$root/previous.env" "$CODOMAIN_DEPLOYMENT_STATE/previous-project/active.env"
    printf '%s\n' previous-project > "$CODOMAIN_DEPLOYMENT_STATE/active-project"
  fi
}
cutover() {
  bash deployment/production/restore-cutover.sh --owner-approved "$1" \
    previous-project "$root/previous.env" isolated-project "$root/candidate.env"
}
printf 'fixture previous release\n' > "$root/previous.env"
printf 'fixture candidate release\n' > "$root/candidate.env"

fixture occupied-rollback occupied
cutover switch
[[ $(cat "$CODOMAIN_DEPLOYMENT_STATE/active-project") == isolated-project ]]
test -f "$CODOMAIN_DEPLOYMENT_STATE/previous-project/restore-retired"
awk '/verified-backup/ { backup=NR } /apply-boundary/ { boundary=NR }
     END { exit !(backup && boundary && backup < boundary) }' "$CODOMAIN_DEPLOYMENT_STATE/events"
if grep -q 'start-ingress' "$CODOMAIN_DEPLOYMENT_STATE/events"; then exit 1; fi
cutover switch-back
[[ $(cat "$CODOMAIN_DEPLOYMENT_STATE/active-project") == previous-project ]]
test ! -e "$CODOMAIN_DEPLOYMENT_STATE/previous-project/restore-retired"
if cutover admit; then exit 1; fi

for service in web scanner; do
  fixture "missing-$service" occupied
  if CUTOVER_SCENARIO="missing_codomain-$service" cutover switch 2> "$root/output"; then exit 1; fi
  grep -Fq "codomain-$service is missing" "$root/output"
  test ! -s "$CODOMAIN_DEPLOYMENT_STATE/events"
  test ! -e "$CODOMAIN_DEPLOYMENT_STATE/previous-project/restore-retired"
done

fixture failed-backup occupied
if CUTOVER_SCENARIO=backup_failed cutover switch; then exit 1; fi
[[ $(cat "$CODOMAIN_DEPLOYMENT_STATE/active-project") == previous-project ]]
if grep -q 'apply-boundary\|start-ingress' "$CODOMAIN_DEPLOYMENT_STATE/events"; then exit 1; fi
test -f "$CODOMAIN_DEPLOYMENT_STATE/previous-project/restore-retired"

fixture unverified
if CUTOVER_SCENARIO=unavailable cutover switch; then exit 1; fi
if grep -q 'apply-boundary\|start-ingress' "$CODOMAIN_DEPLOYMENT_STATE/events"; then exit 1; fi

fixture candidate-ready
cutover switch
if grep -q 'verified-backup\|start-ingress' "$CODOMAIN_DEPLOYMENT_STATE/events"; then exit 1; fi
if CUTOVER_SCENARIO=stale_ledger cutover admit; then exit 1; fi
if grep -q 'start-ingress' "$CODOMAIN_DEPLOYMENT_STATE/events"; then exit 1; fi
cutover admit
grep -Fxq 'start-ingress:isolated-project' "$CODOMAIN_DEPLOYMENT_STATE/events"
test -f "$CODOMAIN_DEPLOYMENT_STATE/isolated-project/accepted-restore"

fixture ingress-failed
cutover switch
if CUTOVER_SCENARIO=ingress_failed cutover admit; then exit 1; fi
grep -Fxq 'stop-ingress:isolated-project' "$CODOMAIN_DEPLOYMENT_STATE/events"
test -f "$CODOMAIN_DEPLOYMENT_STATE/isolated-project/admission-started"
if cutover switch-back; then exit 1; fi
printf '%s\n' 'PASS: verified source backup, durable fence, closed switch and switch-back, continuity recheck, and explicit admission.'
