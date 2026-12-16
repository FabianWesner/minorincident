"""Shared canopy monkey scan, shoulder smoothing and tapered tail."""

from mathutils import Vector
from primates import curl


def finish(f, lod):
    # Ease the abrupt bend from the A-pose onto grounded knuckles.
    # Average along connected edges only, leaving the face and wrists intact.
    neighbours = [set() for _ in f.verts]
    for a, b, c in f.faces:
        neighbours[a].update((b, c))
        neighbours[b].update((c, a))
        neighbours[c].update((a, b))
    for _ in range((5, 2, 1)[lod]):
        points = list(map(Vector, f.verts))
        for i, point in enumerate(points):
            if not neighbours[i] or point.x < -0.18 or point.x > 0.13:
                continue
            weight = 1 - abs(point.y - 0.68) / 0.19
            weight *= min(1, max(0, (abs(point.z) - 0.12) / 0.065))
            if weight > 0:
                centre = sum((points[k] for k in neighbours[i]), Vector()) / len(
                    neighbours[i]
                )
                f.verts[i] = tuple(point.lerp(centre, 0.68 * weight))

    # Sample the brown fur on the back, away from the cream chest.
    target = (-0.31, 0.53, 0)
    uv = min(
        zip(f.corner_uv, (v for face in f.faces for v in face)),
        key=lambda item: sum((a - b) ** 2 for a, b in zip(f.verts[item[1]], target)),
    )[0]
    start = len(f.faces)
    curl(
        f,
        0.43,
        "944420",
        "e79351",
        compact_lod=2 if lod and f.id == "inf.monkey" else lod,
    )
    f.corner_uv.extend([uv] * (3 * (len(f.faces) - start)))


def canopy(script, *, infected):
    from reconstruction import reconstructed

    reconstructed(
        script,
        input_folder="infected" if infected else "",
        bitten=infected,
        distant_eye_sides=4,
        detail=finish,
        source="live-monkey",
        triangles=6000,
        height=1.18,
        spine=-0.047,
        arm=((0.661, 0.15), (0.51, 0.276), (0.404, 0.382)),
        leg=((0.39, 0.085), (0.215, 0.146), (0.083, 0.167)),
        neck=0.709,
        tilt=0.25,
        sleeve=((0.26, 0.30), (0.45, 0.222), (0.55, 0.14), (0.61, 0.125)),
        eyes=[(0.372, 0.882, 0.05, 0.024)] if infected else [],
    )
