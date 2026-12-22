"""Bloated infected. sculpt.py authors the body on the rig's rest joints, paint.py its atlas from the target picture."""

import json
from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed


def finish(f, lod):
    """Glowing eyes keep their role, and hair lights like the head it lies on."""
    extra = json.loads((Path(__file__).resolve().parents[2] / f".cache/assets/figures/inf.bloated.finish.lod{lod}.json").read_text())
    f.roles = extra["roles"]
    f.normals = extra["normals"]


reconstructed(
    __file__,
    detail=finish,
    height=1.568,
    triangles=6000,
    spine=-0.001,
    neck=0.697,
    arm=[[0.65, 0.104], [0.47, 0.386], [0.41, 0.429]],
    leg=[[0.4, 0.152], [0.23, 0.197], [0.076, 0.209]],
    tilt=0.39,
    eyes=[],
    sleeve=[[0.41, 0.328], [0.47, 0.297], [0.54, 0.094], [0.697, 0.18]],
    atlas_size=2048,
    atlas_quality=86,
    paint=str(Path(__file__).with_name("paint.py")),
)
