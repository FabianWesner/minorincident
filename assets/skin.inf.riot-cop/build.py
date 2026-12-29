"""Infected riot cop. sculpt.py authors the body on the rig's rest joints, paint.py its atlas from the target picture."""

import json
from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed


def finish(f, lod):
    """Tubes light smoothly over their closing seam."""
    f.normals = json.loads((Path(__file__).resolve().parents[2] / f".cache/assets/figures/inf.riot-cop.finish.lod{lod}.json").read_text())["normals"]


# Raw ends of what is cut: middle, direction and radius. Hidden until then.
STUMPS = {
    "head": ((0.045, 1.300, 0), (0.1, 1, 0), 0.090),
    **{"arm" + s: ((0.020, 1.130, k * 0.318), (0.30, -0.55, k), 0.106) for s, k in (("L", -1), ("R", 1))},
    "foreArmL": ((0.069, 0.956, -0.403), (0.60, -0.55, -0.20), 0.092),
    "foreArmR": ((0.081, 0.998, 0.403), (0.66, -0.35, 0.45), 0.092),
    **{"leg" + s: ((-0.118, 0.690, k * 0.142), (0.12, -1.0, k * 0.2), 0.118) for s, k in (("L", -1), ("R", 1))},
}

reconstructed(
    __file__,
    detail=finish,
    stumps=STUMPS,
    height=1.695,
    triangles=6000,
    atlas_size=2048,
    atlas_quality=86,
    paint=str(Path(__file__).with_name("paint.py")),
    spine=0.041,
    neck=0.697,
    arm=[[0.65, 0.189], [0.46, 0.309], [0.39, 0.378]],
    leg=[[0.4, 0.101], [0.23, 0.131], [0.076, 0.134]],
    tilt=0.47,
    eyes=[],
    sleeve=[[0.39, 0.244], [0.46, 0.209], [0.54, 0.179], [0.697, 0.265]],
)
