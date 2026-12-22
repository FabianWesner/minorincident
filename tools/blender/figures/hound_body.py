"""Load one sculpted hound tier (hound/run.sh) into an atelier Figure and add its glowing eyes."""

import json
import math

from atelier import CACHE

EYE = (0.6435, 0.8475, 0.0790)
RADII = (0.020, 0.0245, 0.0245)


def unit(p, centre):
    """Direction of an eye's surface from its own centre."""
    d = [p[0] - centre[0], p[1] - centre[1], p[2] - math.copysign(centre[2], p[2])]
    length = math.hypot(*d) or 1
    return [c / length for c in d]


def lens(p):
    """Normals of the ball, turned towards its axis so the rim light does not draw its polygon edge."""
    d = unit(p, EYE)
    n = [d[0] + 0.22, d[1], d[2] + math.copysign(0.19, p[2])]
    length = math.hypot(*n) or 1
    return [c / length for c in n]


def outward(verts, face):
    """How far an eye facet looks out of the socket: forward and to its side."""
    d = unit([sum(verts[i][k] for i in face) / len(face) for k in range(3)], EYE)
    side = math.copysign(1, verts[face[0]][2])
    return d[0] * 0.75 + side * d[2] * 0.66


def fit(f, lod):
    body = json.loads((CACHE / f"inf.dog.sculpt{lod}.json").read_text())
    f.verts = list(body["points"])
    f.faces = [tuple(face) for face in body["faces"]]
    f.corner_uv = body["uv"]
    f.owner = [f.names.index(row[0]) for row in body["joints"]]
    f.roles = [-7] * len(f.verts)
    f.colors = [0.45, 0.2, 0.07] * len(f.verts)
    x, y, z = EYE
    first = len(f.faces)
    for side in (-1, 1):
        f.oval("head", "e00a08", (x, y, side * z), RADII, role=2, sides=[16, 6, 4][lod], rotation=(0, -side * 0.45, 0))
    # The far half of each ball sits in the skull and is never seen.
    kept = [i for i, face in enumerate(f.faces) if i < first or outward(f.verts, face) > -0.3]
    corners = [0]
    for face in f.faces:
        corners.append(corners[-1] + len(face))
    f.corner_uv = [uv for i in kept for uv in f.corner_uv[corners[i] : corners[i + 1]]]
    f.faces = [f.faces[i] for i in kept]
    f.normals = body["normals"] + [lens(p) for p in f.verts[len(body["points"]) :]]

    def influences():
        for i, (joints, weights) in enumerate(zip(body["joints"], body["weights"])):
            for name, weight in zip(joints, weights):
                if weight:
                    yield i, f.names.index(name), weight
        for i in range(len(body["joints"]), len(f.owner)):
            yield i, f.owner[i], 1

    f.influences = influences
