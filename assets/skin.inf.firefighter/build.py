"""Infected firefighter. sculpt.py authors the body on the rig's rest joints, paint.py its atlas from the target picture."""

import json
from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed


def finish(f, lod):
    """Tubes light smoothly over their closing seam."""
    f.normals = json.loads((Path(__file__).resolve().parents[2] / f".cache/assets/figures/inf.firefighter.finish.lod{lod}.json").read_text())["normals"]


# Raw ends of what is cut: middle, direction and radius. Hidden until then.
STUMPS = {
    "head": ((-0.090, 1.156, 0), (0.1, 1, 0), 0.066),
    "armL": ((0.042, 0.936, -0.326), (0.05, -0.45, -1), 0.088),
    "armR": ((0.016, 0.951, 0.319), (0.05, -0.45, 1), 0.088),
    **{"foreArm" + s: ((-0.012, 0.712, k * 0.483), (0, -0.82, k * 0.57), 0.082) for s, k in (("L", -1), ("R", 1))},
    "legL": ((0.040, 0.500, -0.165), (0, -0.92, -0.38), 0.120),
    "legR": ((0.030, 0.500, 0.165), (0, -0.92, 0.38), 0.120),
}

reconstructed(
    __file__,
    detail=finish,
    stumps=STUMPS,
    height=1.655,
    triangles=6000,
    atlas_size=2048,
    atlas_quality=86,
    paint=str(Path(__file__).with_name("paint.py")),
    spine=0.054,
    neck=0.687,
    arm=[[0.64, 0.163], [0.43, 0.277], [0.36, 0.322]],
    leg=[[0.394, 0.084], [0.23, 0.109], [0.076, 0.152]],
    tilt=0.39,
    eyes=[],
    sleeve=[[0.36, 0.215], [0.43, 0.205], [0.53, 0.153], [0.687, 0.239]],
)
