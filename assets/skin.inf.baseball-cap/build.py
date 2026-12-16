"""Fitted landmarks for baseball-cap."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=1.597,
    triangles=5068,
    spine=-0.003,
    neck=0.697,
    arm=[[0.65, 0.13], [0.46, 0.297], [0.39, 0.31]],
    leg=[[0.4, 0.084], [0.23, 0.109], [0.076, 0.148]],
    tilt=0.39,
    jaw_height=0.746,
    eyes=[[0.074, 1.346, 0.068, 0.024]],
    sleeve=[[0.39, 0.187], [0.46, 0.18], [0.54, 0.12], [0.697, 0.206]],
    eye_center=0.0354,
)
