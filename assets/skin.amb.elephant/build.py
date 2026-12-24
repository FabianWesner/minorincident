"""Healthy elephant: the infected elephant's body with a calm face, painted from its own target picture by healthy.py.

Rebuild: ../skin.inf.elephant/soles.py amb, tools/assets/build.ts skin.amb.elephant, ../skin.inf.elephant/tiers.py amb
and tools/assets/bake-figure.ts amb.elephant.
"""

from pathlib import Path
import json
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "tools/blender/figures"))
from atelier import CACHE
from reconstruction import reconstructed

sys.path.insert(0, str(HERE.parent / "skin.inf.elephant"))
from shape import BALL, EYE, ball


def eyes(f, lod):
    """One ball in each socket; the crowd shader paints the iris (role 2). The distant tiers carry a dark bead."""
    if not lod:
        f.normals = json.loads((CACHE / "amb.elephant.normals.json").read_text())
    for side in (-1, 1):
        if lod:
            out, size = (0.45, 0.85) if lod == 2 else (0.42, 0.72)
            rows = [(-0.07 * size, 0, 0), (0, 0.055 * size, 0.07 * size), (0.07 * size, 0, 0)]
            f.loft("head", "2a1408", (1.748, 2.34, side * out), rows, role=2, sides=4)
            continue
        points, faces = ball(side)
        start = len(f.verts)
        f.verts.extend(points.tolist())
        f.faces.extend((faces + start).tolist())
        f.normals.extend(((points - EYE * [1, 1, side]) / BALL).tolist())
        for _ in points:
            f.colors.extend((0.1, 0.04, 0.02))
            f.roles.append(2)
            f.owner.append(f.names.index("head"))


reconstructed(
    __file__,
    triangles=6000,
    source="elephant",
    input_folder="from-left",
    height=3.21,
    spine=0,
    profile_axis=True,
    stance=(-0.403, 0.153),
    skull=(0.283, 0.658),
    mane=0.181,
    tail_root=-0.635,
    atlas_size=2048,
    paint=str(HERE / "healthy.py"),
    detail=eyes,
    eyes=[],
)
