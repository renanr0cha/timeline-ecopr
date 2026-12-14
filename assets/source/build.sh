#!/bin/sh
# Regenerates the SVG sources (from generate.py) and then the PNG app assets.
# Needs: python3 with Pillow (for removing the alpha channel from icon.png) and rsvg-convert (brew install librsvg).
set -eu
cd "$(dirname "$0")"
OUT=..

python3 generate.py

rsvg-convert -w 1024 -h 1024 icon.svg -o "$OUT/icon.png"
rsvg-convert -w 1024 -h 1024 adaptive-icon.svg -o "$OUT/adaptive-icon.png"
rsvg-convert -w 1024 -h 1024 splash.svg -o "$OUT/splash.png"
rsvg-convert -w 48 -h 48 favicon.svg -o "$OUT/favicon.png"

# App Store icons must not have an alpha channel: flatten icon.png to RGB.
python3 -c "from PIL import Image; Image.open('$OUT/icon.png').convert('RGB').save('$OUT/icon.png', optimize=True)"

# The website uses the same favicon.
cp "$OUT/favicon.png" "$OUT/../site/public/favicon.png"

sips -g pixelWidth -g pixelHeight -g hasAlpha "$OUT/icon.png" "$OUT/adaptive-icon.png" "$OUT/splash.png" "$OUT/favicon.png" "$OUT/../site/public/favicon.png"
