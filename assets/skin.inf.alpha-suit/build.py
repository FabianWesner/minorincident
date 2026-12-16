"""Fitted landmarks for alpha-suit."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=1.99,
    triangles=6000,
    depth=(1, 1.1),
    spine=-0.036,
    neck=0.65,
    arm=[(0.615, 0.128), (0.509, 0.25), (0.389, 0.326)],
    leg=[(0.36, 0.09), (0.211, 0.144), (0.075, 0.2)],
    tilt=0.46,
    eyes=[(0.4911, 2.0508, 0.0935, 0.0418)],
    sleeve=[(0.33, 0.25), (0.48, 0.188), (0.59, 0.143), (0.68, 0.24)],
)
