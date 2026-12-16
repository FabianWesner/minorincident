"""Infected dog fitted to the existing skeleton."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed

reconstructed(
    __file__,
    source="dog",
    coat=(0.49, 0.46, 0.51),
    triangles=5402,
    input_folder="from-left",
    height=0.996,
    spine=0,
    profile_axis=False,
    stance=(-0.322, 0.4),
    skull=(0.576, 0.758),
    mane=0.16,
    tail_root=-0.452,
    eyes=[(0.64, 0.842, 0.078, 0.024)],
)
