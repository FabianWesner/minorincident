"""Fitted landmarks for bbq-dad."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=1.719,
    triangles=5394,
    spine=0.003,
    neck=0.687,
    arm=[[0.64, 0.256], [0.45, 0.405], [0.39, 0.449]],
    leg=[[0.394, 0.094], [0.23, 0.122], [0.076, 0.212]],
    tilt=0.39,
    insignia=[dict(word="GRILL", center=0.578, width=0.246, height=0.06)],
    eyes=[[0.222, 1.531, 0.055, 0.028]],
    sleeve=[[0.39, 0.3], [0.45, 0.292], [0.53, 0.264], [0.687, 0.332]],
)
