"""The suited Alpha. paint.py reduces and repaints his TRELLIS high and names its pieces."""

import json
from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from mathutils import Vector
from reconstruction import reconstructed



# Atlas pixels (left, top, side, atlas side) of the closed lids refine.py paints.
LID = (8, 1483, 64, 2048)


def almonds(f, lod):
    """Small glowing eyes sunk under the brow, the outer corners high. Once the glow is out, their paint is a closed lid."""
    if lod == 0:
        raw_ends(f)
    wide, tall = (0.050, 0.0255) if lod == 0 else (0.042, 0.026)
    for side in (-1, 1):
        y, z = 2.094, side * 0.117
        near = [v[0] for v in f.verts if abs(v[1] - y) < 0.03 and abs(v[2] - z) < 0.04 and v[0] > 0.35]
        x = sorted(near)[len(near) // 2] if near else 0.54
        first = len(f.faces)
        f.oval(
            "head",
            "ff2417",
            (x - 0.004, y, z),
            (0.016, tall, wide),
            rotation=(-side * 0.36, 0, 0),
            role=2,
            sides=3 if lod else 8,
        )
        # The ball lies in the face, which falls away to the sides.
        for i in {i for t in f.faces[first:] for i in t}:
            deep, up, across = f.verts[i]
            f.verts[i] = (deep + 0.004 - 0.62 * side * (across - z), up, across)
        if lod:
            # Far off, one dark spot of the socket will do.
            middle = lambda t: sum((sum(f.verts[i][k] for i in t) / 3 - at) ** 2 for k, at in enumerate((x, y, z)))
            socket = min(range(first), key=lambda t: middle(f.faces[t]))
            f.corner_uv.extend([f.corner_uv[3 * socket]] * (3 * (len(f.faces) - first)))
            continue
        left, top, size, atlas = LID
        for corner in (i for t in f.faces[first:] for i in t):
            _, up, across = f.verts[corner]
            u, v = 0.5 + 0.46 * side * (across - z) / wide, 0.5 - 0.46 * (up - y) / 0.031
            f.corner_uv.append(((left + size * min(1, max(0, u))) / atlas, 1 - (top + size * min(1, max(0, v))) / atlas))


# Cap codes that show only a lost limb's own raw end (src/render/assets/crowdParts.ts capNames).
OWN_ENDS = ["armL", "armR", "foreArmL", "foreArmR", "legL", "legR", "shinL", "shinR", "handL", "handR"]
# Linear colours of a raw end: dark rim, two of wet muscle, bone and marrow.
RIM, MUSCLE, FAT, BONE, MARROW = (0.10, 0.004, 0.006), (0.20, 0.006, 0.009), (0.36, 0.05, 0.035), (0.50, 0.33, 0.17), (0.11, 0.005, 0.005)


def raw_ends(f):
    """Takes the raw ends out of the body and hides them as caps, so no bent limb lets one poke through."""
    pieces = json.loads((Path(__file__).resolve().parents[2] / ".cache/assets/figures/inf.alpha-suit.raw.json").read_text())
    ends, gone = [], set()
    for name, (point, first, last) in pieces.items():
        gone.update(range(first, last))
        rows = [[Vector(f.verts[point + 7 * r + i]) for i in range(6)] for r in range(4)]
        back, rim, shoulder, top = rows
        tip = sum(top, Vector()) / 6
        way = (tip - sum(back, Vector()) / 6).normalized()
        if (rim[1] - rim[0]).cross(rim[2] - rim[1]).dot(way) < 0:
            back, rim, shoulder = back[::-1], rim[::-1], shoulder[::-1]
        # Bone and marrow lie a hair above the muscle.
        inner = lambda share, lift: [tuple(tip + (p - tip) * share + way * lift) for p in shoulder]
        plain = lambda ring: [tuple(p) for p in ring]
        shared = dict(code=11 + OWN_ENDS.index(name), joints={f.names[f.owner[point]]: 1})
        ends += [
            dict(shared, rings=[plain(back), plain(rim), inner(0.9, 0)], colors=[[RIM], [RIM, MUSCLE], [MUSCLE, FAT]]),
            dict(shared, rings=[inner(0.78, 0.004)], colors=[[BONE]]),
            dict(shared, rings=[inner(0.34, 0.007)], colors=[[MARROW]]),
        ]
    f.faces = [t for i, t in enumerate(f.faces) if i not in gone]
    f.corner_uv = [uv for i, uv in enumerate(f.corner_uv) if i // 3 not in gone]
    f.stumps = {**STUMPS, "armL": ends}


# The hidden cap of the neck lies under the raw end that refine.py models. It tells the game where the neck is cut.
STUMPS = {"head": ((0.322, 1.6, 0), (0.45, 0.9, 0), 0.03)}

reconstructed(
    __file__,
    stumps=STUMPS,
    source="alpha-suit",
    input_folder="refined",
    atlas_size=2048,
    height=1.99,
    triangles=8000,
    depth=(1, 1.1),
    spine=-0.036,
    neck=0.65,
    arm=[(0.615, 0.128), (0.509, 0.25), (0.389, 0.326)],
    leg=[(0.36, 0.09), (0.211, 0.144), (0.075, 0.2)],
    tilt=0.46,
    head_scale=1.2,
    bulk=dict(leg=1.14, shin=1.14, arm=1.12, foreArm=1.12, hand=1.2),
    garments={
        "head": ["head"],
        "neck": ["head", "torso"],
        "hand": ["hand"],
        "sleeve": ["torso", "arm", "foreArm"],
        "jacket": ["torso", "hip"],
        "shirt": ["torso", "hip"],
        "tie": ["torso", "hip"],
        "trousers": ["hip", "leg", "shin"],
        "shoe": ["foot"],
    },
    softness={"trousers": 0.022, "sleeve": 0.019, "jacket": 0.02},
    eyes=[],
    # The inner edge of each sleeve from cuff to armpit: the flank below stays off the arm bones.
    sleeve=[(0.33, 0.255), (0.42, 0.245), (0.48, 0.19), (0.54, 0.14), (0.6, 0.1), (0.66, 0.09)],
    detail=almonds,
    refine=str(Path(__file__).with_name("refine.py")),
    distant_eye_sides=3,
)
