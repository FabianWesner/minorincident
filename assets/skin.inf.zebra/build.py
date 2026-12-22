"""Infected zebra: the left-profile scan on the rig, repainted from its target picture by paint.py."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed


def eyes(f, lod):
    """Glowing almond eyes set into the scan's sockets, turned a little forward."""
    for k in (-1, 1):
        turn = (0, -k * 1.1, 0.12)
        f.oval("head", "c40b04", (1.553, 1.928, k * 0.147), (0.024, 0.037, 0.054), 2, 12 if lod == 0 else 6, turn)
        if lod == 0:
            f.oval("head", "e8150a", (1.565, 1.93, k * 0.158), (0.012, 0.024, 0.033), 2, 8, turn)
            f.oval("head", "ffd9c8", (1.575, 1.945, k * 0.171), (0.006, 0.008, 0.009), 2, 6, turn)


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
