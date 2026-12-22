"""Fitted landmarks for common-worker. The scan is snapped, reduced and repainted from the target picture."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    input_folder="refined",
    atlas_size=2048,
    height=1.8146,
    triangles=5780,
    spine=0.059,
    profile_scale=0.90,
    neck=0.6663,
    arm=[[0.62, 0.1575], [0.4134, 0.314], [0.3248, 0.3484]],
    leg=[[0.3829, 0.1181], [0.2264, 0.1535], [0.0748, 0.1634]],
    tilt=0.39,
    head_scale=1.04,
    bulk={"hand": 1.16, "leg": 1.14, "shin": 1.17},
    refine=str(Path(__file__).with_name("sculpt.py")),
    eyes=[[-0.054, 1.482, 0.0787, 0.033]],
    eye_center=-0.031,
    eye_turn=(0.013, 0.005),
    distant_eye_sides=3,
    sleeve=[[0.3248, 0.2136], [0.4134, 0.2185], [0.5118, 0.1476], [0.6663, 0.2323]],
)
