# App artwork sources

The mark is a rising timeline: two milestone rings lead to a large disc (the result) with a maple leaf cut out of it.
Colours: maple red `#D10024` and white only.

The leaf is an original, generic 5-lobe leaf drawn for this app. It has five smooth, unserrated pointed lobes, rounded tips, deep V-sinuses and a short, thick stem.
It is deliberately not the 11-point stylised leaf of the Canadian flag, nor any government mark. There are no flag bars and no red-white-red arrangement.

In every file the leaf is a **cutout** (an SVG mask) in the disc, so whatever is behind the mark shows through:
- On the icon and favicon, the red tile shows through: a red leaf on a white disc.
- On the Android adaptive icon, the `#D10024` background colour shows through: the same look.
- On the splash, the white splash background shows through: a white leaf on a red disc.

| Source | Output | Notes |
| --- | --- | --- |
| `icon.svg` | `../icon.png` 1024x1024, RGB with no alpha | Full-bleed red. iOS adds its own rounded corners. |
| `adaptive-icon.svg` | `../adaptive-icon.png` 1024x1024, transparent | White mark inside the 66dp safe circle. The red background comes from `android.adaptiveIcon.backgroundColor` (`#D10024`) in `app.json`. |
| `splash.svg` | `../splash.png` 1024x1024, transparent | Red mark. `expo-splash-screen` centres it on `#ffffff`, scaled to `imageWidth` dp (default 100). |
| `favicon.svg` | `../favicon.png` 48x48, transparent corners | Rounded red tile. |

`alternates/` holds the rejected versions:
- `concept-a-check.svg`: the same timeline, with a check mark in the result disc instead of the leaf.
- `concept-b-vertical-timeline.svg`: a vertical timeline. It looked like a lollipop or key at small sizes.

## Regenerate

Requires `rsvg-convert` (`brew install librsvg`) and `python3` with Pillow, which is used to remove the alpha channel from `icon.png`.

```sh
sh assets/source/build.sh
```

This runs the following:

```sh
cd assets/source
rsvg-convert -w 1024 -h 1024 icon.svg -o ../icon.png
rsvg-convert -w 1024 -h 1024 adaptive-icon.svg -o ../adaptive-icon.png
rsvg-convert -w 1024 -h 1024 splash.svg -o ../splash.png
rsvg-convert -w 48 -h 48 favicon.svg -o ../favicon.png
python3 -c "from PIL import Image; Image.open('../icon.png').convert('RGB').save('../icon.png', optimize=True)"
sips -g pixelWidth -g pixelHeight -g hasAlpha ../icon.png ../adaptive-icon.png ../splash.png ../favicon.png
```

The mark geometry, including the leaf path in the `leaf-cutout` mask, is the same in all four SVGs. Only the outer `scale()` and the colours differ. If you change the shape, change it in every file.
