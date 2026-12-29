"""Station responder in golden turnout gear. sculpt.py and paint.py author the surface."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed

reconstructed(
    __file__,
    source="live-firefighter-alive",
    input_folder="sculpted",
    atlas_size=1152,
    triangles=6100,
    height=1.52,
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
        **dict.fromkeys(("face", "ear", "hair", "dome", "comb", "brim", "shield", "rivet"), ["head"]),
        "neck": ["head", "torso"],
        **dict.fromkeys(("knit", "collar", "lamp", "torch", "radio", "pouch", "clip", "chest", "ring", "pack"), ["torso"]),
        **dict.fromkeys(("jacket", "strap", "belt", "buckle"), ["torso", "hip"]),
        **dict.fromkeys(("sleeve", "patch"), ["torso", "arm", "foreArm"]),
        **dict.fromkeys(("glove", "guard"), ["foreArm", "hand"]),
        **dict.fromkeys(("leg", "pad", "pocket", "flap"), ["hip", "leg", "shin"]),
        "boot": ["foot"],
        "sole": ["foot"],
    },
    skin_pieces=["face", "ear", "neck"],
    tilt=0.55,
    head_scale=1.18,
    bulk={"arm": 1.18, "foreArm": 1.26, "leg": 1.24, "shin": 1.24, "hand": 1.24},
    eyes=[],
    # The shoulder of a sleeve hands over softly, so it slopes out of the coat.
    softness={"sleeve": 0.024},
    arm_inset=0.004,
)
