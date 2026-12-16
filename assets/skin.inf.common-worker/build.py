"""Fitted landmarks for common-worker."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=1.786,
    triangles=5120,
    spine=0.06,
    profile_scale=0.90,
    eye_center=-0.02,
    neck=0.677,
    arm=[[0.63, 0.16], [0.42, 0.319], [0.33, 0.354]],
    leg=[[0.389, 0.12], [0.23, 0.156], [0.076, 0.166]],
    tilt=0.39,
    eyes=[[-0.009, 1.457, 0.069, 0.029]],
    sleeve=[[0.33, 0.217], [0.42, 0.222], [0.52, 0.15], [0.677, 0.236]],
)
