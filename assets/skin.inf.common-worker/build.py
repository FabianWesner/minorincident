"""Screaming office worker. sculpt.py and paint.py author the surface, reconstruction.py binds it."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    input_folder="sculpted",
    atlas_size=2048,
    height=1.8146,
    triangles=7400,
    spine=-0.0443,
    neck=0.6663,
    arm=[(0.6473, 0.156), (0.5227, 0.266), (0.4277, 0.3294)],
    leg=[(0.3855, 0.085), (0.2324, 0.116), (0.0762, 0.1425)],
    garments={
        "head": ["head"],
        "curl": ["head"],
        "neck": ["head", "torso"],
        "collar": ["torso"],
        "tie": ["torso", "hip"],
        "shirt": ["torso", "hip"],
        "jacket": ["torso", "hip", "leg"],
        "stump": ["torso", "arm", "foreArm"],
        "sleeve": ["torso", "arm", "foreArm"],
        "cuff": ["arm", "foreArm"],
        "fore": ["foreArm", "hand"],
        "palm": ["hand"],
        "finger": ["hand"],
        "belt": ["hip", "torso"],
        "seat": ["hip", "leg"],
        "leg": ["hip", "leg", "shin"],
        "boot": ["foot"],
    },
    softness={"leg": 0.03, "sleeve": 0.03, "stump": 0.03, "jacket": 0.035, "seat": 0.03, "tie": 0.03, "shirt": 0.024},
    tilt=0.39,
    head_scale=1.04,
    bulk={"hand": 1.1, "leg": 1.04, "shin": 1.04},
    eyes=[[0.12, 1.556, 0.0787, 0.038]],
    eye_center=-0.031,
    eye_turn=(0.013, 0.005),
    distant_eye_sides=3,
)
