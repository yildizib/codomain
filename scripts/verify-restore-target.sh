#!/usr/bin/env bash
set -euo pipefail

root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
export CODOMAIN_DEPLOYMENT_STATE="$root/state"
export PATH="$root:$PATH"
mkdir "$CODOMAIN_DEPLOYMENT_STATE"

cat > "$root/docker" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
case "$1" in
  compose)
    echo '{"volumes":{"postgres-data":{"name":"fixture-project-postgres"},"file-data":{"name":"fixture-project-content"},"redis-data":{"name":"fixture-project-redis"}}}'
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
