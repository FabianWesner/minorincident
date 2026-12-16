"""Fitted landmarks for delivery-driver."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=1.644,
    depth=(1.0, 1.18),
    triangles=5402,
    spine=0.017,
    neck=0.677,
    arm=[[0.63, 0.196], [0.43, 0.31], [0.38, 0.326]],
    leg=[[0.389, 0.07], [0.23, 0.091], [0.076, 0.168]],
    tilt=0.39,
    eye_center=0.0354,
    eyes=[[0.161, 1.413, 0.06, 0.024]],
    sleeve=[[0.38, 0.228], [0.43, 0.184], [0.48, 0.239], [0.677, 0.272]],
)
