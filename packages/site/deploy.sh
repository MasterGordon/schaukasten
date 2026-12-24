#!/bin/sh
# Builds the site and puts it on gordon.business (served by Caddy from /var/www/schaukasten).
set -eu
cd "$(dirname "$0")"
npx --yes pnpm@12.30.1 build
# The new files first, then the page that names them, then what is no longer used.
rsync -rtz --chmod=D755,F644 --exclude index.html dist/ root@gordon.business:/var/www/schaukasten/
rsync -rtz --chmod=D755,F644 --delete-after dist/ root@gordon.business:/var/www/schaukasten/
curl -fsS -o /dev/null -w "https://schaukasten.gordon.business: %{http_code}\n" https://schaukasten.gordon.business/
