"""Bloated infected. sculpt.py authors the body on the rig's rest joints, paint.py its atlas from the target picture."""

import json
from pathlib import Path
import sys

import numpy as np

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed


def finish(f, lod):
    """Glowing eyes keep their role, and hair lights like the head it lies on."""
    extra = json.loads((Path(__file__).resolve().parents[2] / f".cache/assets/figures/inf.bloated.finish.lod{lod}.json").read_text())
    f.roles = extra["roles"]
    f.normals = extra["normals"]
    f.stumps = stumps(lod, extra.get("ends", {}))


CODES = ["head", "armL", "armR", "foreArmL", "foreArmR", "legL", "legR", "shinL", "shinR", "handL", "handR"]


def raw(part, joint, middle, axis, radius, lod, rim=None):
    """Raw end of a cut limb, hidden until then: torn rim, red flesh and a pale bone; far off a plain dark red end."""
    middle, axis = np.array(middle, float), np.array(axis, float)
    axis /= np.linalg.norm(axis)
    u = np.cross(axis, [0, 0, 1] if abs(axis[2]) < 0.9 else [1, 0, 0])
    u /= np.linalg.norm(u)
    v = np.cross(axis, u)
    torn = lambda i, r: r * (1 + 0.09 * np.sin(i * 2.4 + 9 * middle[1]))
    ring = lambda r, h, n: [tuple(middle + axis * h + (u * np.cos(a) + v * np.sin(a)) * torn(i, r)) for i, a in enumerate(np.arange(n) * 2 * np.pi / n)]
    if rim:
        # The body names the edge of its cut: the raw end fills exactly that.
        rim = np.array(rim, float)
        middle = (rim.min(0) + rim.max(0)) / 2
        way = [u * np.cos(a) + v * np.sin(a) for a in np.arange(5 if lod else 7) * 2 * np.pi / (5 if lod else 7)]
        reach = [max(0.6 * radius, max((p - middle) @ w for p in rim)) for w in way]
        ring = lambda r, h, n: [tuple(middle + axis * h + w * far * r / radius * (0.99 if r == radius else 1)) for w, far in zip(way, reach)] if n > 1 else [tuple(middle + axis * h)]
    code = dict(code=CODES.index(part), joints={joint: 1.0})
    dark, wet, meat, bone = (0.050, 0.004, 0.006), (0.150, 0.008, 0.010), (0.240, 0.022, 0.020), (0.430, 0.250, 0.130)
    if lod:
        return dict(code, rings=[ring(radius, 0, 5), ring(0, 0.02, 1)], colors=[[dark, wet], [meat]])
    return dict(code, rings=[ring(radius, 0, 7), ring(radius * 0.80, 0.016, 7), ring(radius * 0.30, 0.006, 7), ring(0, 0.030, 1)], colors=[[dark], [meat, wet], [dark, wet], [bone]])


def stumps(lod, ends):
    cut = {"head": [raw("head", "torso", (0.005, 1.262, 0), (0.30, 1, 0), 0.145, lod)]}
    for s, k in (("L", -1), ("R", 1)):
        cut["arm" + s] = [raw("arm" + s, "torso", (0.0, 1.042, k * 0.465), (0, 0.10, k), 0.140, lod)]
        cut["foreArm" + s] = [
            raw("foreArm" + s, "arm" + s, (0.035, 0.822, k * 0.425), (0.10, -1, 0), 0.150, lod, ends.get("foreArm" + s)),
            raw("hand" + s, "foreArm" + s, (0.092, 0.634, k * 0.420), (0.15, -1, 0), 0.090, lod, ends.get("hand" + s)),
        ]
        cut["leg" + s] = [
            raw("leg" + s, "hip", (-0.025, 0.345, k * 0.205), (0, -0.80, k * 0.6), 0.140, lod),
            raw("shin" + s, "leg" + s, (-0.022, 0.362, k * 0.215), (0, -1, 0), 0.180, lod, ends.get("shin" + s)),
        ]
    return cut


reconstructed(
    __file__,
    detail=finish,
    height=1.568,
    triangles=6000,
    spine=-0.001,
    neck=0.697,
    arm=[[0.65, 0.104], [0.47, 0.386], [0.41, 0.429]],
    leg=[[0.4, 0.152], [0.23, 0.197], [0.076, 0.209]],
    tilt=0.39,
    eyes=[],
    sleeve=[[0.41, 0.328], [0.47, 0.297], [0.54, 0.094], [0.697, 0.18]],
    atlas_size=2048,
    atlas_quality=86,
    paint=str(Path(__file__).with_name("paint.py")),
)
