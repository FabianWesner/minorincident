"""The suited Alpha. paint.py reduces and repaints his TRELLIS high and names its pieces."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed



def almonds(f, lod):
    """Small glowing eyes sunk under the brow, the outer corners high."""
    wide, tall = (0.034, 0.0185) if lod == 0 else (0.042, 0.026)
    for side in (-1, 1):
        y, z = 2.094, side * 0.117
        near = [v[0] for v in f.verts if abs(v[1] - y) < 0.03 and abs(v[2] - z) < 0.04 and v[0] > 0.35]
        x = sorted(near)[len(near) // 2] if near else 0.54
        f.oval(
            "head",
            "ff2417",
            (x - 0.004, y, z),
            (0.016, tall, wide),
            rotation=(-side * 0.36, 0, 0),
            role=2,
            sides=3 if lod else 8,
        )


reconstructed(
    __file__,
    source="alpha-suit",
    input_folder="refined",
    atlas_size=2048,
    height=1.99,
    triangles=8000,
    depth=(1, 1.1),
    spine=-0.036,
    neck=0.65,
    arm=[(0.615, 0.128), (0.509, 0.25), (0.389, 0.326)],
    leg=[(0.36, 0.09), (0.211, 0.144), (0.075, 0.2)],
    tilt=0.46,
    head_scale=1.2,
    bulk=dict(leg=1.14, shin=1.14, arm=1.12, foreArm=1.12, hand=1.2),
    garments={
        "head": ["head"],
        "neck": ["head", "torso"],
        "hand": ["hand"],
        "sleeve": ["torso", "arm", "foreArm"],
        "jacket": ["torso", "hip"],
        "shirt": ["torso", "hip"],
        "tie": ["torso", "hip"],
        "trousers": ["hip", "leg", "shin"],
        "shoe": ["foot", "shin"],
    },
    softness={"trousers": 0.022, "sleeve": 0.019, "jacket": 0.02},
    eyes=[],
    # The inner edge of each sleeve from cuff to armpit: the flank below stays off the arm bones.
    sleeve=[(0.33, 0.255), (0.42, 0.245), (0.48, 0.19), (0.54, 0.14), (0.6, 0.1), (0.66, 0.09)],
    detail=almonds,
    refine=str(Path(__file__).with_name("refine.py")),
    distant_eye_sides=3,
)
