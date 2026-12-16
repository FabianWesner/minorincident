"""Fitted landmarks for college-student."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=1.368,
    triangles=5864,
    spine=-0.035,
    neck=0.677,
    arm=[[0.63, 0.168], [0.42, 0.265], [0.37, 0.274]],
    leg=[[0.389, 0.077], [0.23, 0.101], [0.076, 0.148]],
    tilt=0.39,
    jaw_height=0.712,
    eyes=[[0.249, 1.168, 0.057, 0.021]],
    sleeve=[[0.37, 0.193], [0.42, 0.174], [0.47, 0.185], [0.677, 0.244]],
    eye_center=0.0173,
)
