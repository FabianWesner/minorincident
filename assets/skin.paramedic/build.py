"""Paramedic: white shirt, rolled sleeves, red medical pack. sculpt.py and paint.py author the surface."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed

reconstructed(
    __file__,
    source="live-paramedic",
    input_folder="sculpted",
    atlas_size=1536,
    triangles=9000,
    height=1.48,
    spine=0.0,
    neck=0.762,
    expressions=True,
    painted_face=True,
    face_band=(0.7695, 0.9175),
    arm=[(0.696, 0.095), (0.606, 0.151), (0.483, 0.205)],
    leg=[(0.434, 0.054), (0.269, 0.078), (0.075, 0.098)],
    garments={
        "face": ["head"],
        "ear": ["head"],
        "curl": ["head"],
        "mop": ["head"],
        "neck": ["head", "torso"],
        "collar": ["torso"],
        "shirt": ["torso", "hip"],
        "strap": ["torso", "hip"],
        "web": ["torso"],
        "clip": ["torso"],
        "pack": ["torso"],
        "pocket": ["torso"],
        "belt": ["hip"],
        "buckle": ["hip"],
        "pelvis": ["hip", "leg"],
        "leg": ["hip", "leg", "shin"],
        "cargo": ["hip", "leg"],
        "flap": ["hip", "leg"],
        "boot": ["shin", "foot"],
        "sole": ["foot"],
        "sleeve": ["torso", "arm", "foreArm"],
        "cuff": ["arm", "foreArm"],
        "forearm": ["arm", "foreArm", "hand"],
        "glove": ["hand"],
        "pad": ["hand"],
    },
    # A wider hand-over at the shoulder keeps the raised sleeve on the armpit.
    softness={"sleeve": 0.024},
    refine=str(Path(__file__).with_name("refine.py")),
    tilt=0.4,
    head_scale=1.1,
    eyes=[],
)
