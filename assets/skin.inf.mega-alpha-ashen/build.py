"""Fitted landmarks for mega-alpha-ashen."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    source="mega-alpha-refined",
    treatment="ashen",
    height=2.1983,
    triangles=6000,
    spine=-0.035,
    neck=0.7,
    skull=(0.19, 0.12),
    stoop=(0.17, 0.06),
    arm=[(0.7, 0.2), (0.585, 0.365), (0.495, 0.388)],
    leg=[(0.385, 0.127), (0.298, 0.21), (0.11, 0.247)],
    tilt=0.5,
    head_scale=1.14,
    bulk=dict(leg=1.12, shin=1.12, arm=1.18, foreArm=1.12, hand=1.3),
    atlas_size=2048,
    eyes=[(0.6505, 2.3221, 0.0923, 0.0373)],
    eye_center=-0.0118,
    sleeve=[(0.487, 0.27), (0.57, 0.245), (0.6, 0.23), (0.71, 0.2), (0.87, 0.2)],
    loose_fists=True,
    pliant=0.024,
    refine=str(Path(__file__).parents[1] / "skin.inf.mega-alpha" / "sculpt.py"),
)
