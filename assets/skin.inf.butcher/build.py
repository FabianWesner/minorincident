"""Infected butcher. sculpt.py authors the body on the rig's rest joints, paint.py its atlas from the target picture."""

import json
from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed


def finish(f, lod):
    """Tubes light smoothly over their closing seam."""
    f.normals = json.loads((Path(__file__).resolve().parents[2] / f".cache/assets/figures/inf.butcher.finish.lod{lod}.json").read_text())["normals"]


# Raw ends of what is cut: middle, direction and radius. Hidden until then.
STUMPS = {
    "head": ((-0.020, 1.665, 0), (0.25, 1, 0), 0.185),
    **{"arm" + s: ((0.034, 1.476, k * 0.522), (0.30, -0.45, k), 0.215) for s, k in (("L", -1), ("R", 1))},
    **{"foreArm" + s: ((0.180, 1.257, k * 0.748), (0.36, -0.59, k * 0.73), 0.135) for s, k in (("L", -1), ("R", 1))},
    **{"leg" + s: ((-0.010, 0.635, k * 0.255), (0.05, -0.95, k * 0.10), 0.170) for s, k in (("L", -1), ("R", 1))},
}

reconstructed(
    __file__,
    detail=finish,
    stumps=STUMPS,
    height=2.302,
    triangles=6000,
    atlas_size=2048,
    atlas_quality=86,
    paint=str(Path(__file__).with_name("paint.py")),
    spine=0.097,
    neck=0.677,
    arm=[[0.63, 0.213], [0.41, 0.354], [0.33, 0.392]],
    leg=[[0.389, 0.143], [0.23, 0.186], [0.076, 0.196]],
    tilt=0.50,
    eyes=[],
    sleeve=[[0.36, 0.215], [0.43, 0.205], [0.53, 0.153], [0.687, 0.239]],
)
