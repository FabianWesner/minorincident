"""The zoo zebra's coat, painted on its own scan (tools/blender/figures/scan_coat.py). Run before build.py:

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.amb.zebra/scan.py
"""

from pathlib import Path
import sys

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from scan_coat import Coat, deliver, mix, smooth, unit  # noqa: E402

# Centre, reach and gain: where the reducer spends its triangles and the unwrapper its texels.
HOOVES = [(-0.44, 0.04, -0.17), (-0.35, 0.04, 0.17), (0.22, 0.04, -0.15), (0.30, 0.04, 0.145)]
FOCUS = [((0.50, 0.80, 0), 0.20, 1.7)] + [(hoof, 0.08, 1.35) for hoof in HOOVES]


def flow(p):
    """Back from the nose, up and back in the mane, down flanks and legs."""
    x, y, z = p.T
    way = np.column_stack([np.full(len(p), -0.9), np.full(len(p), -0.35), 0 * x])
    mix(way, [-0.05, -1.0, 0.0], smooth(0.45, 0.35, y))
    ridge = smooth(0.055, 0.04, abs(z)) * smooth(0.02, 0.08, x) * smooth(0.62, 0.70, y + 0.35 * (0.35 - x))
    mix(way, [-0.55, 1.0, 0.0], ridge)
    mix(way, [-0.2, -1.0, 0.0], smooth(-0.50, -0.55, x))
    return unit(way)


def paint(coat, scan):
    p = coat.p
    x, y, z = p.T
    light = scan @ [0.3, 0.6, 0.1]
    warm = scan[:, 0] - scan[:, 2]
    # Warm cream and brown-black, crisp between: the first match turned the cream pink and the black grey.
    pale = smooth(0.24, 0.40, light)
    c = np.tile([0.075, 0.058, 0.055], (len(p), 1)) + 0.35 * light[:, None] * (1 - pale[:, None])
    mix(c, np.array([0.93, 0.865, 0.775]) * np.clip(light / 0.72, 0.7, 1.08)[:, None], pale)
    rosy = smooth(0.12, 0.2, warm) * pale
    mix(c, scan * [1.05, 0.92, 0.88], rosy)
    # Dust on the lower legs and belly, soot on the muzzle.
    mix(c, [0.72, 0.58, 0.44], pale * 0.35 * smooth(0.26, 0.04, y))
    coat.shade(c, np.ones(len(p)), 1.0)
    mane = smooth(0.055, 0.04, abs(z)) * smooth(0.02, 0.08, x) * smooth(0.62, 0.70, y + 0.35 * (0.35 - x)) * (x < 0.52)
    muzzle = smooth(0.56, 0.60, x)
    eye = smooth(0.045, 0.03, np.linalg.norm(np.column_stack([x - 0.505, y - 0.80]), axis=1)) * (abs(z) > 0.05)
    coarse = coat.comb(c, (0.40 + 1.0 * mane) * (1 - 0.8 * muzzle) * (1 - eye) * (1 + 0.6 * (1 - pale)))
    mix(c, [0.42, 0.34, 0.28], mane * (1 - pale) * 0.55 * smooth(0.7, 2.0, coarse))
    return c


if __name__ == "__main__":
    deliver(Coat("astra-live-zebra", flow, paint), 1024, 5990, FOCUS, paws=True)
