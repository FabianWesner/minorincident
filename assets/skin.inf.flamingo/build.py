"""Infected flamingo fitted to the existing skeleton."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed


def legs(f, lod):
    """Retain the scan above the thighs and fit slim articulated legs below."""
    if not lod:
        return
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
    for side, z in (("L", -0.095), ("R", 0.095)):
        hip = (0, 0.92, z)
        knee = (-0.09, 0.47, z)
        ankle = (-0.03, 0.055, z)
        for part, a, b, r in (
            ("leg", hip, knee, 0.043),
            ("shin", knee, ankle, 0.034),
            ("foot", ankle, (0.118, 0.038, z), 0.045),
        ):
            start = len(f.faces)
            f.bead(part + side, "ef6467", a, b, r, role=-7, sides=3)
            # Hidden end caps at the knee and ankle are unnecessary.
            if part != "foot":
                del f.faces[start + 4 : start + 6]
            f.corner_uv.extend([uv] * ((len(f.faces) - start) * 3))


reconstructed(
    __file__,
    detail=legs,
    distant_eye_sides=3,
    triangles=4204,
    height=1.61,
    span=(1.61, 1.67),
    spine=0,
    eyes=[(0.665, 1.495, 0.122, 0.029)],
)
