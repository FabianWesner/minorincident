"""Healthy elephant: the infected elephant's body with a calm face, painted from its own target picture by healthy.py.

Rebuild: ../skin.inf.elephant/soles.py amb (its joints carry the shorter barrel), tools/assets/build.ts skin.amb.elephant, ../skin.inf.elephant/tiers.py amb
and tools/assets/bake-figure.ts amb.elephant.
"""

from pathlib import Path
import json
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "tools/blender/figures"))
from atelier import CACHE
from reconstruction import reconstructed

sys.path[:0] = [str(HERE), str(HERE.parent / "skin.inf.elephant")]
import gaze  # noqa: E402,F401  sizes the eyes
from shape import BALL, EYE, GAZE, ball


def eyes(f, lod):
    """One ball in each socket; the crowd shader paints the iris (role 2). The distant tiers carry a dark bead."""
    f.normals = json.loads((CACHE / f"amb.elephant.normals{lod or ''}.json").read_text())
    for side in (-1, 1):
        if lod:
            # A flat dark diamond along the gaze: its rim must not turn the white of the eye outwards.
            way, hang = GAZE * [1, 1, side], (0.12, 0.14)[lod - 1]
            along, start = (way[2], 0, -way[0]), len(f.verts)
            middle = EYE * [1, 1, side] + way * hang
            for a, b, c in ((0, 0, 0.016), (0.085, 0, 0), (0, 0.048, 0), (-0.085, 0, 0), (0, -0.042, 0)):
                f.normals.append(way.tolist())
                f.verts.append(tuple(middle[k] + along[k] * a + (0, b, 0)[k] + way[k] * c for k in range(3)))
                f.colors.extend((0.05, 0.02, 0.01))
                f.roles.append(2)
                f.owner.append(f.names.index("head"))
            for k in range(4):
                a, b = 1 + k, 1 + (k + 1) % 4
                f.faces.append((start, start + a, start + b))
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
