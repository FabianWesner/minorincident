"""Fitted landmarks for nurse."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=1.344,
    triangles=5922,
    spine=0.01,
    neck=0.717,
    arm=[[0.67, 0.121], [0.48, 0.238], [0.41, 0.269]],
    leg=[[0.412, 0.079], [0.23, 0.103], [0.076, 0.142]],
    tilt=0.39,
    eye_center=0.02,
    arm_inset=0.036,
    eyes=[[-0.053, 1.138, 0.061, 0.020]],
    sleeve=[[0.41, 0.169], [0.48, 0.161], [0.56, 0.097], [0.67, 0.092], [0.717, 0.16]],
)
