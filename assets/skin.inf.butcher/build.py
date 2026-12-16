"""Fitted landmarks for butcher."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    height=2.302,
    triangles=6000,
    spine=0.097,
    neck=0.677,
    arm=[[0.63, 0.213], [0.41, 0.354], [0.33, 0.392]],
    leg=[[0.389, 0.143], [0.23, 0.186], [0.076, 0.196]],
    tilt=0.39,
    eyes=[[0.063, 1.878, 0.095, 0.033]],
    sleeve=[[0.33, 0.27], [0.41, 0.263], [0.51, 0.203], [0.677, 0.289]],
    insignia=[
        {
            "word": "MEAT",
            "min_depth": -0.035,
            "center": 0.935,
            "width": 0.146,
            "height": 0.047,
        }
    ],
)
