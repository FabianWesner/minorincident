"""Fitted landmarks for bathrobe-neighbor."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=1.439,
    triangles=5394,
    spine=-0.015,
    arm_inset=0.04,
    neck=0.677,
    arm=[[0.63, 0.196], [0.51, 0.323], [0.393, 0.406]],
    leg=[[0.389, 0.08], [0.23, 0.104], [0.076, 0.163]],
    tilt=0.39,
    eyes=[[0.177, 1.246, 0.085, 0.024]],
    sleeve=[[0.35, 0.27], [0.42, 0.229], [0.51, 0.219], [0.63, 0.142], [0.677, 0.22]],
    eye_center=0.0033,
)
