#!/usr/bin/env python3
"""Writes the SVG sources for the PR Timeline app artwork.

The mark is a rising timeline: two milestone rings leading to a solid disc with a
check cut out (`mark_rising`). Set `MARK = "leaf"` below to go back to the
previous maple-leaf icon.

The leaf is only used by that previous icon and by the alternates. It is computed
here (not traced): `LEAF_RIGHT` lists the right half of the outline, from the top
tip clockwise to the bottom of the stem, in a 1000-unit box centred on x = 0. The
left half is its mirror image.

Run `sh build.sh` to regenerate the SVGs and then the PNGs.
"""
import os

RED = "#D10024"
WHITE = "#FFFFFF"

# Which design icon.svg, adaptive-icon.svg, splash.svg and favicon.svg use:
# "check" (no leaf) or "leaf" (the previous icon).
MARK = "check"

# Right half of an original stylised 11-point maple leaf: a top lobe with a
# tip and one side point each side, two side lobes with three points each, two
# small lower lobes and a short stem. Straight edges, symmetric.
LEAF_RIGHT = [
    (0, -520),   # top tip
    (78, -380),  # notch
    (175, -425),  # top lobe side point
    (100, -175),  # sinus between the top lobe and the side lobe
    (300, -290),  # side lobe upper point
    (318, -220),  # notch
    (510, -250),  # side lobe tip
    (420, -120),  # notch
    (470, -40),  # side lobe lower point
    (230, 45),   # sinus between the side lobe and the lower lobe
    (300, 205),  # lower lobe point
    (40, 140),   # inner corner at the stem
    (40, 290),   # bottom of the stem
]
LEAF_TOP, LEAF_BOTTOM = -520, 290
LEAF_W = 1020


def leaf_path():
    pts = LEAF_RIGHT + [(-x, y) for (x, y) in reversed(LEAF_RIGHT) if x != 0]
    return "M" + " L".join(f"{x:g} {y:g}" for x, y in pts) + " Z"


def leaf(cx, cy, width, fill):
    """The leaf with its bounding box centred on (cx, cy), `width` px wide."""
    s = width / LEAF_W
    mid = (LEAF_TOP + LEAF_BOTTOM) / 2
    return (f'<path transform="translate({cx:g} {cy:g}) scale({s:.4f}) translate(0 {-mid:g})" '
            f'd="{leaf_path()}" fill="{fill}"/>')


# ---------------------------------------------------------------- marks
# Each mark is drawn in a 1024 box centred on (512, 512) and returns SVG markup.

STROKE = 56          # rings, connectors and check all share this weight
RING_R = 68          # centre line of the ring stroke: 96 outside, 40 inside
DISC_R = 186
LINK_GAP = 60        # visible length of each connector, equal for both
# Point of the diagonal, measured from the first ring's centre, that is placed on
# the centre of the canvas. The bounding box centre is at 361 and the centre of
# mass at about 425; this sits between them, nearer the box, so the mark looks centred.
RISE_CENTRE = 374


def check(cx, cy, k, width, colour):
    """A check mark optically centred on (cx, cy); k = 1 fits the disc of mark_rising."""
    pts = [(-91, 1), (-25, 67), (93, -61)]
    d = " L".join(f"{cx + x * k:.1f} {cy + y * k:.1f}" for x, y in pts)
    return (f'<path d="M{d}" stroke="{colour}" stroke-width="{width}" fill="none" '
            f'stroke-linecap="round" stroke-linejoin="round"/>')


def disc_with_check(cx, cy, r, k, width, fg):
    """A solid disc with the check cut out, so the background shows through."""
    return "\n  ".join([
        '<mask id="check" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">'
        f'<rect width="1024" height="1024" fill="#FFFFFF"/>{check(cx, cy, k, width, "#000000")}</mask>',
        f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r}" fill="{fg}" mask="url(#check)"/>',
    ])


