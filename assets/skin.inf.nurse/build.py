"""Infected nurse. sculpt.py authors the body on the rig's rest joints, paint.py its atlas from the target picture."""

import json
from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed


def finish(f, lod):
    """Glowing eyes keep their role, and tubes light smoothly over their closing seam."""
    extra = json.loads((Path(__file__).resolve().parents[2] / f".cache/assets/figures/inf.nurse.finish.lod{lod}.json").read_text())
    f.roles = extra["roles"]
    f.normals = extra["normals"]


# Raw ends of what is cut: middle, direction and radius. Hidden until then.
STUMPS = {
    "head": ((-0.096, 0.968, 0), (0, 1, 0), 0.047),
    **{"arm" + s: ((-0.035, 0.905, k * 0.165), (0.1, -0.3, k), 0.06) for s, k in (("L", -1), ("R", 1))},
    **{"foreArm" + s: ((0.017, 0.705, k * 0.43), (0.19, -0.62, k * 0.76), 0.038) for s, k in (("L", -1), ("R", 1))},
    **{"leg" + s: ((-0.018, 0.50, k * 0.108), (0, -0.9, k * 0.4), 0.072) for s, k in (("L", -1), ("R", 1))},
}

reconstructed(
    __file__,
    detail=finish,
    stumps=STUMPS,
    height=1.344,
    triangles=5922,
    atlas_size=2048,
    atlas_quality=86,
    paint=str(Path(__file__).with_name("paint.py")),
    spine=0.01,
    neck=0.717,
    arm=[[0.67, 0.121], [0.48, 0.238], [0.41, 0.269]],
    leg=[[0.412, 0.079], [0.23, 0.103], [0.076, 0.142]],
    tilt=0.39,
    arm_inset=0.036,
    eyes=[],
    sleeve=[[0.41, 0.169], [0.48, 0.161], [0.56, 0.097], [0.67, 0.092], [0.717, 0.16]],
)
