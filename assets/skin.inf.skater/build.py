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
    **{"arm" + s: ((-0.034, 0.824, k * 0.206), (0.30, -0.15, k), 0.060) for s, k in (("L", -1), ("R", 1))},
    **{"foreArm" + s: ((0.070, 0.728, k * 0.316), (0.55, -0.55, k * 0.62), 0.043) for s, k in (("L", -1), ("R", 1))},
    **{"leg" + s: ((x, 0.428, k * 0.082), (0, -0.8, k * 0.6), 0.060) for s, k, x in (("L", -1, -0.02), ("R", 1, 0.0))},
}


def plugs(lod):
    """Torn cloth round wet flesh and a splintered bone. Arms, forearms and legs show theirs (stumpCaps in viewTraits.ts)."""
    names, out = ["head", "armL", "armR", "foreArmL", "foreArmR", "legL", "legR"], {}
    for name, (at, way, radius) in STUMPS.items():
        way = np.array(way, float) / np.linalg.norm(way)
        u = np.cross(way, [0.3, 0.2, 0.93])
        u /= np.linalg.norm(u)
        shown = name[:3] in ("arm", "for", "leg")
        n = {"arm": 5 + (lod == 0), "leg": 5 + (lod == 0), "for": 3 + 2 * (lod == 0)}.get(name[:3], 3)
        a = np.arange(n) * 2 * np.pi / n
        ring = lambda k, up, jag=0.0: np.array(at, float) + radius * k * (1 + 0.12 * np.sin(a * 2 + 1))[:, None] * (np.outer(np.cos(a), u) + np.outer(np.sin(a), np.cross(way, u))) + np.outer(up + jag * (np.arange(n) % 2), way)
        rings, colors = [ring(1.12, 0)], [[(0.30, 0.016, 0.016)]]
        if shown and lod == 0:
            rings = [ring(1.18, -0.004, 0.014), ring(0.70, 0.010, 0.006), ring(0.24, 0.022, 0.012)]
            colors = [[(0.030, 0.016, 0.034), (0.075, 0.010, 0.014)], [(0.33, 0.014, 0.014), (0.16, 0.006, 0.008)], [(0.50, 0.30, 0.16), (0.34, 0.12, 0.07)]]
        parent = "hip" if name[:3] == "leg" else name.replace("foreArm", "arm") if name[:4] == "fore" else "torso"
        out[name] = [dict(code=names.index(name), rings=[r.tolist() for r in rings], colors=colors, joints={parent: 1})]
    return out


def load(f, lod):
    d = np.load(CACHE / f"skater.lod{lod}.npz")
    f.verts = [tuple(p) for p in d["v"].tolist()]
    f.faces = [tuple(t) for t in d["f"].tolist()]
    f.corner_uv = d["uv"].tolist()
    f.colors = [1.0] * (3 * len(f.verts))
    f.roles = d["role"].tolist()
    f.stumps = plugs(lod)
    f.influences = lambda: ((int(i), int(j), float(w)) for i, j, w in d["w"])


export(__file__, lambda f: load(f, 0))
for lod in (1, 2):
    body = Figure(CACHE / "inf.skater.lod0.json")
    load(body, lod)
    body.export(Path(__file__).parent / f"model.lod{lod}.glb")
