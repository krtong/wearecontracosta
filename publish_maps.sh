#!/bin/bash
# Sends the closest pictures of one old map to its own Cloudflare Pages project, outside the 1 GB of GitHub Pages.
#   CLOUDFLARE_ACCOUNT_ID=... CLOUDFLARE_API_TOKEN=... ./publish_maps.sh <folder with the map's files> <project name>
# The folder holds the files flat, named as in hist/ (a_8_18_9_0.avif, h_8_18_9.avif, ...). All of a map's files go up together:
# a deployment replaces the one before it. Create the project once with: npx wrangler pages project create <name> --production-branch main
# With DRY=1 it only prepares the folder and says where it is. Limits of a project on the free plan: 20,000 files, 25 MiB a file.
set -euo pipefail
from=$1 project=$2 out=$(mktemp -d)
mkdir "$out/hist"
find "$from" -maxdepth 1 -type f \( -name '*.avif' -o -name '*.webp' -o -name '*.bin' \) -exec cp -t "$out/hist" {} +
# any page may read the files, and a browser may keep them for good: a changed file gets a new ?v= from hist/catalog.json
printf '/hist/*\n  Access-Control-Allow-Origin: *\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable\n' > "$out/_headers"
n=$(find "$out/hist" -type f | wc -l)
big=$(find "$out/hist" -type f -size +25M | head -1)
[ "$n" -gt 0 ] || { echo "no map files in $from" >&2; exit 1; }
[ "$n" -lt 20000 ] || { echo "$n files: over the 20,000 a project may hold" >&2; exit 1; }
[ -z "$big" ] || { echo "$big is over 25 MiB" >&2; exit 1; }
echo "$n files, $(du -sm "$out" | cut -f1) MB in $out"
[ -n "${DRY:-}" ] && exit 0
npx --yes wrangler@4 pages deploy "$out" --project-name "$project" --branch main
rm -r "$out"
