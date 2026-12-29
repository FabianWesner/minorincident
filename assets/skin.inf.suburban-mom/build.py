"""Infected suburban mother. sculpt.py authors the body on the rig's rest joints, paint.py its atlas from the target picture."""

import importlib.util
import json
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "tools" / "blender" / "figures"))
from reconstruction import reconstructed

_spec = importlib.util.spec_from_file_location("mom_sculpt", HERE / "sculpt.py")
_body = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_body)


def finish(f, lod):
    """Tubes light smoothly over their closing seam."""
    f.normals = json.loads((HERE.parents[1] / f".cache/assets/figures/inf.suburban-mom.finish.lod{lod}.json").read_text())["normals"]


reconstructed(
    __file__,
    detail=finish,
    # Raw ends of what is cut: middle, direction and radius. Hidden until then.
    stumps={name: (tuple(map(float, at)), tuple(map(float, way)), r) for name, (at, way, r) in _body.cuts().items() if not name.startswith("shin")},
    height=1.679,
    triangles=6000,
    atlas_size=2048,
    atlas_quality=86,
    paint=str(HERE / "paint.py"),
    spine=0.044,
    neck=0.677,
    arm=[[0.63, 0.202], [0.31, 0.32], [0.29, 0.325]],
    leg=[[0.389, 0.082], [0.23, 0.106], [0.076, 0.153]],
    tilt=0.10,
    eyes=[],
    sleeve=[[0.29, 0.23], [0.31, 0.249], [0.33, 0.245], [0.677, 0.278]],
)
