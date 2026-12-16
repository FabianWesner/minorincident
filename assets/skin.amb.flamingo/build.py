"""Healthy flamingo fitted to the existing skeleton."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from mathutils import Vector
from reconstruction import reconstructed


def legs(f, lod):
    """Retain the scan above the thighs and fit slim articulated legs below."""
    keep = [
        i for i, face in enumerate(f.faces) if min(f.verts[k][1] for k in face) >= 0.64
    ]
    f.faces = [f.faces[i] for i in keep]
    f.corner_uv = [f.corner_uv[3 * i + k] for i in keep for k in range(3)]
    # Sample the brightest coral feather for the legs.
    uv = max(
        zip(f.corner_uv, (v for face in f.faces for v in face)),
        key=lambda pair: f.colors[pair[1] * 3] - f.colors[pair[1] * 3 + 1],
    )[0]
    # The healthy rig rests on its left leg with the right ankle raised.
    sides = (6, 4, 3)[lod]
    for side in ("L", "R"):
        hip = f.p["leg" + side]
        knee = f.p["shin" + side]
        ankle = f.p["foot" + side]
        toe = ankle + Vector((0.155, -0.042, 0))
        for part, a, b, r in (
            ("leg", hip, knee, 0.036),
            ("shin", knee, ankle, 0.031),
            ("foot", ankle, toe, 0.037),
        ):
            start = len(f.faces)
            overlap = (b - a).normalized() * 0.02
            f.bead(part + side, "ef6467", a - overlap, b + overlap, r, role=-7, sides=sides)
            if part == "leg" and sides == 3:
                # The upper cap is inside the body.
                del f.faces[start + 4]
            f.corner_uv.extend([uv] * ((len(f.faces) - start) * 3))


reconstructed(
    __file__,
    detail=legs,
    distant_eye_sides=3,
    triangles=3950,
    source="live-flamingo",
    height=1.61,
    span=(1.61, 1.67),
    spine=0,
    eyes=[],
)
