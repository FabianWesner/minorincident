"""Station responder in golden turnout gear. sculpt.py and paint.py author the surface."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed

reconstructed(
    __file__,
    source="live-firefighter-alive",
    input_folder="sculpted",
    atlas_size=1536,
    triangles=10900,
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
        "face": ["head"],
        "ear": ["head"],
        "hair": ["head"],
        "dome": ["head"],
        "comb": ["head"],
        "brim": ["head"],
        "shield": ["head"],
        "amber": ["head"],
        "rivet": ["head"],
        "neck": ["head", "torso"],
        "knit": ["torso"],
        "collar": ["torso"],
        "jacket": ["torso", "hip"],
        "lamp": ["torso"],
        "torch": ["torso"],
        "radio": ["torso"],
        "buckle": ["torso", "hip"],
        "clip": ["torso"],
        "ring": ["torso"],
        "sleeve": ["torso", "arm", "foreArm"],
        "glove": ["foreArm", "hand"],
        "leg": ["hip", "leg", "shin"],
        "boot": ["foot"],
        "sole": ["foot"],
    },
    tilt=0.55,
    head_scale=1.26,
    bulk={"arm": 1.14, "foreArm": 1.18, "leg": 1.2, "shin": 1.2, "hand": 1.18},
    eyes=[],
    arm_inset=0.03,
)