def mark_rising(fg, bg=None):
    """Chosen: a timeline rising at 45 degrees, two rings then a disc with a check.

    Like mark_dots it has no background colour of its own: the rings are
    unfilled, the connectors stop inside the ring strokes and the check is a hole.
    """
    import math
    ring_out = RING_R + STROKE / 2
    d2 = 2 * ring_out + LINK_GAP                   # second ring
    d3 = d2 + ring_out + LINK_GAP + DISC_R         # disc

    def at(d):
        o = (d - RISE_CENTRE) * math.sqrt(0.5)
        return 512 + o, 512 - o

    def link(a, b):
        (x0, y0), (x1, y1) = at(a), at(b)
        return f"M{x0:.1f} {y0:.1f} L{x1:.1f} {y1:.1f}"

    (x1, y1), (x2, y2), (x3, y3) = at(0), at(d2), at(d3)
    ring = f'r="{RING_R}" fill="none" stroke="{fg}" stroke-width="{STROKE}"'
    return "\n  ".join([
        f'<path d="{link(RING_R, d2 - RING_R)} {link(d2 + RING_R, d3 - DISC_R + 10)}" stroke="{fg}" stroke-width="{STROKE}"/>',
        f'<circle cx="{x1:.1f}" cy="{y1:.1f}" {ring}/>',
        f'<circle cx="{x2:.1f}" cy="{y2:.1f}" {ring}/>',
        disc_with_check(x3, y3, DISC_R, 1, STROKE, fg),
    ])


def mark_dots(fg, bg=None):
    """Previous icon: the leaf over a short timeline of three nodes, the last one filled.

    The rings are unfilled and the connectors stop at the ring strokes, so the
    mark has no background colour of its own and works on any background.
    """
    y, ring_r, ring_w, end_r, line_w = 792, 36, 26, 54, 30
    xs = (338, 512, 686)
    ring_in = ring_r  # connectors start inside the ring stroke, never in the hole
    return "\n  ".join([
        leaf(512, 412, 640, fg),
        f'<path d="M{xs[0] + ring_in} {y} L{xs[1] - ring_in} {y} M{xs[1] + ring_in} {y} L{xs[2] - end_r + 4} {y}" stroke="{fg}" stroke-width="{line_w}"/>',
        f'<circle cx="{xs[0]}" cy="{y}" r="{ring_r}" fill="none" stroke="{fg}" stroke-width="{ring_w}"/>',
        f'<circle cx="{xs[1]}" cy="{y}" r="{ring_r}" fill="none" stroke="{fg}" stroke-width="{ring_w}"/>',
        f'<circle cx="{xs[2]}" cy="{y}" r="{end_r}" fill="{fg}"/>',
    ])


def mark_growing_dots(fg, bg):
    """Leaf over three dots that grow left to right."""
    y = 796
    return "\n  ".join([
        leaf(512, 412, 640, fg),
        f'<circle cx="352" cy="{y}" r="26" fill="{fg}"/>',
        f'<circle cx="502" cy="{y}" r="38" fill="{fg}"/>',
        f'<circle cx="672" cy="{y}" r="52" fill="{fg}"/>',
    ])


def mark_arc(fg, bg):
    """Leaf inside a three-quarter progress arc that ends in a filled node."""
    import math
    r, cx, cy = 410, 512, 512
    a0, a1 = -90, 180  # from 12 o'clock clockwise to 9 o'clock
    x0, y0 = cx + r * math.cos(math.radians(a0)), cy + r * math.sin(math.radians(a0))
    x1, y1 = cx + r * math.cos(math.radians(a1)), cy + r * math.sin(math.radians(a1))
    return "\n  ".join([
        leaf(512, 530, 600, fg),
        f'<path d="M{x0:.1f} {y0:.1f} A{r} {r} 0 1 1 {x1:.1f} {y1:.1f}" stroke="{fg}" stroke-width="30" fill="none" stroke-linecap="round"/>',
        f'<circle cx="{x1:.1f}" cy="{y1:.1f}" r="48" fill="{fg}"/>',
    ])


