"""Infected screamer. sculpt.py authors the body on the rig's rest joints, paint.py its atlas from the target picture."""

import importlib.util
import json
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "tools" / "blender" / "figures"))
from reconstruction import reconstructed

_spec = importlib.util.spec_from_file_location("screamer_sculpt", HERE / "sculpt.py")
_body = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_body)


def finish(f, lod):
    """Tubes light smoothly over their closing seam."""
    f.normals = json.loads((HERE.parents[1] / f".cache/assets/figures/inf.screamer.finish.lod{lod}.json").read_text())["normals"]


reconstructed(
    __file__,
    detail=finish,
    # Raw ends of what is cut: middle, direction and radius. Hidden until then.
    stumps={name: (tuple(map(float, at)), tuple(map(float, way)), r) for name, (at, way, r) in _body.cuts().items() if not name.startswith("shin")},
    height=1.538,
    triangles=6000,
    atlas_size=2048,
    atlas_quality=86,
    paint=str(HERE / "paint.py"),
    spine=-0.005,
    neck=0.727,
    arm=[[0.68, 0.117], [0.48, 0.243], [0.4, 0.281]],
    leg=[[0.417, 0.092], [0.23, 0.119], [0.076, 0.14]],
    tilt=0.39,
    eyes=[],
    sleeve=[[0.4, 0.173], [0.48, 0.169], [0.57, 0.107], [0.727, 0.193]],
)
