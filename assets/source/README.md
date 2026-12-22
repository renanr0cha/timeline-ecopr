# App artwork sources

The mark is a short timeline rising from left to right: two hollow rings (milestones passed) leading to a large disc with a check mark (the result).
Colours: red `#D10024` and white only. There is no maple leaf: the leaf on red is close to the Canadian flag, and app stores reject apps that look governmental.

The geometry is computed by `mark_rising` in `generate.py`. The rings, connectors and check share one stroke weight (`STROKE`), both connectors have the same visible length, and the mark is placed between its bounding-box centre and its centre of mass so it looks centred (`RISE_CENTRE`).

The mark has no background colour of its own (the rings are unfilled, the connectors stop inside the ring strokes and the check is a hole), so it works on any background.

| Source | Output | Notes |
| --- | --- | --- |
| `icon.svg` | `../icon.png` 1024x1024, RGB with no alpha; also `../../site/public/apple-touch-icon.png` 180x180 | Full-bleed red, white mark about 65% of the width. iOS adds its own rounded corners. The sign-in screen shows this file too. |
| `adaptive-icon.svg` | `../adaptive-icon.png` 1024x1024, transparent | White mark scaled by 0.62, so it sits inside the 66dp safe circle (radius 291 px of the 313 px allowed). The red background comes from `android.adaptiveIcon.backgroundColor` (`#D10024`) in `app.json`. The same file is the `monochromeImage` for Android themed icons, which only use its shape. |
| `splash.svg` | `../splash.png` 1024x1024, transparent | Red mark. `expo-splash-screen` centres it on `#ffffff`, scaled to `imageWidth` dp (default 100). |
| `favicon.svg` | `../favicon.png` 48x48, transparent corners; also copied to `../../site/public/favicon.png` | Rounded red tile with the check disc alone: the timeline is noise at 16 to 48 px. |
| `og-icon.py` | the icon in `../../site/public/img/og-en.png` and `og-fr.png` | The link previews are drawn in `../../site/tools/og.html`. Only their icon tile is redrawn here, from `../icon.png`. |

## Alternates

`alternates/` holds the designs that are not used. `generate.py` writes `previous-maple-leaf.svg` and the `candidate-*` files; the others are static.

Without a leaf:
- `concept-a-check.svg`: first draft of the current icon.
- `concept-b-vertical-timeline.svg`: a vertical timeline with a check at the top.

With a leaf:
- `previous-maple-leaf.svg`: the previous icon, an original stylised 11-point leaf (`LEAF_RIGHT` in `generate.py`) over a three-node timeline. It was called `candidate-1-dots.svg`.
- `candidate-2-growing-dots.svg`: the leaf over three solid dots growing left to right. It read as a "loading" ellipsis.
- `candidate-3-progress-arc.svg`: the leaf inside a three-quarter progress arc. It read as a refresh/loading spinner.
- `candidate-4-progress-bar.svg`: the leaf over a progress bar. It read as a battery or download indicator.
- `candidate-5-red-on-white-dots.svg`: the previous layout as a red leaf on white, closer to the flag's centre panel.
- `previous-5-lobe-leaf.svg`: an older icon (rising timeline with a 5-lobe leaf cut out of a disc). At small sizes its leaf read as a star or a blob.

To go back to the leaf icon, set `MARK = "leaf"` in `generate.py` and run the build. It also restores the splash, favicon, website icons and link previews.

## Regenerate

Requires `python3` with Pillow (used to remove the alpha channel from `icon.png` and to update the link previews) and `rsvg-convert` (`brew install librsvg`).

```sh
sh assets/source/build.sh
```

This runs `generate.py`, which rewrites `icon.svg`, `adaptive-icon.svg`, `splash.svg`, `favicon.svg` and the generated files in `alternates/`, then renders the PNGs with `rsvg-convert`, flattens `icon.png` to RGB, updates the website's favicon, touch icon and link previews, and prints the sizes with `sips`.

Change the artwork in `generate.py`, not in the generated SVGs: hand edits to them are overwritten by the next build.
