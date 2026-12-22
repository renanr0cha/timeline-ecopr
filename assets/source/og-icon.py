#!/usr/bin/env python3
"""Redraws the small app icon in the website's link previews (og-en.png, og-fr.png).

The previews have no editable source: only the icon tile, at a fixed place on their
white background, is replaced. Run by build.sh after ../icon.png is written.
"""
import os
import sys

from PIL import Image, ImageDraw

X, Y, SIZE, RADIUS = 72, 74, 64, 14
SS = 8  # supersampling for the rounded corners

here = os.path.dirname(os.path.abspath(__file__))
icon = Image.open(os.path.join(here, "..", "icon.png")).convert("RGB").resize((SIZE, SIZE), Image.LANCZOS)
mask = Image.new("L", (SIZE * SS, SIZE * SS), 0)
ImageDraw.Draw(mask).rounded_rectangle((0, 0, SIZE * SS - 1, SIZE * SS - 1), RADIUS * SS, fill=255)
mask = mask.resize((SIZE, SIZE), Image.LANCZOS)
tile = Image.new("RGB", (SIZE, SIZE), "white")
tile.paste(icon, (0, 0), mask)

for path in sys.argv[1:]:
    preview = Image.open(path).convert("RGB")
    if preview.size != (1200, 630):
        sys.exit(f"{path}: expected 1200x630, got {preview.size}. Check the icon position in og-icon.py.")
    preview.paste(tile, (X, Y))
    preview.save(path, optimize=True)
