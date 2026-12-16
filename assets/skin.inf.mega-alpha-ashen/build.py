"""Fitted landmarks for mega-alpha-ashen."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    source="mega-alpha",
    treatment="ashen",
    height=2.1983,
    triangles=6000,
    spine=-0.035,
    neck=0.681,
    arm=[(0.69, 0.195), (0.552, 0.349), (0.425, 0.394)],
    leg=[(0.397, 0.127), (0.234, 0.205), (0.087, 0.304)],
    tilt=0.49,
    eyes=[(0.8871, 2.5054, 0.0791, 0.0343)],
    sleeve=[(0.26, 0.41), (0.33, 0.339), (0.48, 0.291), (0.62, 0.25), (0.73, 0.257), (0.8, 0.33)],
)
