"""The yellow-vest Alpha. dress.py joins the scan's face, fists and boots with the body from sculpt.py."""

from pathlib import Path
import sys

sys.path.insert(
    0, str(Path(__file__).resolve().parents[2] / "tools" / "blender" / "figures")
)
from reconstruction import reconstructed

def almonds(f, lod):
    """Slanted glowing eyes that lie in the face instead of standing out of it."""
    faces = [[f.verts[i] for i in t] for t in f.faces if lod == 2 or (f.verts[t[0]][0] > 0.3 and 1.75 < f.verts[t[0]][1] < 2.05)]

    def front(y, z):
        best = 0.0
        for a, b, c in faces:
            det = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1])
            if abs(det) < 1e-9:
                continue
            u = ((y - a[1]) * (c[2] - a[2]) - (z - a[2]) * (c[1] - a[1])) / det
            v = ((b[1] - a[1]) * (z - a[2]) - (b[2] - a[2]) * (y - a[1])) / det
            if min(u, v, 1 - u - v) >= -0.02:
                best = max(best, a[0] + u * (b[0] - a[0]) + v * (c[0] - a[0]))
        return best

    for side in (-1, 1):
        y, z = 1.904, side * 0.0691 - 0.0088
        start = len(f.verts)
        f.oval("head", "ff2417", (0, y, z), (0.008, 0.021 + 0.005 * (lod > 0), 0.036), rotation=(-side * 0.29, 0, 0), role=2, sides=3 if lod else 6)
        # One flat pane just before the painted socket: its slopes come from the face around the eye.
        x = max(front(y + dy, z + dz) for dy in (-0.012, 0, 0.012) for dz in (-0.02, 0, 0.02)) or 0.468
        inner, outer = front(y, z - side * 0.03), front(y, z + side * 0.03)
        turn = (outer - inner) / 0.06 if inner > 0.4 and outer > 0.4 else -0.5
        for i in range(start, len(f.verts)):
            deep, up, across = f.verts[i]
            f.verts[i] = type(f.verts[i])((x + deep + turn * side * (across - z) + 0.003 + 0.008 * (lod > 0), up, across))


# What a lost head leaves behind: middle, direction and radius of the raw neck. Hidden until then.
STUMPS = {"head": ((0.245, 1.912, 0), (0.25, 1, 0), 0.178)}

reconstructed(
    __file__,
    source="alpha-refined",
    height=2.0315,
    triangles=6500,
    spine=-0.035,
    neck=0.7,
    skull=(0.15, 0.12),
    stoop=(0.17, 0.06),
    arm=[(0.7, 0.2), (0.585, 0.365), (0.495, 0.388)],
    leg=[(0.385, 0.127), (0.298, 0.21), (0.11, 0.247)],
    tilt=0.5,
    head_scale=1.14,
    bulk=dict(leg=1.12, shin=1.12, arm=1.18, foreArm=1.12, hand=1.3),
    atlas_size=2048,
    eyes=[],
    detail=almonds,
    stumps=STUMPS,
    sleeve=[(0.487, 0.27), (0.57, 0.245), (0.6, 0.23), (0.71, 0.2), (0.87, 0.2)],
    loose_fists=True,
    cloth_off_arms=True,
    distant_eye_sides=3,
    paint=str(Path(__file__).with_name("dress.py")),
)
