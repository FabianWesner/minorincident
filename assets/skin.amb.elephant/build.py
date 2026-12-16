"""Healthy elephant fitted to the existing skeleton."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed

reconstructed(
    __file__,
    triangles=6000,
    source="live-elephant",
    input_folder="from-left",
    height=3.21,
    spine=0,
    profile_axis=False,
    stance=(-0.42, 0.18),
    skull=(0.283, 0.658),
    mane=0.181,
    tail_root=-0.635,
    eyes=[],
)
