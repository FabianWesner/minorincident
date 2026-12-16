"""Depot clerk in a crossover apron."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed

reconstructed(
    __file__,
    source="live-depot-clerk",
    triangles=6000,
    height=1.48,
    spine=-0.008,
    neck=0.701,
    arm_inset=0.083,
    face_band=(0.73, 0.88),
    arm=[(0.655, 0.085), (0.56, 0.142), (0.468, 0.206)],
    leg=[(0.405, 0.068), (0.260, 0.096), (0.082, 0.085)],
    tilt=0.5,
    eyes=[],
    sleeve=[(0.37, 0.166), (0.48, 0.144), (0.6, 0.097), (0.67, 0.085), (0.708, 0.219)],
)
