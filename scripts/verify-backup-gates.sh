#!/usr/bin/env bash
set -euo pipefail

root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
export FIXTURE=$root
export PATH="$root:$PATH"
export TMPDIR="$root/spool"
mkdir "$TMPDIR"
export SCHEMA FIXTURE_RELEASE
FIXTURE_RELEASE=$(printf '%040d' 1)
SCHEMA=$(printf '%064d' 1)
export CODOMAIN_BACKUP_FAILURE_ALERT="$root/alert"

cat > "$root/docker" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
case "$*" in
  *'ps --status running --services')
    if [[ $SCENARIO == running ]]; then printf '%s\n' postgres api; else echo postgres; fi ;;
  *'migrate node apps/worker/dist/release-schema.js')
    printf '{"status":"current","actual":"%s"}\n' "$SCHEMA" ;;
  *'config --format json')
    printf '{"services":{"worker":{"image":"codomain-worker:%s"}}}\n' "$FIXTURE_RELEASE" ;;
  *'exec -T postgres pg_dump '*)
    printf 'dump fixture\n'
    if [[ $SCENARIO == dump_failure ]]; then exit 1; fi ;;
  *'exec -T postgres pg_restore --list')
    grep -Fx 'dump fixture' ;;
  *'backup node apps/worker/dist/capture-recovery-point.js'*)
    grep -Fx 'dump fixture' > "$FIXTURE/received"
    [[ $* == *"--release $FIXTURE_RELEASE "* ]] || exit 1
    [[ $* == *'--status /var/lib/codomain-backup-status'* ]] || exit 1
    if [[ $SCENARIO == auto_parent ]]; then
      [[ $* == *'--parent latest' && ${CODOMAIN_BACKUP_RELEASE:-} == "$FIXTURE_BACKUP_RELEASE" ]] || exit 1
    fi
    if [[ $SCENARIO == mount_failure ]]; then exit 1; fi ;;
  *) echo 'Unexpected backup operation.' >&2; exit 1 ;;
esac
SH
cat > "$root/alert" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
test -z "$(ls -A "$TMPDIR")"
printf '%s %s\n' "$1" "$2" >> "$FIXTURE/alerts"
SH
chmod +x "$root/docker" "$root/alert"

for scenario in running dump_failure mount_failure success; do
  export SCENARIO="$scenario"
  rm -f "$root/received" "$root/alerts"
  if bash deployment/production/backup.sh fixture-project "$root/settings.env" "$SCHEMA"; then
    test "$scenario" = success
    test -f "$root/received"
    test ! -e "$root/alerts"
  else
    test "$scenario" != success
    grep -Fxq 'fixture-project backup-failed' "$root/alerts"
    if [[ $scenario != mount_failure ]]; then test ! -e "$root/received"; fi
  fi
  test -z "$(ls -A "$TMPDIR")"
done
export FIXTURE_BACKUP_RELEASE
FIXTURE_BACKUP_RELEASE=$(printf '%040d' 2)
SCENARIO=auto_parent CODOMAIN_BACKUP_RELEASE="$FIXTURE_BACKUP_RELEASE" \
  bash deployment/production/backup.sh fixture-project "$root/settings.env" "$SCHEMA" latest
echo 'PASS: backup rejects active writers, never publishes a partial dump, and alerts on capture failure after spool cleanup.'
