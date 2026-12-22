"""The yellow-vest Alpha. dress.py joins the scan's face, fists and boots with the body from sculpt.py."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    source="alpha-refined",
    height=2.0315,
    triangles=6600,
    spine=-0.035,
    neck=0.7,
    skull=(0.15, 0.12),
    stoop=(0.17, 0.06),
    arm=[(0.7, 0.2), (0.585, 0.365), (0.495, 0.388)],
    leg=[(0.385, 0.127), (0.298, 0.21), (0.11, 0.247)],
    tilt=0.5,
    head_scale=1.14,
    bulk=dict(leg=1.12, shin=1.12, arm=1.18, foreArm=1.12, hand=1.3),
    atlas_size=2048,
    eyes=[(0.4637, 1.9263, 0.0759, 0.0307)],
    eye_center=-0.0097,
    sleeve=[(0.487, 0.27), (0.57, 0.245), (0.6, 0.23), (0.71, 0.2), (0.87, 0.2)],
    loose_fists=True,
    cloth_off_arms=True,
    distant_eye_sides=3,
    paint=str(Path(__file__).with_name("dress.py")),
)
