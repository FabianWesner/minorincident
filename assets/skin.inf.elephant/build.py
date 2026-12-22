"""Infected elephant: the left-profile scan on the rig, repainted from its target picture by paint.py.

Rebuild: tools/assets/build.ts skin.inf.elephant, then tiers.py, soles.py and tools/assets/bake-figure.ts inf.elephant.
"""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed


def eyes(f, lod):
    """One red ball in each socket; the distant tiers carry an eight-sided bead."""
    for side in (-1, 1):
        if lod:
            # The last tier's flattened socket would swallow the bead: stand it further out.
            out, size = (0.47, 1.35) if lod == 2 else (0.43, 1.1)
            rows = [(-0.07 * size, 0, 0), (0, 0.055 * size, 0.07 * size), (0.07 * size, 0, 0)]
            f.loft("head", "ff2417", (1.748, 2.34, side * out), rows, role=2, sides=4)
        else:
            f.oval("head", "ff2417", (1.748, 2.34, side * 0.418), (0.056, 0.064, 0.064), 2, 10)

reconstructed(
    __file__,
    triangles=6000,
    input_folder="from-left",
    height=3.21,
    spine=0,
    profile_axis=True,
    stance=(-0.403, 0.153),
    skull=(0.283, 0.658),
    mane=0.181,
    tail_root=-0.635,
    atlas_size=2048,
    paint=str(Path(__file__).resolve().parent / "paint.py"),
    detail=eyes,
    eyes=[],
)
