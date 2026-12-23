"""Infected teen skater. sculpt.py authors the body on the rig's rest joints, paint.py its atlas from the target picture."""

import json
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "tools" / "blender" / "figures"))
from reconstruction import reconstructed


def finish(f, lod):
    """Tubes light smoothly over their closing seam. The raw ends of what is cut stay hidden until then."""
    done = json.loads((HERE.parents[1] / f".cache/assets/figures/inf.teen-skater.finish.lod{lod}.json").read_text())
    f.normals, f.stumps = done["normals"], done["stumps"]


reconstructed(
    __file__,
    detail=finish,
    height=1.269,
    triangles=6000,
    atlas_size=2048,
    atlas_quality=86,
    paint=str(HERE / "paint.py"),
    spine=-0.031,
    neck=0.677,
    arm=[[0.63, 0.183], [0.42, 0.303], [0.36, 0.32]],
    leg=[[0.389, 0.089], [0.23, 0.116], [0.076, 0.167]],
    tilt=0.0,
    eyes=[],
    sleeve=[[0.36, 0.201], [0.42, 0.195], [0.48, 0.173], [0.677, 0.259]],
)
