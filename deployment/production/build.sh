#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 1 || ! $1 =~ ^[a-f0-9]{40}$ ]]; then
  echo 'Usage: build.sh COMMIT (the full 40-character commit)' >&2
  exit 2
fi
release=$1
directory=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
git -C "$directory" cat-file -e "$release^{commit}" 2>/dev/null ||
  { echo 'Fetch the release commit before building it.' >&2; exit 1; }

label=org.opencontainers.image.revision
# Build the committed files, never local changes in the checkout.
source=$(mktemp -d)
trap 'rm -rf -- "$source"' EXIT
git -C "$directory/../.." archive "$release" | tar -x -C "$source"

for service in web api mcp worker scanner; do
  image="codomain-$service:$release"
  # A finished image is never rebuilt, so a rollback runs what ran before.
  if revision=$(docker image inspect --format "{{index .Config.Labels \"$label\"}}" "$image" 2>/dev/null); then
    [[ $revision == "$release" ]] ||
      { echo "$image was not built from this commit." >&2; exit 1; }
    continue
  fi
  if [[ $service == scanner ]]; then
    target=("$source/deployment/local/clamav")
  else
    target=(--file "$source/deployment/local/Dockerfile" --target "$service" "$source")
  fi
  docker build --label "$label=$release" --tag "$image" "${target[@]}"
done
printf 'Built release %s.\n' "$release"
