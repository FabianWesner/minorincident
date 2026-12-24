"""Rescue pilot in flight helmet, goggles and parachute harness. sculpt.py and paint.py author the surface."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed

# The shared raw ends would take a pale spot of the map: sculpt.py models the flesh, so these stay hidden inside the body.
PLUGS = {
    "head": ((0, 0.95, 0), (0, 1, 0), 0.004),
    **{part + side: ((0, y, z * k), (0, -1, 0), 0.004) for side, k in (("L", -1), ("R", 1)) for part, y, z in (("arm", 0.95, 0.11), ("foreArm", 0.93, 0.22), ("leg", 0.68, 0.07))},
}
reconstructed(
    __file__,
    stumps=PLUGS,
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
    # A little closer than he is sculpted, so the thick sleeves stand off the trunk.
    arm=[(0.706, 0.096), (0.605, 0.134), (0.497, 0.186)],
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
        "lace": ["foot"],
        **dict.fromkeys(("rawNeck", "rawShoulder"), ["torso"]),
        "rawElbow": ["arm"],
        "rawWrist": ["foreArm"],
        "rawHip": ["hip"],
        "seat": ["hip"],
        "rawKnee": ["leg"],
        "sole": ["foot"],
    },
    skin_pieces=["face", "ear", "neck"],
    # Shown only when that limb is gone: a folded thigh must not bare the flesh inside the seat.
    caps={"rawNeck": "head", "rawShoulder": "arm", "rawElbow": "foreArm", "rawWrist": "hand", "rawHip": "leg", "rawKnee": "shin"},
    tilt=0.45,
    head_scale=1.17,
    bulk={"arm": 1.2, "foreArm": 1.28, "leg": 1.24, "shin": 1.26, "hand": 1.28},
    eyes=[],
    refine=str(Path(__file__).with_name("refine.py")),
    softness={"sleeve": 0.024},
    arm_inset=0.004,
)
