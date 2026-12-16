"""Curl the tail around the canopy monkey’s back."""

from atelier import linear
from mathutils import Vector


def curl(f, q, base, tip, *, compact_lod):
    # Sweep one continuous surface along a planar Catmull-Rom curve.
    knots = [
        Vector((x * q, y * q, 0))
        for x, y in [
            (-0.47, 0.874),
            (-0.894, 0.937),
            (-1.368, 1.252),
            (-1.618, 1.681),
            (-1.632, 2.067),
            (-1.397, 2.362),
            (-1.021, 2.399),
            (-0.831, 2.217),
            (-0.908, 2.006),
            (-0.96, 1.97),
        ]
    ]
    samples = []
    # Keep the curve against the haunches on the smaller scanned body.
    for point in knots:
        point.x = -0.24 + 0.71 * (point.x + 0.24)
        point.y = 0.41 + 0.56 * (point.y - 0.41)
    steps = [3, 2, 1][compact_lod]
    for a, b, c, d in zip(
        [knots[0], *knots], knots, knots[1:], [*knots[2:], knots[-1]]
    ):
        for i in range(steps):
            t = i / steps
            samples.append(
                0.5
                * (
                    2 * b
                    + (c - a) * t
                    + (2 * a - 5 * b + 4 * c - d) * t * t
                    + (3 * (b - c) + d - a) * t * t * t
                )
            )
    samples.append(knots[-1])
    n = [8, 5, 4][compact_lod]
    start = len(f.verts)
    rings = []
    for i in range(len(samples)):
        t = i / (len(samples) - 1)
        radius = q * (0.109 - 0.046 * t) * min(1, ((1 - t) * 15) ** 0.5)
        rings.append((t, radius, radius))
    f.loft("backpackSocket", base, (0, 0, 0), rings, sides=n)
    for j in range(start, len(f.verts)):
        i = (j - start) // n
        center = samples[i]
        x, t, z = f.verts[j]
        tangent = (
            samples[min(len(samples) - 1, i + 1)] - samples[max(0, i - 1)]
        ).normalized()
        f.verts[j] = tuple(center + Vector((x * tangent.y, -x * tangent.x, z)))
        blend = max(0, min(1, (t - 0.66) * 14))
        color = [a + (b - a) * blend for a, b in zip(linear(base), linear(tip))]
        f.colors[3 * j : 3 * j + 3] = [v * (0.83 + 0.17 * t) for v in color]
