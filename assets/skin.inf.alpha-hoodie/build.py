"""Infected girl in a red hood and torn denim jacket. sculpt.py and paint.py author the surface."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

reconstructed(
    __file__,
    source="alpha-hoodie",
    input_folder="sculpted",
    atlas_size=2048,
    height=2.42,
    triangles=7600,
    spine=0.0,
    neck=0.741,
    arm=[(0.677, 0.084), (0.594, 0.153), (0.52, 0.221)],
    leg=[(0.466, 0.053), (0.281, 0.076), (0.113, 0.095)],
    arm_inset=0.1,
    garments={
        "face": ["head"],
        "hair": ["head"],
        "neck": ["head", "torso"],
        "choker": ["torso"],
        "chain": ["torso"],
        "cord": ["torso"],
        "hood": ["torso"],
        "tee": ["torso", "hip"],
        "jacket": ["torso", "hip"],
        "sleeve": ["torso", "arm", "foreArm"],
        "arm": ["foreArm", "hand"],
        "hand": ["hand"],
        "belt": ["hip"],
        "shorts": ["hip", "leg"],
        "leg": ["hip", "leg", "shin"],
        "shoe": ["foot"],
    },
    softness={"leg": 0.022, "sleeve": 0.019, "jacket": 0.02, "shorts": 0.016},
    tilt=0.56,
    head_scale=1.12,
    distant_eye_sides=3,
    eye_center=-0.0146,
    eyes=[(0.278, 1.882, 0.077, 0.037)],
)
