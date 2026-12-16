"""Fitted landmarks for armored-football."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=1.855,
    triangles=6000,
    spine=0.038,
    neck=0.717,
    arm=[[0.67, 0.223], [0.47, 0.352], [0.4, 0.391]],
    leg=[[0.412, 0.136], [0.23, 0.177], [0.076, 0.179]],
    tilt=0.39,
    eyes=[[0.087, 1.605, 0.079, 0.025]],
    sleeve=[[0.4, 0.254], [0.47, 0.241], [0.56, 0.215], [0.717, 0.299]],
    eye_center=-0.022,
    insignia=[
        {"word": "", "center": 0.729, "width": 0.17, "height": 0.16, "back": True},
        {"word": "86", "center": 0.588, "width": 0.177, "height": 0.108, "back": True},
        {"word": "86", "center": 0.582, "width": 0.17, "height": 0.108},
    ],
)
