"""Healthy hound fitted to the existing skeleton."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed

reconstructed(
    __file__,
    coat=(1.52, 1.36, 1.08),
    triangles=3820,
    clean_tail=-0.48,
    golden_base=True,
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
