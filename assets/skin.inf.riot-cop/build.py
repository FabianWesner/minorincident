"""Fitted landmarks for riot-cop."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=1.695,
    triangles=6000,
    spine=0.041,
    neck=0.697,
    arm=[[0.65, 0.189], [0.46, 0.309], [0.39, 0.378]],
    leg=[[0.4, 0.101], [0.23, 0.131], [0.076, 0.134]],
    tilt=0.39,
    eyes=[[0.183, 1.478, 0.067, 0.023]],
    sleeve=[[0.39, 0.244], [0.46, 0.209], [0.54, 0.179], [0.697, 0.265]],
    navy=True,
)
