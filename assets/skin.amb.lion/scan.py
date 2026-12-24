"""The zoo lion's coat, painted on his own scan (tools/blender/figures/scan_coat.py). Run before build.py:

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.amb.lion/scan.py
"""

from pathlib import Path
import sys

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from scan_coat import Coat, deliver, mix, smooth, unit  # noqa: E402

FACE = (0.68, 0.70, 0)
# Centre, reach and gain: where the reducer spends its triangles and the unwrapper its texels.
FOCUS = [(FACE, 0.17, 1.9)]


def flow(p):
    """Back from the nose over the mane, down flanks and legs, along the tail to its tuft."""
    x, y, z = p.T
    way = np.column_stack([np.full(len(p), -0.8), np.full(len(p), -0.4), 0 * x])
    mix(way, [-0.1, -1.0, 0.0], smooth(0.42, 0.28, y))
    mane = smooth(0.10, 0.22, x) * smooth(0.36, 0.44, y)
    way += (unit(p - [0.80, 0.70, 0]) + [-0.15, -0.35, 0] - way) * mane[:, None]
    mix(way, [-0.9, -0.5, 0.0], smooth(-0.50, -0.56, x))
    return unit(way)


def paint(coat, scan):
    c = coat.matched(scan, "lod0.glb")
    p = coat.p
    x, y, z = p.T
    # The scan's own red locks and yellow coat, told apart before the match.
    mane = smooth(1.55, 2.1, scan[:, 0] / np.maximum(scan[:, 1], 0.02)) * (scan[:, 0] > 0.12) * ((x > 0.05) | (x < -0.45)) * (y > 0.2)
    face = smooth(0.17, 0.12, np.linalg.norm(p - FACE, axis=1)) * (1 - mane)
    detail = (scan.max(1) < 0.22).astype(float)
    coat.shade(c, 0.7 + 0.4 * mane, 1.1)
    # The black claws and the lines of the face stay clean.
    coarse = coat.comb(c, (0.42 + 0.75 * mane) * (1 - 0.75 * face) * (1 - detail))
    mix(c, [0.95, 0.43, 0.13], mane * 0.45 * smooth(0.8, 2.1, coarse))
    mix(c, [0.93, 0.66, 0.30], (1 - mane) * (1 - detail) * (1 - face) * 0.25 * smooth(1.0, 2.2, coarse) * smooth(0.10, 0.25, scan[:, 0] - scan[:, 2]))
    return c


if __name__ == "__main__":
    deliver(Coat("astra-live-lion", flow, paint), 1024, 5990, FOCUS, paws=True)
