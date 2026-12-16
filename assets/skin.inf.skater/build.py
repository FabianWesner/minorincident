"""Fitted landmarks for skater."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=1.269,
    triangles=5158,
    spine=-0.062,
    neck=0.677,
    arm=[[0.63, 0.191], [0.44, 0.318], [0.38, 0.344]],
    leg=[[0.389, 0.086], [0.23, 0.111], [0.076, 0.148]],
    tilt=0.39,
    jaw_height=0.734,
    eyes=[[0.153, 1.136, 0.066, 0.021]],
    sleeve=[[0.38, 0.215], [0.44, 0.21], [0.52, 0.181], [0.677, 0.267]],
    eye_center=-0.005,
)
