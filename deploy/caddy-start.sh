#!/bin/sh
set -eu
case "${STATIC_PLATFORM_PREVIEW:-false}:${CADDYFILE:-Caddyfile}" in
  false:Caddyfile) ;;
  true:Caddyfile.static-pilot)
    wget -q -T 5 -O /dev/null http://172.29.18.3:3002/tls/startup || {
      echo 'static pilot ingress preflight failed' >&2
      exit 1
    };;
  *) echo 'Caddy profile mismatch' >&2; exit 1;;
esac
exec caddy run --config /etc/caddy/Caddyfile --adapter caddyfile
