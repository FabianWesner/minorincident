"""Fitted landmarks for jogger."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=1.269,
    triangles=5558,
    spine=0.025,
    neck=0.677,
    arm=[[0.63, 0.099], [0.43, 0.244], [0.35, 0.284]],
    leg=[[0.389, 0.079], [0.23, 0.103], [0.076, 0.164]],
    tilt=0.39,
    eyes=[[-0.013, 1.010, 0.056, 0.022]],
    sleeve=[[0.35, 0.176], [0.43, 0.154], [0.52, 0.089], [0.677, 0.175]],
)
