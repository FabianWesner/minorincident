"""Infected college student. sculpt.py authors the body on the borrowed cashier rig, paint.py its atlas from the target picture."""

import json
from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed


def finish(f, lod):
    """Tubes light smoothly over their closing seam. The raw ends of what is cut stay hidden until then."""
    done = json.loads((Path(__file__).resolve().parents[2] / f".cache/assets/figures/inf.college-student.finish.lod{lod}.json").read_text())
    f.normals, f.stumps, f.cut_owner = done["normals"], done["stumps"], done["cut_owner"]


reconstructed(
    __file__,
    detail=finish,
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
