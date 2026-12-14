#!/bin/sh
# Regenerates the PNG app assets from the SVG sources in this folder.
# Needs: rsvg-convert (brew install librsvg) and python3 with Pillow (for removing the alpha channel from icon.png).
set -eu
cd "$(dirname "$0")"
OUT=..

rsvg-convert -w 1024 -h 1024 icon.svg -o "$OUT/icon.png"
rsvg-convert -w 1024 -h 1024 adaptive-icon.svg -o "$OUT/adaptive-icon.png"
rsvg-convert -w 1024 -h 1024 splash.svg -o "$OUT/splash.png"
rsvg-convert -w 48 -h 48 favicon.svg -o "$OUT/favicon.png"

# App Store icons must not have an alpha channel: flatten icon.png to RGB.
python3 -c "from PIL import Image; Image.open('$OUT/icon.png').convert('RGB').save('$OUT/icon.png', optimize=True)"

sips -g pixelWidth -g pixelHeight -g hasAlpha "$OUT/icon.png" "$OUT/adaptive-icon.png" "$OUT/splash.png" "$OUT/favicon.png"
