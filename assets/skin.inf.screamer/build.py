"""Fitted landmarks for screamer."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=1.538,
    triangles=5914,
    spine=-0.005,
    neck=0.727,
    arm=[[0.68, 0.117], [0.48, 0.243], [0.4, 0.281]],
    leg=[[0.417, 0.092], [0.23, 0.119], [0.076, 0.14]],
    tilt=0.39,
    eyes=[[-0.053, 1.354, 0.058, 0.022]],
    sleeve=[[0.4, 0.173], [0.48, 0.169], [0.57, 0.107], [0.727, 0.193]],
    eye_center=0.0192,
)
