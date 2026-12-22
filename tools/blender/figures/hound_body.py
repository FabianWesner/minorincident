"""Load one sculpted hound tier (hound/run.sh) into an atelier Figure and add its glowing eyes."""

import json

from atelier import CACHE

EYE = (0.6435, 0.8475, 0.0790)
RADII = (0.020, 0.0245, 0.0245)


def fit(f, lod):
    body = json.loads((CACHE / f"inf.dog.sculpt{lod}.json").read_text())
    f.verts = body["points"]
    f.faces = [tuple(face) for face in body["faces"]]
    f.corner_uv = body["uv"]
    f.owner = [f.names.index(row[0]) for row in body["joints"]]
    f.roles = [-7] * len(f.verts)
    f.colors = [0.45, 0.2, 0.07] * len(f.verts)
    x, y, z = EYE
    for side in (-1, 1):
        f.oval("head", "e00a08", (x, y, side * z), RADII, role=2, sides=[12, 6, 4][lod], rotation=(0, -side * 0.45, 0))

    def influences():
        for i, (joints, weights) in enumerate(zip(body["joints"], body["weights"])):
            for name, weight in zip(joints, weights):
                if weight:
                    yield i, f.names.index(name), weight
        for i in range(len(body["joints"]), len(f.owner)):
            yield i, f.owner[i], 1

    f.influences = influences
