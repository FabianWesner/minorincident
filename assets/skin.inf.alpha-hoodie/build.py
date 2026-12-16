"""Screamer in a torn pink hoodie."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=2.42,
    triangles=5980,
    spine=0.037,
    neck=0.76,
    arm=[(0.71, 0.095), (0.605, 0.18), (0.51, 0.255)],
    leg=[(0.448, 0.062), (0.257, 0.099), (0.084, 0.133)],
    mouth=(0.039, 0.824, 0.019, 0.019),
    tilt=0.56,
    head_scale=1.19,
    eyes=[(0.281, 2.034, 0.067, 0.035)],
)
