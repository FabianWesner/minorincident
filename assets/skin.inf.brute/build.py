"""Fitted landmarks for brute."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=2.12,
    triangles=6000,
    spine=-0.015,
    neck=0.73,
    arm=[[0.683, 0.209], [0.51, 0.331], [0.39, 0.376]],
    leg=[[0.419, 0.147], [0.23, 0.191], [0.076, 0.205]],
    tilt=0.39,
    eyes=[[0.135, 2.102, 0.058, 0.027]],
    sleeve=[[0.39, 0.285], [0.51, 0.237], [0.64, 0.203], [0.73, 0.285]],
    eye_center=-0.0256,
)
