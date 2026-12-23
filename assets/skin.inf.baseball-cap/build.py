"""Little-league kid, authored from scratch: run paint.py first (it runs sculpt.py), then this in Blender.

The rig, joint caps and GLB export are the shared ones of tools/blender/figures/atelier.py.
"""

from pathlib import Path
import sys

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures"))
from atelier import CACHE, Figure, export

# Raw ends of what is cut: middle, direction and radius. Hidden until then.
STUMPS = {
    "head": ((-0.090, 1.132, 0.004), (0.1, 1, 0), 0.072),
    **{"arm" + s: ((-0.082, 0.986, 0.012 + k * 0.202), (0.05, -0.12, k * 0.97), 0.064) for s, k in (("L", -1), ("R", 1))},
    **{"foreArm" + s: ((0.084, 0.713, k * 0.417), (0.72, -0.5, k * 0.48), 0.040) for s, k in (("L", -1), ("R", 1))},
    **{"leg" + s: ((-0.056, 0.472, k * 0.157), (0, -0.80, k * 0.60), 0.074) for s, k in (("L", -1), ("R", 1))},
}


def plugs(lod):
    """As the skater's: torn cloth round wet flesh and a splintered bone. Only arms and legs ever show theirs (stumpCaps in viewTraits.ts)."""
    names, out = ["head", "armL", "armR", "foreArmL", "foreArmR", "legL", "legR"], {}
    for name, (at, way, radius) in STUMPS.items():
        way = np.array(way, float) / np.linalg.norm(way)
        u = np.cross(way, [0.3, 0.2, 0.93])
        u /= np.linalg.norm(u)
        shown = name[:3] in ("arm", "leg")
        n = {"arm": (9, 5, 4)[lod], "leg": (9, 5, 4)[lod]}.get(name[:3], 3)
        a = np.arange(n) * 2 * np.pi / n
        ring = lambda k, up, jag=0.0: np.array(at, float) + (radius * k * (1 + 0.12 * np.sin(a * 2 + 1)))[:, None] * (np.outer(np.cos(a), u) + np.outer(np.sin(a), np.cross(way, u))) + np.outer(up + jag * (np.arange(n) % 2), way)
        rings, colors = [ring(1.12, 0)], [[(0.30, 0.016, 0.016)]]
        if shown and lod == 0:
            # Uneven tongues of flesh and cloth instead of an even polygon.
            torn = np.array([1.22, 0.98, 1.10, 0.92, 1.18, 1.00, 1.26, 0.94, 1.08])
            rings = [ring(torn, -0.012, 0.010), ring(0.80 * torn[::-1] ** 0.5, 0.012, 0.010), ring(0.27, 0.030, 0.010)]
            colors = [[(0.075, 0.008, 0.010), (0.040, 0.008, 0.012), (0.105, 0.010, 0.012)], [(0.21, 0.012, 0.012), (0.080, 0.004, 0.006), (0.15, 0.008, 0.008)], [(0.40, 0.26, 0.15), (0.20, 0.05, 0.035), (0.32, 0.17, 0.10)]]
        parent = "hip" if name[:3] == "leg" else name.replace("foreArm", "arm") if name[:4] == "fore" else "torso"
        out[name] = [dict(code=names.index(name), rings=[r.tolist() for r in rings], colors=colors, joints={parent: 1})]
    return out


def load(f, lod):
    d = np.load(CACHE / f"baseball-cap.lod{lod}.npz")
    f.verts = [tuple(p) for p in d["v"].tolist()]
    f.faces = [tuple(t) for t in d["f"].tolist()]
    f.corner_uv = d["uv"].tolist()
    f.colors = [1.0] * (3 * len(f.verts))
    f.roles = d["role"].tolist()
    f.stumps = plugs(lod)
    f.influences = lambda: ((int(i), int(j), float(w)) for i, j, w in d["w"])


export(__file__, lambda f: load(f, 0))
for lod in (1, 2):
    body = Figure(CACHE / "inf.baseball-cap.lod0.json")
    load(body, lod)
    body.export(Path(__file__).parent / f"model.lod{lod}.glb")
