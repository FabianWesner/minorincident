"""Fitted landmarks for construction-worker."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=1.679,
    triangles=5348,
    spine=0.079,
    neck=0.677,
    arm=[[0.63, 0.208], [0.38, 0.329], [0.31, 0.371]],
    leg=[[0.389, 0.098], [0.23, 0.127], [0.076, 0.176]],
    tilt=0.39,
    jaw_height=0.748,
    eyes=[[-0.033, 1.374, 0.102, 0.028]],
    sleeve=[[0.31, 0.24], [0.38, 0.24], [0.45, 0.213], [0.677, 0.284]],
)
