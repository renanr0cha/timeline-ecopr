#!/bin/sh
# Runs before nginx renders its config template, like 05-check-contact-email.sh.
#
# CF_BEACON_TOKEN is pasted into nginx.conf and into every page. Accept only the
# token itself, or nothing, and refuse to start otherwise. The usual mistake is
# to paste Cloudflare's whole <script> snippet.
set -eu

case "${CF_BEACON_TOKEN:-}" in
  *[!A-Za-z0-9_-]*)
    echo "$0: CF_BEACON_TOKEN must be the site token only (letters, digits, _ and -), not the whole snippet; refusing to start" >&2
    exit 1
    ;;
esac
