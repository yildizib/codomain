#!/usr/bin/env bash
set -euo pipefail

release=${1:?Usage: check-images.sh COMMIT}
for service in web api mcp worker scanner; do
  revision=$(docker image inspect \
    --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' \
    "codomain-$service:$release") || revision=
  if [[ $revision != "$release" ]]; then
    echo "Build $release on this host first: codomain-$service is missing or belongs to another commit." >&2
    exit 1
  fi
done
