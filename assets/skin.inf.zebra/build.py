"""Infected zebra: the left-profile scan on the rig, repainted from its target picture by paint.py."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed


def eyes(f, lod):
    """Wet red balls in the sockets, shaded darker at the rim, turned a little forward."""
    for k in (-1, 1):
        turn = (0, -k * 1.1, 0.12)
        out = 0.147 if lod == 0 else 0.156
        f.oval("head", "8a0502" if lod == 0 else "d91406", (1.553, 1.928, k * out), (0.025, 0.04, 0.056), 2, 12 if lod == 0 else 6, turn)
        if lod == 0:
            f.oval("head", "e8150a", (1.566, 1.916, k * 0.16), (0.012, 0.022, 0.036), 2, 8, turn)
            f.oval("head", "ffe4d8", (1.578, 1.947, k * 0.178), (0.009, 0.012, 0.015), 2, 6, turn)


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
