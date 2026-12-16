"""Infected zebra fitted from the left profile."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed

reconstructed(
    __file__,
    input_folder="from-left",
    profile_axis=False,
    height=2.43,
    triangles=6000,
    spine=0,
    stance=(-0.43, 0.235),
    skull=(0.459, 0.81),
    mane=0.127,
    tail_root=-0.556,
    eyes=[(1.57, 2.025, 0.163, 0.044)],
)
