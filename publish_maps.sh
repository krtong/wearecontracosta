#!/bin/bash
# Sends one old map's files to its own Cloudflare Pages project, outside the 1 GB of GitHub Pages:
#   ./publish_maps.sh <folder with the map's files> <project name, such as wcc-map-1500s>
# The folder holds the files flat, named as in hist/ (a_8_18_9_0.avif, h_8_18_9.avif, ...). All of a map's files go together: what
# is missing from the folder disappears from the map. Files Cloudflare already has are not sent again. With DRY=1 nothing is sent.
# It goes straight to Cloudflare because maps of 2 to 3.5 GB don't fit in GitHub's branches. The environment needs two variables:
# CLOUDFLARE_API_TOKEN (permission Account, Cloudflare Pages, Edit, and nothing else) and CLOUDFLARE_ACCOUNT_ID.
set -euo pipefail
from=$(realpath "$1") project=$2 out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
[[ $project =~ ^[a-z0-9][a-z0-9-]{0,56}[a-z0-9]$ ]] || { echo "project name: small letters, digits and dashes" >&2; exit 1; }
mkdir "$out/hist"
find "$from" -maxdepth 1 -type f \( -name '*.avif' -o -name '*.webp' -o -name '*.bin' \) -exec cp -t "$out/hist" {} +
# any page may read the files, and a browser may keep them for good: a changed file gets a new ?v= from hist/catalog.json
printf '/hist/*\n  Access-Control-Allow-Origin: *\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable\n' > "$out/_headers"
n=$(find "$out/hist" -type f | wc -l)
big=$(find "$out/hist" -type f -size +25M | head -1)
[ "$n" -gt 0 ] || { echo "no map files in $from" >&2; exit 1; }
[ "$n" -lt 20000 ] || { echo "$n files: over the 20,000 a project may hold" >&2; exit 1; }
[ -z "$big" ] || { echo "$big is over 25 MiB" >&2; exit 1; }
echo "$n files, $(du -sm "$out" | cut -f1) MB for $project"
[ -z "${DRY:-}" ] || exit 0
: "${CLOUDFLARE_API_TOKEN:?is not set}" "${CLOUDFLARE_ACCOUNT_ID:?is not set}"
cd "$out"
list=$(npx --yes wrangler@4 pages project list --json)
# --force: a new project is a Pages one; without it wrangler would make a Worker
grep -q "\"$project\"" <<< "$list" || npx --yes wrangler@4 pages project create "$project" --force --production-branch main
npx --yes wrangler@4 pages deploy . --project-name "$project" --branch main
