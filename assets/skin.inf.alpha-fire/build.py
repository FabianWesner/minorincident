"""Fitted landmarks for alpha-fire."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=2.08,
    triangles=6000,
    spine=-0.04,
    neck=0.717,
    arm=[(0.67, 0.132), (0.556, 0.223), (0.427, 0.309)],
    leg=[(0.4, 0.085), (0.244, 0.139), (0.081, 0.195)],
    tilt=0.34,
    eyes=[(0.5226, 2.0052, 0.0666, 0.0395)],
    sleeve=[(0.33, 0.24), (0.48, 0.2), (0.63, 0.159), (0.71, 0.2)],
)
