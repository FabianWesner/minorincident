"""Fitted landmarks for teen-skater."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=1.269,
    triangles=5662,
    spine=-0.031,
    neck=0.677,
    arm=[[0.63, 0.183], [0.42, 0.303], [0.36, 0.32]],
    leg=[[0.389, 0.089], [0.23, 0.116], [0.076, 0.167]],
    tilt=0.39,
    jaw_height=0.747,
    eyes=[[0.046, 1.063, 0.066, 0.021]],
    sleeve=[[0.36, 0.201], [0.42, 0.195], [0.48, 0.173], [0.677, 0.259]],
    eye_center=-0.005,
)
