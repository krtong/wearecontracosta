#!/bin/sh
# Xcode runs this at the end of a build: it puts the map's files into the app. They are the website's own, taken from this
# repository, so the two never differ. Photos sharper than 5 m a dot stay out; the app fetches them when they are looked at.
set -e
here=$(cd "$(dirname "$0")" && pwd); site="$here/.."; app="$TARGET_BUILD_DIR/$UNLOCALIZED_RESOURCES_FOLDER_PATH"; map="$app/Map"
mkdir -p "$map"
cp "$site"/tpk_naip/manifest.json "$site"/tpk_naip/[hp]_t_*.webp "$site"/tpk_naip/h_3_*_[456].webp "$site"/tpk_naip/f_[456]_*.avif "$map/"
cp "$site"/lite/meta.json "$site"/lite/ringz.json "$site"/lite/mask.png "$site"/lite/water.png "$site"/lite/shade.jpg "$site"/lite/g120.png "$site"/hist_light.jpg "$map/"
cp "$site"/coin/mr.webp "$site"/coin/ao.webp "$site"/coin/nm.webp "$site"/coin/dz.webp "$site"/coin/tod/*.webp "$map/"
# the stories, towns and bridges, and the old maps seen from far off; their sharper squares are fetched when they are looked at
cp "$site"/news.json "$site"/categories.json "$site"/bounds/places.json "$site"/bounds/towns.json "$site"/bridge3d.json "$site"/bridges3d.json "$site"/lite/height.png "$map/"
cp "$site"/hist/catalog.json "$site"/hist/a_[0-3]_*.webp "$site"/hist/relief_overview.webp "$site"/hist_dz.png "$site"/map1900_2k.png "$site"/stars.bin "$site"/moon.jpg "$here"/Data/fonts/*.ttf "$map/"
cp "$here"/Data/wall.astc "$here"/Data/seal.bin "$map/"
cp "$here/App/Shaders.msl" "$app/"
