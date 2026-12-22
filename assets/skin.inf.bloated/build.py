"""Fitted landmarks for bloated."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed



def eyes(f, lod):
    """Glowing eyes over the two the atlas paints. The head is turned, so they are not mirrored."""
    for z in (0.069, -0.034):
        # Reduced heads are blunter: their eyes stand prouder and larger.
        grow = (1.0, 1.7, 2.3)[lod]
        x = 0.106
        if lod:
            # Coarse heads may carry no corner right at the eye: take the nearest few.
            near = sorted((v for v in f.verts if v[0] > 0), key=lambda v: (v[1] - 1.431) ** 2 + (v[2] - z) ** 2)[:4]
            x = max(v[0] for v in near) + 0.008 * lod + 0.006
        f.oval("head", "ff2417", (x, 1.431, z), (0.011 * grow, 0.012 * grow, 0.023 * grow), role=2, sides=4 if lod else 8)


reconstructed(
    __file__,
    detail=eyes,
    height=1.568,
    triangles=6000,
    spine=-0.001,
    neck=0.697,
    arm=[[0.65, 0.104], [0.47, 0.386], [0.41, 0.429]],
    leg=[[0.4, 0.152], [0.23, 0.197], [0.076, 0.209]],
    tilt=0.39,
    eyes=[],
    sleeve=[[0.41, 0.328], [0.47, 0.297], [0.54, 0.094], [0.697, 0.18]],
    atlas_size=2048,
    paint=str(Path(__file__).with_name("paint.py")),
)
