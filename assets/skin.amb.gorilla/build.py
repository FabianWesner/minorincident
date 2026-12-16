"""Healthy gorilla fitted to the existing skeleton."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed

reconstructed(
    __file__,
    triangles=5300,
    source="live-gorilla",
    input_folder="from-left",
    height=1.81,
    spine=0,
    profile_axis=True,
    stance=(-0.365, 0.37),
    skull=(0.326, 0.755),
    mane=0.185,
    tail_root=-0.55,
    eyes=[],
)
