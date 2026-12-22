"""Infected lion: the left-profile scan on the rig, repainted from its target picture by paint.py.

Rebuild: tools/assets/build.ts skin.inf.lion, tiers.py and tools/assets/bake-figure.ts inf.lion.
"""

from pathlib import Path
import json
import sys

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from atelier import CACHE
from reconstruction import reconstructed


def eyes(f, lod):
    """Smooth coat normals near, and two round glowing eyes where the picture has them."""
    fit = json.loads((CACHE / "inf.lion.fit.json").read_text())
    if not lod:
        f.normals = fit["normals"]
    for (point, normal) in fit["eyes"]:
        point, normal = np.array(point), np.array(normal)
        before = len(f.verts)
        r = 0.031
        # The coarse far surfaces would swallow a sunk ball.
        centre = point + normal * r * (-0.25, 0.5, 0.9)[lod]
        f.oval("head", "ff2417", tuple(centre), (r * 0.8, r * 0.82, r), role=2, sides=10 if not lod else 6)
        if not lod:
            for vertex in f.verts[before:]:
                away = np.array(vertex) - centre
                f.normals.append((away / np.linalg.norm(away)).tolist())


reconstructed(
    __file__,
    input_folder="from-left",
    profile_axis=False,
    height=1.28,
    triangles=6000,
    spine=0,
    stance=(-0.34, 0.4),
    skull=(0.53, 0.71),
    mane=0.229,
    tail_root=-0.448,
    paint=str(Path(__file__).resolve().parent / "paint.py"),
    detail=eyes,
    eyes=[],
)
