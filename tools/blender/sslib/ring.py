"""A flat closed ring in the YZ plane, facing +X: the mark of hospitals and relief tents."""

import math


def ring(radius, thick, count, width=0.34):
    """Vertices and faces round the origin; `width` is the share of the radius that is drawn."""
    verts, faces = [], []
    for i in range(count):
        a = 2 * math.pi * i / count
        for r in (radius, radius * (1 - width)):
            for x in (thick / 2, -thick / 2):
                verts.append((x, r * math.cos(a), r * math.sin(a)))
    for i in range(count):
        # Outer front, outer back, inner front, inner back; here and one step on.
        a, b, c, d = (4 * i + k for k in range(4))
        e, f, g, h = (4 * ((i + 1) % count) + k for k in range(4))
        faces += [(a, e, g, c), (b, d, h, f), (a, b, f, e), (c, g, h, d)]
    return verts, faces
