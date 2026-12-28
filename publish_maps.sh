#!/bin/bash
# Sends one old map's files to its own Cloudflare Pages project, outside the 1 GB of GitHub Pages:
#   ./publish_maps.sh <folder with the map's files> <project name, such as wcc-map-1500s>
# The folder holds the files flat, named as in hist/ (a_8_18_9_0.avif, h_8_18_9.avif, ...). They go to the branch maps/<project>,
# always as a single commit that replaces the one before, and the "Publish map files" workflow puts them on Cloudflare. All of a
# map's files go together: what is missing from the folder disappears from the map. With DRY=1 nothing is pushed.
set -euo pipefail
from=$(realpath "$1") project=$2 repo=$(cd "$(dirname "$0")" && pwd) out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
[[ $project =~ ^[a-z0-9][a-z0-9-]{0,56}[a-z0-9]$ ]] || { echo "project name: small letters, digits and dashes" >&2; exit 1; }
mkdir -p "$out/hist" "$out/.github/workflows"
find "$from" -maxdepth 1 -type f \( -name '*.avif' -o -name '*.webp' -o -name '*.bin' \) -exec cp -t "$out/hist" {} +
# any page may read the files, and a browser may keep them for good: a changed file gets a new ?v= from hist/catalog.json
printf '/hist/*\n  Access-Control-Allow-Origin: *\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable\n' > "$out/_headers"
cp "$repo/.github/workflows/maps.yml" "$out/.github/workflows/"
n=$(find "$out/hist" -type f | wc -l)
big=$(find "$out/hist" -type f -size +25M | head -1)
[ "$n" -gt 0 ] || { echo "no map files in $from" >&2; exit 1; }
[ "$n" -lt 20000 ] || { echo "$n files: over the 20,000 a project may hold" >&2; exit 1; }
[ -z "$big" ] || { echo "$big is over 25 MiB" >&2; exit 1; }
echo "$n files, $(du -sm "$out" | cut -f1) MB for $project"
[ -z "${DRY:-}" ] || exit 0
git -C "$out" init -q -b "maps/$project"
git -C "$out" add -A
git -C "$out" -c user.name="$(git -C "$repo" config user.name)" -c user.email="$(git -C "$repo" config user.email)" commit -qm "Map files for $project"
git -C "$out" push -qf "$(git -C "$repo" remote get-url origin)" "maps/$project"
