"""Fitted landmarks for firefighter."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=1.655,
    triangles=6000,
    spine=0.054,
    neck=0.687,
    arm=[[0.64, 0.163], [0.43, 0.277], [0.36, 0.322]],
    leg=[[0.394, 0.084], [0.23, 0.109], [0.076, 0.152]],
    tilt=0.39,
    eyes=[[-0.093, 1.381, 0.068, 0.027]],
    sleeve=[[0.36, 0.215], [0.43, 0.205], [0.53, 0.153], [0.687, 0.239]],
    eye_center=-0.0243,
    insignia=[{"word": "23", "center": 0.934, "width": 0.065, "height": 0.043}],
)
