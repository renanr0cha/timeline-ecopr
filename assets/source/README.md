# App artwork sources

The mark is a white maple leaf over a short timeline: three nodes on a line, the first two hollow (milestones passed) and the last one filled (the result).
Colours: maple red `#D10024` and white only.

The leaf is an original stylised 11-point maple leaf computed in `generate.py` (`LEAF_RIGHT` holds the right half of the outline; the left half is its mirror image). It has a top lobe with a tip and one side point on each side, two side lobes with three points each, two small lower lobes and a short stem, all with straight edges.
It is not traced from the Canadian flag or any other artwork, and the composition avoids flag and government cues: no red-white-red bars, no flag proportions, and the leaf is white on red rather than red on a white panel.

The mark has no background colour of its own (the rings are unfilled and the connectors stop at the ring strokes), so it works on any background.

| Source | Output | Notes |
| --- | --- | --- |
| `icon.svg` | `../icon.png` 1024x1024, RGB with no alpha | Full-bleed red, white mark. The leaf is about 63% of the width. iOS adds its own rounded corners. |
| `adaptive-icon.svg` | `../adaptive-icon.png` 1024x1024, transparent | White mark scaled by 0.72, so it sits inside the 66dp safe circle (radius 276 px of the 313 px allowed). The red background comes from `android.adaptiveIcon.backgroundColor` (`#D10024`) in `app.json`. |
| `splash.svg` | `../splash.png` 1024x1024, transparent | Red mark. `expo-splash-screen` centres it on `#ffffff`, scaled to `imageWidth` dp (default 100). |
| `favicon.svg` | `../favicon.png` 48x48, transparent corners; also copied to `../../site/public/favicon.png` | Rounded red tile with the leaf alone: the timeline is noise at 16 to 48 px. |

`alternates/` holds the candidates that were not chosen (`generate.py` writes the `candidate-*` files):
- `candidate-1-dots.svg`: the chosen design, for comparison.
- `candidate-2-growing-dots.svg`: the leaf over three solid dots growing left to right. It read as a "loading" ellipsis.
- `candidate-3-progress-arc.svg`: the leaf inside a three-quarter progress arc. The arc competed with the leaf, forced it smaller and read as a refresh/loading spinner.
- `candidate-4-progress-bar.svg`: the leaf over a progress bar. It read as a battery or download indicator.
- `candidate-5-red-on-white-dots.svg`: the chosen layout as a red leaf on white. Weaker on light home screens and closer to the flag's centre panel.
- `previous-5-lobe-leaf.svg`: the previous icon (rising timeline with a 5-lobe leaf cut out of a disc). At small sizes its leaf read as a star or a blob.
- `concept-a-check.svg`, `concept-b-vertical-timeline.svg`: earlier rejected concepts.

## Regenerate

Requires `python3` with Pillow (used to remove the alpha channel from `icon.png`) and `rsvg-convert` (`brew install librsvg`).

```sh
sh assets/source/build.sh
```

This runs `generate.py`, which rewrites `icon.svg`, `adaptive-icon.svg`, `splash.svg`, `favicon.svg` and the `alternates/candidate-*.svg` files, then renders the PNGs with `rsvg-convert`, flattens `icon.png` to RGB, copies the favicon to the website and prints the sizes with `sips`.

Change the artwork in `generate.py`, not in the generated SVGs: hand edits to them are overwritten by the next build.
