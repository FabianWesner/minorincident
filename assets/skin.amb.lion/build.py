"""Healthy lion fitted from the left profile."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed

reconstructed(
    __file__,
    source="live-lion",
    input_folder="from-left",
    profile_axis=False,
    height=1.28,
    triangles=6000,
    spine=0,
    stance=(-0.35, 0.39),
    skull=(0.53, 0.71),
    mane=0.229,
    tail_root=-0.448,
    eyes=[],
)
