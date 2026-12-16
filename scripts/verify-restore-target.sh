#!/usr/bin/env bash
set -euo pipefail

root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
export CODOMAIN_DEPLOYMENT_STATE="$root/state"
export PATH="$root:$PATH"
mkdir "$CODOMAIN_DEPLOYMENT_STATE"
export RESTORE_FIXTURE=$root
export POINT_ID=70b86131-6ff2-48e0-99d9-3ebc358143ef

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
        printf '{"id":"%s","directory":"/var/lib/codomain-restore-stage/codomain-restore-fixture"}\n' "$POINT_ID" ;;
      *)
        printf '{"volumes":{"postgres-data":{"name":"fixture-project-postgres"},"file-data":{"name":"fixture-project-content"},"redis-data":{"name":"fixture-project-redis"}},"services":{"restore-stage":{"volumes":[{"target":"/var/lib/codomain-restore-stage","source":"%s/staging"}]}}}\n' "$RESTORE_FIXTURE" ;;
    esac
    ;;
  ps)
    if [[ $SCENARIO == unavailable ]]; then exit 1; fi
    if [[ $SCENARIO == container ]]; then echo fixture-container; fi
    ;;
  volume)
    if [[ $SCENARIO == unlabelled && $# -eq 3 ]]; then echo fixture-project-content; fi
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
for scenario in container labelled unlabelled; do
  [[ $(SCENARIO=$scenario inspect) == occupied ]]
done
mkdir "$CODOMAIN_DEPLOYMENT_STATE/fixture-project"
[[ $(SCENARIO=empty inspect) == occupied ]]
if SCENARIO=unavailable inspect > "$root/unavailable"; then exit 1; fi
test ! -s "$root/unavailable"
echo 'PASS: restore inspection distinguishes empty, occupied and unavailable targets, including unlabelled data volumes.'

stage() {
  bash deployment/production/restore.sh stage fixture-project "$root/fixture.env" "$POINT_ID"
}
if SCENARIO=incomplete stage; then exit 1; fi
test ! -e "$root/materialized"
stage_path=$(SCENARIO=empty stage | jq -er '.directory')
[[ $stage_path == "$root/staging/codomain-restore-fixture" ]]
test -e "$root/materialized"
echo 'PASS: stage requires a verified independent witness before materializing and reports the isolated host path.'
