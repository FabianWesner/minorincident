"""National Guard: fatigues, plate carrier and helmet. sculpt.py and paint.py author the surface."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed

reconstructed(
    __file__,
    source="live-national-guard",
    input_folder="sculpted",
    atlas_size=1536,
    triangles=8000,
    height=1.48,
    spine=0.0,
    neck=0.762,
    expressions=True,
    painted_face=True,
    face_band=(0.769, 0.877),
    arm=[(0.696, 0.099), (0.606, 0.161), (0.483, 0.217)],
    leg=[(0.434, 0.054), (0.269, 0.080), (0.075, 0.103)],
    garments={
        "face": ["head"],
        "ear": ["head"],
        "curl": ["head"],
        "liner": ["head"],
        "helmet": ["head"],
        "mount": ["head"],
        "band": ["head"],
        "rail": ["head"],
        "neck": ["head", "torso"],
        "collar": ["torso"],
        "shirt": ["torso", "hip"],
        "vest": ["torso", "hip"],
        "strap": ["torso"],
        "pouch": ["torso"],
        "sidepouch": ["torso"],
        "holster": ["torso", "hip"],
        "map": ["torso", "hip"],
        "belt": ["hip"],
        "buckle": ["hip"],
        "flag": ["torso", "arm", "foreArm"],
        "pelvis": ["hip", "leg"],
        "leg": ["hip", "leg", "shin"],
        "cargo": ["hip", "leg"],
        "boot": ["shin", "foot"],
        "sleeve": ["torso", "arm", "foreArm"],
        "forearm": ["arm", "foreArm", "hand"],
        "glove": ["hand"],
    },
    # A wider hand-over at the shoulder keeps the raised sleeve on the armpit.
    softness={"sleeve": 0.024, "flag": 0.024},
    tilt=0.4,
    # faceBands.json: [height * head_scale, tilt, chin over the neck, band] puts the
    # shader's eyes (0.55) and mouth (0.22) on the painted ones.
    head_scale=1.3,
    eyes=[],
)
