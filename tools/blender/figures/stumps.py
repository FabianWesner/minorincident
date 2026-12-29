"""The raw end behind every cut of a figure authored in code, in the game's cap codes (src/render/assets/crowdParts.ts).

The game hides them until that limb is lost (`stumpCaps: 'folded'` in viewTraits.ts), so none shows on a whole body.
"""

import numpy as np

from authored import unit

CODES = {name: 11 + i for i, name in enumerate(("armL", "armR", "foreArmL", "foreArmR", "legL", "legR", "shinL", "shinR", "handL", "handR"))}
CORNERS = [6, 4, 3]
RED = [[0.20, 0.008, 0.010], [0.11, 0.004, 0.006], [0.26, 0.012, 0.014]]


def patch(g, rigid):
    """One raw end is painted with the body; `lay` puts it over every cut and takes this one off again."""
    n = CORNERS[g.lod]
    a = np.arange(n) * 2 * np.pi / n
    points = np.column_stack([np.cos(a) * 0.05, np.full(n, 0.90), np.sin(a) * 0.05])
    g.add("wound", np.vstack([points, [[0, 0.90, 0]]]), [(i, (i + 1) % n, n) for i in range(n)], rigid, np.vstack([np.column_stack([np.cos(a), np.sin(a)]), [[0, 0]]]), out=[0, 0, 0])


def lay(b, up, lod, table, names):
    """`table`: limb, place of the severed face, the way it looks, its two radii, how far its rim reaches back, the joint
    that keeps it. `up`: map places of b's corners. Returns the arrays authored_build.py loads."""
    mine = b.part[b.f[:, 0]] == "wound"
    corner = dict(zip(b.f[mine].ravel().tolist(), up[mine].reshape(-1, 2).tolist()))
    flesh = [corner[i] for i in sorted(corner)]
    n = CORNERS[lod]
    a = np.arange(n) * 2 * np.pi / n
    v_, f_, rgb, role, n_, w_, uv = [], [], [], [], [], [], []
    for name, at, way, fore, wide, back, joint in table:
        at, way = np.array(at), unit(np.array(way, float))
        u = unit(np.array([1.0, 0, 0]) - way * way[0]) if abs(way[0]) < 0.9 else unit(np.cross(way, [0, 0, 1.0]))
        v = np.cross(way, u)
        ring = lambda k, d: at + way * d + (np.cos(a) * fore * k)[:, None] * u + (np.sin(a) * wide * k)[:, None] * v
        ragged = 0.006 * np.sin(a * 3 + 1)[:, None] * way
        rings, colors = [ring(1.0, 0) + (0 if lod else ragged)], [RED]
        if lod == 0:
            rings, colors = [*rings, [at + way * 0.012]], [*colors, [[0.42, 0.20, 0.13]]]
            if back:
                rings, colors = [ring(1.0, -back), *rings], [[[0.075, 0.006, 0.008]], *colors]
        first = len(v_)
        for j, (points, tints) in enumerate(zip(rings, colors)):
            at_row = lambda r, i: first + r * n + i % n
            if j and len(points) > 1:
                f_ += [t for i in range(n) for t in ((at_row(j - 1, i), at_row(j - 1, i + 1), at_row(j, i + 1)), (at_row(j - 1, i), at_row(j, i + 1), at_row(j, i)))]
            elif j:
                f_ += [(at_row(j - 1, i), at_row(j - 1, i + 1), at_row(j, 0)) for i in range(n)]
            v_ += [np.asarray(p).tolist() for p in points]
            uv += [flesh[i if len(points) > 1 else n] for i in range(len(points))]
            rgb += [tints[i % len(tints)] for i in range(len(points))]
        if lod:
            f_ += [(first, first + i, first + i + 1) for i in range(1, n - 1)]
        count = len(v_) - first
        # The rim is lit as the round limb it closes, the face as a flat cut.
        points = np.array(v_[first:])
        away = points - at - np.outer((points - at) @ way, way)
        behind = ((points - at) @ way < -0.02)[:, None]
        n_ += unit(np.where(behind, away * 40, way + away * 6)).tolist()
        role += [-100 - CODES.get(name, 0)] * count
        w_ += [names.index(joint)] * count
    v, f = np.array(v_), np.array(f_)
    flat = [(i, names.index(name), w) for i, row in enumerate(b.w) for name, w in row]
    held = np.column_stack([np.arange(len(v)) + len(b.v), w_, np.ones(len(v))])
    return dict(v=np.vstack([b.v, v]), f=np.vstack([b.f[~mine], f + len(b.v)]), uv=np.vstack([up[~mine].reshape(-1, 2), np.array(uv)[f].reshape(-1, 2)]),
                rgb=np.vstack([np.ones((len(b.v), 3)), rgb]), w=np.vstack([flat, held]), role=np.concatenate([b.role, role]), n=np.vstack([b.n, n_]))
