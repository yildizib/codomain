#!/bin/sh
set -eu

read_secret() {
  if [ ! -f "$1" ] || [ ! -r "$1" ]; then
    printf '%s must be a readable mounted secret.\n' "$2" >&2
    return 1
  fi
  value=$(cat "$1") || return 1
  if [ -z "$value" ]; then
    printf '%s must not be empty.\n' "$2" >&2
    return 1
  fi
  printf '%s' "$value"
}

if [ -n "${CODOMAIN_DB_PASSWORD_FILE:-}" ]; then
  CODOMAIN_DB_PASSWORD=$(read_secret "$CODOMAIN_DB_PASSWORD_FILE" CODOMAIN_DB_PASSWORD_FILE)
  export CODOMAIN_DB_PASSWORD
fi
if [ -n "${CODOMAIN_IDENTITY_KEY_FILE:-}" ]; then
  CODOMAIN_IDENTITY_KEY=$(read_secret "$CODOMAIN_IDENTITY_KEY_FILE" CODOMAIN_IDENTITY_KEY_FILE)
  if [ "${#CODOMAIN_IDENTITY_KEY}" -ne 64 ]; then
    printf '%s\n' 'CODOMAIN_IDENTITY_KEY_FILE must contain a 256-bit hexadecimal key.' >&2
    exit 1
  fi
  case "$CODOMAIN_IDENTITY_KEY" in
    *[!0-9A-Fa-f]*)
      printf '%s\n' 'CODOMAIN_IDENTITY_KEY_FILE must contain a 256-bit hexadecimal key.' >&2
      exit 1
      ;;
  esac
  export CODOMAIN_IDENTITY_KEY
fi
if [ -n "${CODOMAIN_GOOGLE_CLIENT_SECRET_FILE:-}" ]; then
  CODOMAIN_GOOGLE_CLIENT_SECRET=$(read_secret "$CODOMAIN_GOOGLE_CLIENT_SECRET_FILE" CODOMAIN_GOOGLE_CLIENT_SECRET_FILE)
  export CODOMAIN_GOOGLE_CLIENT_SECRET
fi

exec "$@"
