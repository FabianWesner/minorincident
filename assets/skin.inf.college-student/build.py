"""Infected college student. sculpt.py authors the body on the borrowed cashier rig, paint.py its atlas from the target picture."""

import json
from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed


def finish(f, lod):
    """Tubes light smoothly over their closing seam."""
    f.normals = json.loads((Path(__file__).resolve().parents[2] / f".cache/assets/figures/inf.college-student.finish.lod{lod}.json").read_text())["normals"]


# Raw ends of what is cut: middle, direction and radius. Hidden until then.
STUMPS = {
    "head": ((0.050, 1.004, 0), (0.1, 1, 0), 0.056),
    **{"arm" + s: ((0.047, 0.872, k * 0.150), (0, -0.45, k), 0.056, "raw") for s, k in (("L", -1), ("R", 1))},
    "foreArmL": ((0.072, 0.654, -0.308), (0.05, -0.75, -0.65), 0.042),
    "foreArmR": ((0.036, 0.665, 0.328), (0.05, -0.75, 0.65), 0.042),
    **{"leg" + s: ((0.010, 0.480, k * 0.122), (0, -1, k * 0.25), 0.070, "raw") for s, k in (("L", -1), ("R", 1))},
}

reconstructed(
    __file__,
    detail=finish,
    stumps=STUMPS,
    height=1.368,
    triangles=5955,
    atlas_size=2048,
    atlas_quality=86,
    paint=str(Path(__file__).with_name("paint.py")),
    spine=-0.035,
    neck=0.677,
    arm=[[0.63, 0.168], [0.42, 0.265], [0.37, 0.274]],
    leg=[[0.389, 0.077], [0.23, 0.101], [0.076, 0.148]],
    tilt=0.39,
    eyes=[],
    sleeve=[[0.37, 0.193], [0.42, 0.174], [0.47, 0.185], [0.677, 0.244]],
)
