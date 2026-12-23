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
    "head": ((-0.052, 0.968, 0), (0.1, 1, 0), 0.078),
    **{"arm" + s: ((-0.050, 0.830, k * 0.226), (0.15, -0.1, k), 0.080) for s, k in (("L", -1), ("R", 1))},
    **{"leg" + s: ((x, 0.474, k * 0.098), (0, -0.95, k * 0.3), 0.092) for s, k, x in (("L", -1, -0.02), ("R", 1, 0.0))},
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
