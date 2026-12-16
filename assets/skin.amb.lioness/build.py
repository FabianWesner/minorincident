"""Healthy lioness fitted from the left profile."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed

reconstructed(
    __file__,
    source="live-lioness",
    input_folder="from-left",
    profile_axis=False,
    height=1.13,
    triangles=5190,
    spine=0,
    stance=(-0.43, 0.414),
    skull=(0.712, 0.792),
    mane=0.162,
    tail_root=-0.57,
    eyes=[],
)
