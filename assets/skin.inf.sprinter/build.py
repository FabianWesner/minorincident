"""Fitted landmarks for sprinter."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=1.177,
    triangles=5036,
    spine=-0.05,
    neck=0.73,
    arm=[[0.683, 0.128], [0.51, 0.298], [0.4, 0.324]],
    leg=[[0.419, 0.086], [0.23, 0.112], [0.076, 0.158]],
    tilt=0.39,
    jaw_height=0.78,
    eyes=[[-0.004, 1.046, 0.051, 0.018]],
    sleeve=[[0.4, 0.194], [0.51, 0.168], [0.62, 0.118], [0.73, 0.204]],
    eye_center=-0.005,
    profile_axis=True,
)
