"""Infected elephant: the left-profile scan on the rig, repainted from its target picture by paint.py.

Rebuild: soles.py, tools/assets/build.ts skin.inf.elephant, tiers.py and tools/assets/bake-figure.ts inf.elephant.
"""

from pathlib import Path
import json
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from atelier import CACHE, linear
from reconstruction import reconstructed

sys.path.insert(0, str(Path(__file__).resolve().parent))
from shape import BALL, EYE, ball


def eyes(f, lod):
    """One red ball in each socket; the distant tiers carry an eight-sided bead."""
    color = linear("ff2417")
    if not lod:
        f.normals = json.loads((CACHE / "inf.elephant.normals.json").read_text())
    for side in (-1, 1):
        if lod:
            # The last tier's flattened socket would swallow the bead: stand it further out.
            out, size = (0.47, 1.35) if lod == 2 else (0.43, 1.1)
            rows = [(-0.07 * size, 0, 0), (0, 0.055 * size, 0.07 * size), (0.07 * size, 0, 0)]
            f.loft("head", "ff2417", (1.748, 2.34, side * out), rows, role=2, sides=4)
            continue
        points, faces = ball(side)
        start = len(f.verts)
        f.verts.extend(points.tolist())
        f.faces.extend((faces + start).tolist())
        f.normals.extend(((points - EYE * [1, 1, side]) / BALL).tolist())
        for _ in points:
            f.colors.extend(color)
            f.roles.append(2)
            f.owner.append(f.names.index("head"))


reconstructed(
    __file__,
    triangles=6000,
    input_folder="from-left",
    height=3.21,
    spine=0,
    profile_axis=True,
    stance=(-0.403, 0.153),
    skull=(0.283, 0.658),
    mane=0.181,
    tail_root=-0.635,
    atlas_size=2048,
    paint=str(Path(__file__).resolve().parent / "paint.py"),
    detail=eyes,
    eyes=[],
)
