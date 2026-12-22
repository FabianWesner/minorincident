"""Police officer: navy uniform, padded vest and service cap. sculpt.py and paint.py author the surface."""

from pathlib import Path
import json
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
import numpy as np
from reconstruction import reconstructed

OWNERS = Path(__file__).resolve().parents[2] / ".cache/assets/figures" / "police-officer.pieces.json"  # piece of every vertex of the level in hand, written by refine.py


def soft_hair(f, lod):
    """The locks take most of their normal from the round of the head, so the hair lights as one mass."""
    points, faces = np.array(f.verts, float), np.array(f.faces)
    # Blender takes normals only for a clean mesh: no collapsed pocket corners, no walls two pieces share.
    _, group, copies = np.unique(np.sort(faces, 1), axis=0, return_inverse=True, return_counts=True)
    keep = (copies[group.ravel()] == 1) & (faces != np.roll(faces, 1, 1)).all(1)
    f.corner_uv = np.array(f.corner_uv).reshape(len(faces), -1, 2)[keep].reshape(-1, 2).tolist()
    faces = faces[keep]
    f.faces = faces.tolist()
    owners = np.array(json.loads(OWNERS.read_text()))
    corner = points[faces]
    cross = np.cross(corner[:, 1] - corner[:, 0], corner[:, 2] - corner[:, 0])
    # Copies of a point along a chart edge share their normal, within one piece only.
    keys = np.column_stack([points.round(5), np.unique(owners, return_inverse=True)[1]])
    same = np.unique(keys, axis=0, return_inverse=True)[1].ravel()
    normal = np.zeros_like(points)
    for k in range(3):
        np.add.at(normal, same[faces[:, k]], cross)
    normal = normal[same]
    normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-9)
    # The turned-in neckline would catch the rim light as a white V under the chin.
    throat = np.isin(owners, ["shirt"]) & (points[:, 0] > 0) & (np.abs(points[:, 2]) < 0.09) & (points[:, 1] > f.p["head"][1] - 0.2)
    normal[throat] = [0.9, 0.44, 0]
    hair = owners == "curl"
    skull = np.array(f.p["head"]) + [0, 0.12, 0]
    round_ = points[hair] - skull
    round_ /= np.linalg.norm(round_, axis=1, keepdims=True)
    round_ += [0, 0.35, 0]
    normal[hair] = 0.42 * normal[hair] + 0.58 * round_
    normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-9)
    f.normals = normal.tolist()


reconstructed(
    __file__,
    detail=soft_hair,
    owners=str(OWNERS),
    source="live-police-officer",
    input_folder="sculpted",
    atlas_size=1536,
    triangles=12000,
    height=1.48,
    spine=0.0,
    neck=0.762,
    expressions=True,
    painted_face=True,
    skin_pieces=["face", "ear", "neck", "forearm"],
    face_band=(0.7695, 0.9175),
    arm=[(0.696, 0.099), (0.606, 0.161), (0.483, 0.217)],
    leg=[(0.434, 0.054), (0.269, 0.078), (0.075, 0.098)],
    garments={
        "face": ["head"],
        "ear": ["head"],
        "strapbox": ["torso"],
        "web": ["torso", "hip"],
        "stud2": ["hip", "leg"],
        "welt": ["foot"],
        "lug": ["foot"],
        "wrist": ["hand"],
        "curl": ["head"],
        "liner": ["head"],
        "cap": ["head"],
        "capband": ["head"],
        "visor": ["head"],
        "badge": ["head"],
        "capstud": ["head"],
        "neck": ["head", "torso"],
        "collar": ["torso"],
        "shirt": ["torso", "hip"],
        "vest": ["torso", "hip"],
        "patch": ["torso"],
        "strap": ["torso"],
        "epaulet": ["torso"],
        "pouch": ["hip"],
        "lid": ["hip"],
        "stud": ["hip"],
        "belt": ["hip"],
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
        "finger": ["hand"],
        "pad": ["hand"],
    },
    # A wider hand-over at the shoulder keeps the raised sleeve on the armpit.
    softness={"sleeve": 0.024},
    refine=str(Path(__file__).with_name("refine.py")),
    tilt=0.4,
    head_scale=1.18,
    eyes=[],
)
