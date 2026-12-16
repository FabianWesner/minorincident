"""Fitted landmarks for suburban-mom."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=1.679,
    triangles=5606,
    spine=0.044,
    neck=0.677,
    arm=[[0.63, 0.202], [0.31, 0.32], [0.29, 0.325]],
    leg=[[0.389, 0.082], [0.23, 0.106], [0.076, 0.153]],
    tilt=0.39,
    eyes=[[0.284, 1.421, 0.074, 0.028]],
    sleeve=[[0.29, 0.23], [0.31, 0.249], [0.33, 0.245], [0.677, 0.278]],
)
