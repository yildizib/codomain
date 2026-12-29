#!/usr/bin/env bash
set -euo pipefail

# Checks the server build without a real Docker build.
script=$PWD/deployment/production/build.sh
root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
export FIXTURE=$root
mkdir -p "$root/bin" "$root/images" "$root/repository/deployment/local/clamav" "$root/repository/deployment/production"
cp "$script" "$root/repository/deployment/production/build.sh"
printf 'committed\n' > "$root/repository/deployment/local/Dockerfile"
printf 'committed\n' > "$root/repository/deployment/local/clamav/Dockerfile"
repository() {
  git -C "$root/repository" -c user.name=fixture -c user.email=fixture@codomain.test \
    -c commit.gpgsign=false -c core.hooksPath=/dev/null "$@"
}
repository init -q
repository add .
repository commit -qm fixture
commit=$(repository rev-parse HEAD)

# An image is a file that holds its revision label.
cat > "$root/bin/docker" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$*" >> "$FIXTURE/calls"
case "$1 ${2:-}" in
  'image inspect') cat "$FIXTURE/images/${!#}" 2>/dev/null ;;
  build*)
    file=
    while (( $# > 1 )); do
      case $1 in
        --file) file=$2 ;;
        --label) label=${2#org.opencontainers.image.revision=} ;;
        --tag) tag=$2 ;;
      esac
      shift
    done
    [[ $(cat "${file:-$1/Dockerfile}") == committed ]] || exit 1
    [[ $tag != "codomain-${FAILING:-none}:"* ]] || exit 1
    printf '%s\n' "$label" > "$FIXTURE/images/$tag" ;;
  *) echo 'Unexpected build operation.' >&2; exit 1 ;;
esac
SH
chmod +x "$root/bin/docker"
export PATH="$root/bin:$PATH"
build() { bash "$root/repository/deployment/production/build.sh" "$@"; }
expect_failure() {
  if "$@"; then echo 'Unexpected build success.' >&2; exit 1; fi
}

for invalid in '' HEAD "${commit:0:12}" "$(printf '%040d' 1)"; do
  : > "$root/calls"
  expect_failure build "$invalid"
  if grep -q '^build' "$root/calls"; then exit 1; fi
done

# A failed build can continue without repeating the finished images.
export FAILING=mcp
expect_failure build "$commit"
unset FAILING
test ! -e "$root/images/codomain-mcp:$commit"

# Only committed files reach the images.
printf 'changed\n' > "$root/repository/deployment/local/Dockerfile"
: > "$root/calls"
build "$commit"
test "$(grep -c '^build' "$root/calls")" -eq 3
for service in web api mcp worker scanner; do
  test "$(cat "$root/images/codomain-$service:$commit")" = "$commit"
done

: > "$root/calls"
build "$commit"
if grep -q '^build' "$root/calls"; then echo 'A finished image was built again.' >&2; exit 1; fi

printf 'another revision\n' > "$root/images/codomain-api:$commit"
expect_failure build "$commit"
echo 'PASS: only an exact commit is built, from committed files, once, and a mislabelled image is refused.'
