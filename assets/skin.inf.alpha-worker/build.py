"""Fitted landmarks for alpha-worker."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=1.98,
    triangles=6000,
    spine=-0.033,
    neck=0.66,
    sleeve=[(0.4, 0.26), (0.5, 0.244), (0.61, 0.204), (0.69, 0.192), (0.74, 0.26)],
    arm=[(0.67, 0.164), (0.55, 0.305), (0.435, 0.387)],
    leg=[(0.39, 0.093), (0.233, 0.158), (0.09, 0.218)],
    tilt=0.34,
    eyes=[(0.5591, 2.0402, 0.0792, 0.0416)],
)
