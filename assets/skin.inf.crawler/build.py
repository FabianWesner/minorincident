"""Infected crawler on the common worker's head and hands: stage.sh runs paint.py first, then this in Blender."""

import json
from math import cos, sin
from pathlib import Path
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parents[1] / "tools" / "blender" / "figures")]
from ends import stumps
from reconstruction import reconstructed

TILT = 0.27
# The worker's eye on the smaller head, turned with the face.
HEAD = 0.97
SIZE = 1.61 / 1.8146 * HEAD / 1.04
_x, _y, _r = 0.3076 * SIZE, 0.249 * SIZE, 0.043 * SIZE
# His head sits low between the shoulders, below where the rig's neck would hold it. pose.py moves it.
SUNK = 0.100
EYE = [0.19 + _x * cos(TILT) - _y * sin(TILT), 0.57 - SUNK + _x * sin(TILT) + _y * cos(TILT), 0.0787 * SIZE, _r]


def finish(f, lod):
    """The raw ends of what is cut stay hidden until then."""
    rest = json.loads((HERE.parents[1] / ".cache/assets/figures/inf.crawler.lod0.json").read_text())["bones"]
    f.stumps = stumps({b["name"]: b["point"] for b in rest}, lod, None if lod else np.array(f.verts)[json.loads((HERE.parents[1] / ".cache/assets/figures/inf.crawler.wrists.json").read_text())])


reconstructed(
    __file__,
    detail=finish,
    input_folder="sculpted",
    atlas_size=2048,
    atlas_quality=88,
    refine=str(HERE / "pose.py"),
    height=1.61,
    triangles=6500,
    spine=-0.0433,
    neck=0.6663,
    arm=[(0.6473, 0.156), (0.5227, 0.266), (0.4277, 0.3294)],
    leg=[(0.3855, 0.072), (0.2324, 0.0775), (0.0762, 0.0775)],
    garments={
        "head": ["head"],
        "mane": ["head"],
        "curl": ["head"],
        "gullet": ["head"],
        "throat": ["head", "torso"],
        "chest": ["torso", "hip"],
        "collar": ["torso", "hip"],
        "chain": ["torso", "hip"],
        "shirt": ["torso", "hip", "leg"],
        "rag": ["torso", "hip", "leg"],
        "vest": ["torso", "hip"],
        "armhole": ["torso", "arm"],
        "sleeve": ["torso", "arm", "foreArm"],
        "cuff": ["arm", "foreArm"],
        "fore": ["foreArm", "hand"],
        "palm": ["hand"],
        "finger": ["hand"],
        "seat": ["hip", "leg"],
        "leg": ["hip", "leg", "shin"],
        "hem": ["foot"],
        "foot": ["foot"],
        "toe": ["foot"],
    },
    softness={"leg": 0.03, "sleeve": 0.03, "cuff": 0.024, "armhole": 0.03, "shirt": 0.035, "vest": 0.035, "collar": 0.035, "chain": 0.035, "rag": 0.035, "chest": 0.035, "seat": 0.03, "throat": 0.024},
    tilt=TILT,
    head_scale=HEAD,
    bulk={"hand": 0.95},
    sunk=SUNK,
    eyes=[EYE],
    eye_center=-0.031 * SIZE,
    eye_turn=(0.013 * SIZE, 0.005 * SIZE),
    eye_slant=0.22,
    distant_eye_sides=3,
)
