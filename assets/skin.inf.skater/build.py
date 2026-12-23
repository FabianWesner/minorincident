"""Skater kid, authored from scratch: run paint.py first (it runs sculpt.py), then this in Blender.

The rig, joint caps and GLB export are the shared ones of tools/blender/figures/atelier.py.
"""

from pathlib import Path
import sys

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures"))
from atelier import CACHE, Figure, export

# Raw ends of what is cut: middle, direction and radius. Hidden until then.
STUMPS = {
    "head": ((-0.052, 0.929, 0), (0.1, 1, 0), 0.055),
    **{"arm" + s: ((-0.032, 0.824, k * 0.233), (0.30, -0.15, k), 0.064) for s, k in (("L", -1), ("R", 1))},
    **{"foreArm" + s: ((0.066, 0.737, k * 0.306), (0.55, -0.55, k * 0.62), 0.032) for s, k in (("L", -1), ("R", 1))},
    **{"leg" + s: ((x, 0.404, k * 0.100), (0, -0.8, k * 0.6), 0.066) for s, k, x in (("L", -1, -0.02), ("R", 1, 0.0))},
}


def load(f, lod):
    d = np.load(CACHE / f"skater.lod{lod}.npz")
    f.verts = [tuple(p) for p in d["v"].tolist()]
    f.faces = [tuple(t) for t in d["f"].tolist()]
    f.corner_uv = d["uv"].tolist()
    f.colors = [1.0] * (3 * len(f.verts))
    f.roles = d["role"].tolist()
    f.stumps = STUMPS
    f.influences = lambda: ((int(i), int(j), float(w)) for i, j, w in d["w"])


export(__file__, lambda f: load(f, 0))
for lod in (1, 2):
    body = Figure(CACHE / "inf.skater.lod0.json")
    load(body, lod)
    body.export(Path(__file__).parent / f"model.lod{lod}.glb")
