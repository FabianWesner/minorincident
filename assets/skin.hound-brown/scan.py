"""The hounds' coat, painted on their scan (tools/blender/figures/scan_coat.py); one coat for each of the three.
Run before the build.py of skin.hound-brown, skin.hound-black and skin.hound-cream:

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.hound-brown/scan.py
"""

from functools import partial
from pathlib import Path
import sys

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from scan_coat import Coat, deliver, mix, smooth, unit  # noqa: E402

FACE = (0.70, 0.80, 0)
# Centre, reach and gain: where the reducer spends its triangles and the unwrapper its texels.
FOCUS = [(FACE, 0.16, 1.9)]


def flow(p):
    """Back from the nose, down ears, breast, flanks and legs, back along the tail."""
    x, y, z = p.T
    way = np.column_stack([np.full(len(p), -0.8), np.full(len(p), -0.6), 0 * x])
    mix(way, [-0.15, -1.0, 0.0], np.maximum(smooth(0.42, 0.30, y), smooth(0.36, 0.46, x) * smooth(0.68, 0.60, y)))
    head = smooth(0.40, 0.48, x) * smooth(0.64, 0.70, y)
    way += (unit(p - [0.88, 0.78, 0]) - way) * head[:, None]
    mix(way, [-0.1, -1.0, 0.0], head * smooth(0.13, 0.17, abs(z)))
    mix(way, [-0.8, 0.5, 0.0], smooth(-0.42, -0.5, x) * smooth(0.45, 0.5, y))
    return unit(way)


def paint(coat, scan, dye=None):
    c = coat.matched(scan, "near.glb")
    p = coat.p
    x, y, z = p.T
    face = smooth(0.17, 0.12, np.linalg.norm(p - FACE, axis=1))
    red, green, blue = scan.T
    fur = (green > red * 0.52) & (scan.max(1) > 0.24) & (red - blue > 0.08)
    metal = (x > 0.50) & (y > 0.42) & (y < 0.60) & (abs(z) < 0.2) & (green > red * 0.72) & (blue < red * 0.45)
    fur = np.where(fur & ~metal, 1.0, 0.0)
    if dye:
        # The brown one's own light and dark: breast, belly, feet and tufts are pale, back and ears full of colour.
        full = smooth(0.42, 0.66, (c[:, 0] - c[:, 2]) / np.maximum(c[:, 0], 0.05)) * smooth(1.0, 0.8, c @ [0.3, 0.6, 0.1])
        full = full[coat.tree.query(p, k=40)[1]].mean(1)
        own = np.tile(dye["pale"], (len(p), 1)).astype(float)
        mix(own, dye["full"], full)
        dark = smooth(0.42, 0.26, scan.max(1))
        mix(c, own, fur * (1 - dark))
        # Nose and claws follow the coat.
        mix(c, c * dye["nose"], dark * smooth(0.12, 0.05, red - blue) + smooth(0.70, 0.73, x) * dark)
    coat.shade(c, 0.6 + 0.4 * fur, 1.1)
    coarse = coat.comb(c, fur * (1 - 0.65 * face))
    mix(c, dye["tips"] if dye else [1.0, 0.76, 0.46], fur * (1 - face) * 0.35 * smooth(0.9, 2.2, coarse))
    return c


COATS = {
    "scan": None,
    "scan-black": dict(nose=[0.45, 0.6, 0.65], full=[0.150, 0.130, 0.135], pale=[0.62, 0.45, 0.29], tips=[0.34, 0.30, 0.31]),
    "scan-cream": dict(nose=1.0, full=[0.86, 0.74, 0.57], pale=[0.95, 0.89, 0.79], tips=[1.0, 0.95, 0.86]),
}

if __name__ == "__main__":
    for folder, dye in COATS.items():
        deliver(Coat("astra-live-hound", flow, partial(paint, dye=dye)), 1024, 3815, FOCUS, "near.glb", folder=folder)
