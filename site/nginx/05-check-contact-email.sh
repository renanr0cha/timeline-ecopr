#!/bin/sh
# Runs before nginx renders its config template (20-envsubst-on-templates.sh).
#
# CONTACT_EMAIL is pasted into nginx.conf inside single quotes and into every
# HTML page, so a quote, semicolon, brace or angle bracket in it could break
# the config or the pages. Accept only a plain address and refuse to start
# otherwise (the entrypoint runs with `set -e`, so a non-zero exit stops it).
set -eu

if ! printf '%s' "${CONTACT_EMAIL:-}" | grep -Eq '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'; then
  echo "$0: CONTACT_EMAIL must be a plain email address (letters, digits, . _ % + - and one @); refusing to start" >&2
  exit 1
fi