def mark_bar(fg, bg):
    """Leaf over a progress bar about two-thirds full."""
    y, h, x0, x1 = 790, 64, 292, 732
    return "\n  ".join([
        leaf(512, 420, 620, fg),
        f'<rect x="{x0}" y="{y - h / 2}" width="{x1 - x0}" height="{h}" rx="{h / 2}" fill="none" stroke="{fg}" stroke-width="16"/>',
        f'<rect x="{x0}" y="{y - h / 2}" width="{(x1 - x0) * 0.68:.0f}" height="{h}" rx="{h / 2}" fill="{fg}"/>',
    ])


CANDIDATES = {
    "previous-maple-leaf": (mark_dots, WHITE, RED),
    "candidate-2-growing-dots": (mark_growing_dots, WHITE, RED),
    "candidate-3-progress-arc": (mark_arc, WHITE, RED),
    "candidate-4-progress-bar": (mark_bar, WHITE, RED),
    "candidate-5-red-on-white-dots": (mark_dots, RED, WHITE),
}


def svg(body, comment, background=None, rx=0):
    bg = f'\n  <rect width="1024" height="1024" rx="{rx}" fill="{background}"/>' if background else ""
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">\n'
            f'  <!-- {comment} Generated by generate.py: edit that file, not this one. -->{bg}\n  {body}\n</svg>\n')


def scaled(body, k):
    """Scales a mark about the centre of the 1024 box."""
    return f'<g transform="translate(512 512) scale({k}) translate(-512 -512)">\n  {body}\n  </g>'


# Outputs. The Android safe zone is a circle of 66/108 of the canvas (r = 313 px)
# and the farthest part of the mark must stay inside it once scaled:
#   check: the first ring reaches 374 + 96 = 470 px from the centre, * 0.62 = 291 px
#   leaf:  the filled end node reaches 384 px from the centre, * 0.72 = 276 px
DESIGNS = {
    "check": {
        "mark": mark_rising,
        "name": "a white rising timeline, two milestone rings leading to a check,",
        "icon_scale": 0.95,
        "adaptive_scale": 0.62,
        "splash_scale": 1.25,
        "splash_dy": 0,
        "favicon": lambda: disc_with_check(512, 512, 350, 1.8, 124, WHITE),
        "favicon_name": "the check node",
    },
    "leaf": {
        "mark": mark_dots,
        "name": "a white maple leaf over a three-node timeline",
        "icon_scale": 1,
        "adaptive_scale": 0.72,
        "splash_scale": 1.3,
        "splash_dy": 10,
        "favicon": lambda: leaf(512, 512, 780, WHITE),
        "favicon_name": "the leaf",
    },
}


def outputs():
    d = DESIGNS[MARK]
    mark_white = d["mark"](WHITE)
    icon = mark_white if d["icon_scale"] == 1 else scaled(mark_white, d["icon_scale"])
    splash = d["mark"](RED)
    if d["splash_dy"]:
        splash = f'<g transform="translate(0 {d["splash_dy"]})">{splash}</g>'
    return {
        "icon.svg": svg(icon,
                        f"PR Timeline app icon: {d['name']} on full-bleed red. "
                        "No transparency; iOS applies its own corner mask.", background=RED),
        "adaptive-icon.svg": svg(scaled(mark_white, d["adaptive_scale"]),
                                 "Android adaptive foreground and monochrome (themed) layer: transparent, white mark "
                                 "inside the 66dp safe circle. "
                                 "The red comes from android.adaptiveIcon.backgroundColor (#D10024) in app.json."),
        "splash.svg": svg(scaled(splash, d["splash_scale"]),
                          "Splash image: transparent, red mark. expo-splash-screen centres it on #ffffff."),
        "favicon.svg": svg(d["favicon"](),
                           f"Web favicon: rounded red tile with {d['favicon_name']} alone (the timeline is noise at 16 to 48 px).",
                           background=RED, rx=200),
    }


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    for name, text in outputs().items():
        with open(os.path.join(here, name), "w") as f:
            f.write(text)
    os.makedirs(os.path.join(here, "alternates"), exist_ok=True)
    for name, (fn, fg, bg) in CANDIDATES.items():
        with open(os.path.join(here, "alternates", name + ".svg"), "w") as f:
            f.write(svg(fn(fg, bg), f"Alternate {name}, not used by the app. Contains the maple leaf.", background=bg))


if __name__ == "__main__":
    main()
