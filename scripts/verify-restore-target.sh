#!/usr/bin/env bash
set -euo pipefail

root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
export CODOMAIN_DEPLOYMENT_STATE="$root/state"
export PATH="$root:$PATH"
mkdir "$CODOMAIN_DEPLOYMENT_STATE"
export RESTORE_FIXTURE=$root
export POINT_ID=70b86131-6ff2-48e0-99d9-3ebc358143ef
printf 'fixture Caddy configuration\n' > "$root/Caddyfile"

cat > "$root/docker" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
case "$1" in
  compose)
    case "$*" in
      *recovery-ledger-checkpoint.js*)
        if [[ $SCENARIO == incomplete ]]; then exit 1; fi
        echo '{"verified":true}' ;;
      *stage-recovery-point.js*)
        touch "$RESTORE_FIXTURE/materialized"
        directory="$RESTORE_FIXTURE/staging/codomain-restore-fixture"
        mkdir -p "$directory"/{content,configuration,tls}
        printf 'fixture dump\n' > "$directory/database.dump"
        if [[ $SCENARIO == mismatched_config ]]; then
          printf 'different configuration\n' > "$directory/configuration/Caddyfile"
        else
          cp "$RESTORE_FIXTURE/Caddyfile" "$directory/configuration/Caddyfile"
        fi
        while [[ $1 != --point ]]; do shift; done
        printf '{"id":"%s","requested":"%s","directory":"/var/lib/codomain-restore-stage/codomain-restore-fixture","schema":"%064d","manifestSha256":"%064d"}\n' "$POINT_ID" "$2" 0 1 ;;
      *"up -d --wait --wait-timeout 90 postgres redis"*)
        touch "$RESTORE_FIXTURE/isolated-dependencies" ;;
      *"restore-stage cat "*"/configuration/Caddyfile"*)
        cat "$RESTORE_FIXTURE/staging/codomain-restore-fixture/configuration/Caddyfile" ;;
      *"restore-stage cat "*"/database.dump"*)
        cat "$RESTORE_FIXTURE/staging/codomain-restore-fixture/database.dump" ;;
      *"exec -T postgres pg_restore"*)
        grep -Fxq 'fixture dump'
        if [[ $SCENARIO == restore_failure ]]; then exit 1; fi ;;
      *reconcile-restored-access.js*)
        if [[ $SCENARIO == links_failure ]]; then exit 1; fi
        touch "$RESTORE_FIXTURE/links-invalidated"
        printf '{"ledgerSha256":"%064d"}\n' 0 ;;
      *"restore-content node --input-type=module"*)
        test -f "$RESTORE_FIXTURE/links-invalidated"
        touch "$RESTORE_FIXTURE/content-loaded" ;;
      *"restore-tls node --input-type=module"*)
        touch "$RESTORE_FIXTURE/tls-loaded" ;;
      *verify-restored-content.js*)
        test -f "$RESTORE_FIXTURE/content-loaded"
        test -f "$RESTORE_FIXTURE/tls-loaded"
        if [[ $SCENARIO == content_failure ]]; then exit 1; fi
         [[ $* == *"--record-load $POINT_ID "* ]]
         touch "$RESTORE_FIXTURE/content-verified"
         if [[ $SCENARIO != missing_load_id ]]; then printf '%s\n' "$POINT_ID"; fi ;;
      *)
        jq -n --arg root "$RESTORE_FIXTURE" '{
          volumes: {
            "postgres-data": {name: "fixture-project-postgres"},
            "file-data": {name: "fixture-project-content"},
            "redis-data": {name: "fixture-project-redis"},
            "caddy-data": {name: "fixture-project-tls"},
            "caddy-config": {name: "fixture-project-caddy-config"}
          },
          services: {
            caddy: {volumes: [{target: "/etc/caddy/Caddyfile", source: ($root + "/Caddyfile"), read_only: true}]},
            "restore-stage": {volumes: [{target: "/var/lib/codomain-restore-stage", source: ($root + "/staging")}]},
            "restore-content": {volumes: [{target: "/var/lib/codomain-restore-stage", source: ($root + "/staging")}]}
          }
        }' ;;
    esac
    ;;
  ps)
    if [[ $SCENARIO == unavailable ]]; then exit 1; fi
    if [[ $SCENARIO == container ]]; then echo fixture-container; fi
    ;;
  volume)
    if [[ $SCENARIO == unlabelled && $# -eq 3 ]]; then echo fixture-project-content; fi
    if [[ $SCENARIO == unlabelled_tls && $# -eq 3 ]]; then echo fixture-project-tls; fi
    if [[ $SCENARIO == labelled && $# -gt 3 ]]; then echo fixture-prior-volume; fi
    ;;
  *) exit 2 ;;
esac
EOF
chmod +x "$root/docker"
inspect() {
  bash deployment/production/restore.sh inspect fixture-project "$root/fixture.env"
}

[[ $(SCENARIO=empty inspect) == empty ]]
for scenario in container labelled unlabelled unlabelled_tls; do
  [[ $(SCENARIO=$scenario inspect) == occupied ]]
done
mkdir "$CODOMAIN_DEPLOYMENT_STATE/fixture-project"
[[ $(SCENARIO=empty inspect) == occupied ]]
if SCENARIO=unavailable inspect > "$root/unavailable"; then exit 1; fi
test ! -s "$root/unavailable"
echo 'PASS: restore inspection distinguishes empty, occupied and unavailable targets, including unlabelled data volumes.'

stage() {
  bash deployment/production/restore.sh stage fixture-project "$root/fixture.env" "${1:-$POINT_ID}"
}
if SCENARIO=incomplete stage; then exit 1; fi
test ! -e "$root/materialized"
stage_path=$(SCENARIO=empty stage | jq -er '.directory')
[[ $stage_path == "$root/staging/codomain-restore-fixture" ]]
test -e "$root/materialized"
[[ $(SCENARIO=empty stage 2026-01-02 | jq -er '.id') == "$POINT_ID" ]]
echo 'PASS: stage requires a verified independent witness before materializing and reports the isolated host path.'

load() {
  bash deployment/production/restore.sh load "$1" "$root/fixture.env" "$POINT_ID"
}
rm "$root/materialized"
if SCENARIO=empty load fixture-project; then exit 1; fi
if SCENARIO=unavailable load unknown-fixture; then exit 1; fi
if SCENARIO=incomplete load unverified-fixture; then exit 1; fi
if SCENARIO=empty bash deployment/production/restore.sh load arbitrary-fixture "$root/fixture.env" codomain-restore-fixture; then exit 1; fi
test ! -e "$root/materialized"
test ! -e "$root/isolated-dependencies"
test ! -e "$CODOMAIN_DEPLOYMENT_STATE/unverified-fixture"
if SCENARIO=mismatched_config load mismatched-fixture; then exit 1; fi
test ! -e "$root/isolated-dependencies"
test ! -e "$CODOMAIN_DEPLOYMENT_STATE/mismatched-fixture"
if SCENARIO=restore_failure load failed-fixture; then exit 1; fi
test -f "$CODOMAIN_DEPLOYMENT_STATE/failed-fixture/restore-in-progress"
test ! -e "$root/links-invalidated"
if SCENARIO=links_failure load incompatible-fixture; then exit 1; fi
test -f "$CODOMAIN_DEPLOYMENT_STATE/incompatible-fixture/restore-in-progress"
test ! -e "$root/content-loaded"
if SCENARIO=content_failure load corrupt-content-fixture; then exit 1; fi
test -f "$CODOMAIN_DEPLOYMENT_STATE/corrupt-content-fixture/restore-in-progress"
test ! -e "$CODOMAIN_DEPLOYMENT_STATE/corrupt-content-fixture/load-complete"
test ! -e "$root/content-verified"
if SCENARIO=missing_load_id load missing-load-id-fixture; then exit 1; fi
test ! -e "$CODOMAIN_DEPLOYMENT_STATE/missing-load-id-fixture/load-complete"
[[ $(SCENARIO=empty load isolated-fixture) == 'loaded; ingress remains closed' ]]
test -f "$root/content-loaded"
test -f "$root/content-verified"
jq -e --arg point "$POINT_ID" '.id == $point' "$CODOMAIN_DEPLOYMENT_STATE/isolated-fixture/restore-in-progress" >/dev/null
jq -e --arg point "$POINT_ID" --arg manifest "$(printf '%064d' 1)" \
  '.point == $point and .loadId == $point and .manifestSha256 == $manifest and (.configurationSha256 | test("^[a-f0-9]{64}$"))' \
  "$CODOMAIN_DEPLOYMENT_STATE/isolated-fixture/load-complete" >/dev/null
echo 'PASS: load requires verified emptiness and stages a verified point; PostgreSQL failure leaves the target fenced; success keeps ingress closed.'
