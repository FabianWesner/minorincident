"""Infected lion fitted from the left profile."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed

reconstructed(
    __file__,
    input_folder="from-left",
    profile_axis=False,
    height=1.28,
    triangles=6000,
    spine=0,
    stance=(-0.34, 0.4),
    skull=(0.53, 0.71),
    mane=0.229,
    tail_root=-0.448,
    eyes=[(0.848, 0.856, 0.11, 0.031)],
)
