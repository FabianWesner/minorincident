"""Rescue pilot in flight helmet, goggles and parachute harness. sculpt.py and paint.py author the surface."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed

reconstructed(
    __file__,
    source="live-helicopter-pilot",
    input_folder="sculpted",
    atlas_size=1536,
    triangles=10000,
    height=1.48,
    spine=0.0,
    neck=0.764,
    expressions=True,
    features=["painted"],
    paint=str(Path(__file__).with_name("finish.py")),
    face_band=(0.768, 0.891),
    skin_chin=0.758,
    arm=[(0.706, 0.096), (0.605, 0.143), (0.497, 0.209)],
    leg=[(0.436, 0.064), (0.270, 0.086), (0.074, 0.112)],
    garments={
        **dict.fromkeys(("face", "ear", "hair", "dome", "comb", "rim", "cup", "knob", "collet", "tab", "shield", "frame", "mic", "foam"), ["head"]),
        "neck": ["head", "torso"],
        **dict.fromkeys(("lapel", "pack"), ["torso"]),
        "loop": ["torso", "hip"],
        "cuff": ["foreArm"],
        **dict.fromkeys(("knit", "collar", "chest"), ["torso"]),
        "pouch": ["hip"],
        **dict.fromkeys(("jacket", "strap", "belt", "buckle"), ["torso", "hip"]),
        **dict.fromkeys(("sleeve", "patch"), ["torso", "arm", "foreArm"]),
        **dict.fromkeys(("glove", "guard"), ["foreArm", "hand"]),
        **dict.fromkeys(("leg", "pocket", "flap"), ["hip", "leg", "shin"]),
        "boot": ["foot"],
        "sole": ["foot"],
    },
    skin_pieces=["face", "ear", "neck"],
    tilt=0.45,
    head_scale=1.17,
    bulk={"arm": 1.2, "foreArm": 1.28, "leg": 1.24, "shin": 1.26, "hand": 1.28},
    eyes=[],
    refine=str(Path(__file__).with_name("refine.py")),
    arm_inset=0.004,
)
