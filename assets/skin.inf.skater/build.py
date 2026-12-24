"""Skater kid, authored from scratch: run paint.py first (it runs sculpt.py), then this in Blender.

The rig, joint caps and GLB export are the shared ones of tools/blender/figures/atelier.py.
"""

from pathlib import Path
import sys

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures"))
from atelier import CACHE, Figure, export

# Every wound of the near body is painted (sculpt.raw; the game hides it until the cut). Far bodies show these coloured
# ones; near ones keep a crumb deep inside. Middle, direction and radius.
STUMPS = {
    "head": ((-0.052, 0.929, 0), (0.1, 1, 0), 0.055),
    **{"arm" + s: ((-0.034, 0.824, k * 0.206), (0.30, -0.15, k), 0.060) for s, k in (("L", -1), ("R", 1))},
    **{"foreArm" + s: ((0.070, 0.728, k * 0.316), (0.55, -0.55, k * 0.62), 0.043) for s, k in (("L", -1), ("R", 1))},
    **{"leg" + s: ((x, 0.428, k * 0.082), (0, -0.8, k * 0.6), 0.060) for s, k, x in (("L", -1, -0.02), ("R", 1, 0.0))},
}


def plugs(lod):
    names, out = ["head", "armL", "armR", "foreArmL", "foreArmR", "legL", "legR"], {}
    for name, (at, way, radius) in STUMPS.items():
        way = np.array(way, float) / np.linalg.norm(way)
        limb = name[:3] in ("arm", "leg")
        if limb and lod == 0:
            at, radius = np.array(at) - way * 0.07, 0.012
        elif lod == 1 and name[:3] == "leg":
            # Clear of the seat, which is drawn with few corners there.
            at, radius = np.array(at) + way * 0.028, 0.068
        u = np.cross(way, [0.3, 0.2, 0.93])
        u /= np.linalg.norm(u)
        n = 4 if name[:3] == "arm" and lod == 1 else 3
        a = np.arange(n) * 2 * np.pi / n
        ring = np.array(at, float) + radius * 1.12 * (1 + 0.12 * np.sin(a * 2 + 1))[:, None] * (np.outer(np.cos(a), u) + np.outer(np.sin(a), np.cross(way, u)))
        parent = "hip" if name[:3] == "leg" else name.replace("foreArm", "arm") if name[:4] == "fore" else "torso"
        out[name] = [dict(code=names.index(name), rings=[ring.tolist()], colors=[[(0.30, 0.016, 0.016)]], joints={parent: 1})]
    return out


def leave_out(f, unseen):
    """Drops faces nobody sees and keeps the normals they gave their neighbours."""
    whole = bpy.data.meshes.new("whole")
    whole.from_pydata(f.verts, [], f.faces)
    f.normals = [tuple(n.vector) for n in whole.vertex_normals]
    unseen = set(unseen.tolist())
    f.corner_uv = [uv for i, uv in enumerate(f.corner_uv) if i // 3 not in unseen]
    f.faces = [t for i, t in enumerate(f.faces) if i not in unseen]


def load(f, lod):
    d = np.load(CACHE / f"skater.lod{lod}.npz")
    f.verts = [tuple(p) for p in d["v"].tolist()]
    f.faces = [tuple(t) for t in d["f"].tolist()]
    f.corner_uv = d["uv"].tolist()
    if len(d["unseen"]):
        leave_out(f, d["unseen"])
    f.colors = [1.0] * (3 * len(f.verts))
    f.roles = d["role"].tolist()
    f.stumps = plugs(lod)
    f.influences = lambda: ((int(i), int(j), float(w)) for i, j, w in d["w"])


export(__file__, lambda f: load(f, 0))
for lod in (1, 2):
    body = Figure(CACHE / "inf.skater.lod0.json")
    load(body, lod)
    body.export(Path(__file__).parent / f"model.lod{lod}.glb")
