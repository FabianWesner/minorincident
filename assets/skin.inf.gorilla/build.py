"""Infected gorilla fitted to the existing skeleton."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed

reconstructed(
    __file__,
    triangles=6000,
    input_folder="from-left",
    height=1.81,
    spine=0,
    profile_axis=True,
    stance=(-0.345, 0.305),
    skull=(0.326, 0.755),
    mane=0.185,
    tail_root=-0.55,
    eyes=[(0.944, 1.299, 0.145, 0.041)],
)
