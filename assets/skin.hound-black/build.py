"""Healthy hound fitted to the existing skeleton."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed

reconstructed(
    __file__,
    golden_base=True,
    coat=(0.49, 0.46, 0.51),
    triangles=3820,
    clean_tail=-0.48,
    source="live-hound",
    input_folder="from-left",
    height=0.93,
    spine=0,
    profile_axis=False,
    stance=(-0.33, 0.36),
    skull=(0.48, 0.768),
    mane=0.16,
    tail_root=-0.452,
    eyes=[],
    settle=True,
    tuck=(-0.25, -0.1, 0.325, 0.1),
)
