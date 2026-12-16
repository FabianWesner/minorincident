"""Fitted landmarks for crawler."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=1.61,
    triangles=4246,
    spine=0.005,
    neck=0.73,
    arm=[[0.683, 0.168], [0.5, 0.302], [0.42, 0.332]],
    leg=[[0.419, 0.088], [0.23, 0.114], [0.076, 0.186]],
    tilt=0.27,
    eyes=[[0.440, 0.784, 0.074, 0.027]],
    sleeve=[[0.42, 0.222], [0.5, 0.21], [0.59, 0.158], [0.73, 0.244]],
)
