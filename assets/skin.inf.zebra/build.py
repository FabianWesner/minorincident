"""Infected zebra: the left-profile scan on the rig, repainted from its target picture by paint.py."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed


def eyes(f, lod):
    """One wet red ball in each socket."""
    for k in (-1, 1):
        at = (1.54, 1.922, k * 0.131) if lod == 0 else (1.558, 1.924, k * (0.156, 0.17)[lod - 1])
        f.oval("head", "d91406", at, (0.062, 0.062, 0.062) if lod == 0 else (0.03, 0.042, 0.056), 2, (14, 6, 4)[lod], (0, -k * 1.1, 0.12))


reconstructed(
    __file__,
    detail=eyes,
    input_folder="from-left",
    profile_axis=False,
    height=2.43,
    triangles=6000,
    atlas_size=2048,
    spine=0,
    stance=(-0.43, 0.235),
    skull=(0.459, 0.81),
    mane=0.127,
    tail_root=-0.556,
    paint=str(Path(__file__).resolve().parent / "paint.py"),
    eyes=[],
)
