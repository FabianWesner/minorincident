"""Clean clothes for the suited Alpha: every garment is its own closed tube, traced from the scan's outline.

The collapsed scan tears where jacket, sleeves and trousers touch. Head and hands stay from the scan; paint.py joins the two.
Scan axes: x to the viewer's right, y up (-0.5 sole .. 0.5 crown), z forward.
"""

import numpy as np

SPINE = -0.055


class Clothes:
    def __init__(self, point, normal, part, names):
        self.point, self.normal, self.part, self.names = point, normal, part, list(names)
        self.v, self.f, self.owner = [], [], []
        self.count = 0

    def add(self, rings, part, bottom=False, top=False):
        """Join rows of points into a skin. A closed end gets a fan."""
        rings = np.asarray(rings, float)
        m, n = rings.shape[:2]
        v = rings.reshape(-1, 3)
        f = [t for j in range(m - 1) for i in range(n) for a, b in [(j * n + i, j * n + (i + 1) % n)] for t in ((a, b, b + n), (a, b + n, a + n))]
        for on, row in ((bottom, 0), (top, m - 1)):
            if on:
                v = np.vstack([v, rings[row].mean(0)])
                f += [(len(v) - 1, row * n + i, row * n + (i + 1) % n)[:: 1 if row else -1] for i in range(n)]
        f = np.array(f)
        tri = v[f] - v.mean(0)
        if np.einsum("ij,ij->", tri[:, 0], np.cross(tri[:, 1], tri[:, 2])) < 0:
            f = f[:, ::-1]
        self.v.append(v)
        self.f.append(f + self.count)
        self.owner += [self.names.index(part)] * len(f)
        self.count += len(v)

    def traced(self, parts, centre, axis, ahead, n, window, spread=(0.72, 1.3), side=0):
        """The scan's outline round `centre`, square to `axis`, starting at `ahead`."""
        axis = axis / np.linalg.norm(axis)
        ahead = ahead - axis * (ahead @ axis)
        ahead /= np.linalg.norm(ahead)
        across = np.cross(axis, ahead)
        on = np.isin(self.part, [self.names.index(k) for k in parts]) & (np.abs((self.point - centre) @ axis) < window)
        if side:
            on &= self.point[:, 0] * side > 0.004
        d = self.point[on] - centre
        d -= np.outer(d @ axis, axis)
        a, r = np.arctan2(d @ across, d @ ahead), np.linalg.norm(d, axis=1)
        out = ((self.normal[on] * d).sum(1) > 0.15 * r) & (r < 0.24)
        a, r = a[out], r[out]
        turn = np.arange(n) * 2 * np.pi / n
        radius = np.full(n, np.nan)
        for i, t in enumerate(turn):
            near = np.abs((a - t + np.pi) % (2 * np.pi) - np.pi) < np.pi / n
            if near.sum() > 12:
                radius[i] = np.percentile(r[near], 70)
        known = np.isfinite(radius)
        radius = np.interp(turn, turn[known], radius[known], period=2 * np.pi)
        middle = np.median(radius)
        radius = radius.clip(middle * spread[0], middle * spread[1])
        radius = 0.5 * radius + 0.25 * (np.roll(radius, 1) + np.roll(radius, -1))
        return centre + radius[:, None] * (np.cos(turn)[:, None] * ahead + np.sin(turn)[:, None] * across)


def around(ring, scale, move=(0, 0, 0)):
    middle = ring.mean(0)
    return middle + (ring - middle) * scale + np.asarray(move, float)


def jacket(c):
    up, ahead = np.array((0, 1.0, 0)), np.array((0, 0, 1.0))
    heights = (0.385, 0.42, 0.455, 0.49, 0.525, 0.56, 0.595, 0.628, 0.655, 0.675)
    rings = [c.traced(("jacket", "shirt", "tie"), np.array((0, h - 0.5, SPINE)), up, ahead, 22, 0.014, (0.7, 1.45)) for h in heights]
    # The chest is one calm curve: shirt, tie and lapels lie on it.
    rings = np.array(rings)
    front = np.clip((rings[:, :, 2] - 0.0) / 0.03, 0, 1)[:, :, None]
    calm = (np.roll(rings, 1, 0) + rings * 2 + np.roll(rings, -1, 0)) / 4
    calm[[0, -1]] = rings[[0, -1]]
    rings = rings + (calm - rings) * (0.4 + 0.6 * front)
    rings[:, :, 2] = np.minimum(rings[:, :, 2], np.interp(heights, [0.38, 0.5, 0.6, 0.68], [0.045, 0.05, 0.045, 0.02])[:, None])
    # Shoulders slope into the collar.
    neck = np.array((0, 0.19, SPINE + 0.012))
    rings = [*rings[:-1], neck + (rings[-1] - neck) * [0.86, 1, 0.9] - [0, 0.012, 0], neck + (rings[-1] - neck) * [0.55, 0, 0.6] + [0, 0.004, 0]]
    # The front ends flat behind shirt tail and belt.
    c.add([around(rings[0], [0.92, 1, 0.8], (0, -0.012, -0.012)), *rings], "jacket", bottom=True, top=True)


def trousers(c):
    up, ahead = np.array((0, 1.0, 0)), np.array((0, 0, 1.0))
    # Seat, hidden under the jacket.
    turn = np.arange(12) * np.pi / 6
    oval = lambda h, wide, front, back: np.stack([wide * np.sin(turn), np.full(12, h - 0.5), np.where(np.cos(turn) > 0, front, back) * np.cos(turn) - 0.05], 1)
    c.add([oval(0.285, 0.055, 0.04, 0.045), oval(0.31, 0.135, 0.075, 0.085), oval(0.345, 0.16, 0.08, 0.11), oval(0.378, 0.135, 0.06, 0.10)], "trousers", bottom=True)
    line = lambda h: np.interp(h, [0.08, 0.16, 0.24, 0.32, 0.38], [0.192, 0.162, 0.128, 0.104, 0.092])
    depth = lambda h: np.interp(h, [0.08, 0.2, 0.32, 0.38], [-0.062, -0.054, -0.052, -0.052])
    heights = (0.102, 0.118, 0.133, 0.149, 0.166, 0.185, 0.207, 0.232, 0.258, 0.285, 0.315, 0.345)
    # Cloth stacks over the boots and bunches at the knee.
    bunch = (1.09, 1.13, 1.0, 1.12, 0.98, 1.07, 0.97, 1.05, 0.99, 1.02, 1.0, 0.98)
    for k in (-1, 1):
        rings = []
        for i, (h, b) in enumerate(zip(heights, bunch)):
            centre = np.array((k * line(h), h - 0.5, depth(h)))
            ring = c.traced(("trousers", "jacket", "shoe") if h < 0.13 else ("trousers",), centre, up, ahead, 12, 0.011, (0.8, 1.22), side=k)
            ring = around(ring, b)
            # The jacket's tails flare beside the thighs.
            wide = np.interp(h, [0.2, 0.27, 0.35], [1, 0.079, 0.082]) if h > 0.25 else 1
            ring[:, 0] = centre[0] + (ring[:, 0] - centre[0]).clip(-wide, wide)
            ring[:, 2] = ring[:, 2].clip(-0.155, np.interp(h, [0.24, 0.3, 0.35], [1, 0.022, 0.014]) if h > 0.27 else 1)
            # A fold runs lower on one side than on the other.
            ring[:, 1] += (0.007 if i < 7 else 0.004) * np.sin(np.arange(12) * np.pi / 6 + 2.1 * i + k) * (0 < i < 10)
            ring[:, 0] = k * np.maximum(k * ring[:, 0], 0.006)
            rings.append(ring)
        hem = around(rings[0], 0.8, (0, 0.012, 0))
        c.add([hem, *rings, around(rings[-1], 0.85, (0, 0.035, 0))], "trousers", bottom=True, top=True)


def sleeves(c, chain):
    ahead = np.array((0, 0, 1.0))
    steps = (0.35, 0.62, 0.84, 1.0, 1.14, 1.36, 1.56, 1.74, 1.9)
    bunch = (1.0, 1.03, 0.98, 1.07, 0.98, 1.04, 0.97, 1.0, 1.1)
    for k in (-1, 1):
        joint = np.column_stack([chain[:, 0] * k, chain[:, 1] - 0.5, [-0.05, -0.05, -0.012, 0.0]])
        at = lambda t: np.array([np.interp(t, range(4), joint[:, i]) for i in range(3)])
        rings = []
        for i, (t, b) in enumerate(zip(steps, bunch)):
            axis = at(t + 0.12) - at(t - 0.12)
            # The hand flares inside the last stretch: the cuff keeps the forearm's width.
            traced = c.traced(("sleeve", "jacket") if t < 0.5 else ("sleeve",), at(min(t, 1.56)), axis, ahead, 10, 0.012, (0.8, 1.25), side=k)
            ring = traced + at(t) - at(min(t, 1.56))
            rings.append(around(ring, b, 0.004 * np.sin(np.arange(10)[:, None] * 0.63 + 1.9 * i) * (axis / np.linalg.norm(axis)) * (i < 8)))
        first, way = rings[0], at(0.35) - at(0.0)
        cap = [around(first, 0.62, -1.35 * way), around(first, 0.98, -1.0 * way)]
        cuff = around(rings[-1], 0.72, 0.012 * (at(1.7) - at(1.9)) / np.linalg.norm(at(1.7) - at(1.9)))
        c.add([*cap, *rings, cuff], "sleeve", bottom=True, top=True)


def boots(c):
    """Big round toe caps on a thick welt, a laced instep and a short shaft up into the trousers."""
    n = 16
    turn = np.arange(n) * 2 * np.pi / n
    round_ = lambda a, power: np.sign(a) * np.abs(a) ** (2 / power)

    def ring(h, wide, back, front, lift=0.0):
        s, q = round_(np.sin(turn), 2.35), round_(np.cos(turn), 2.35)
        z = (front + back) / 2 + q * (front - back) / 2
        along = np.clip((z + 0.07) / 0.15, 0, 1)
        x = 0.196 + 0.13 * z + s * wide * (0.82 + 0.2 * along)
        return np.column_stack([x, np.full(n, h - 0.5) + lift * np.clip(q, 0, 1), z])

    sole = [ring(0.0, 0.066, -0.132, 0.118), ring(0.005, 0.0745, -0.141, 0.13), ring(0.029, 0.0755, -0.142, 0.132), ring(0.034, 0.068, -0.135, 0.122)]
    upper = [
        ring(0.035, 0.0655, -0.132, 0.118), ring(0.055, 0.0715, -0.134, 0.125), ring(0.077, 0.069, -0.131, 0.118, 0.005), ring(0.095, 0.059, -0.127, 0.095, 0.01),
        ring(0.105, 0.045, -0.122, 0.055, 0.007), ring(0.112, 0.041, -0.117, 0.018), ring(0.135, 0.038, -0.11, -0.004),
    ]
    for k in (-1, 1):
        c.add([*(r * [k, 1, 1] for r in sole), *(r * [k, 1, 1] for r in upper)], "shoe", bottom=True)


def clothes(point, normal, part, names, chain):
    """Vertices, triangles and the garment of every triangle."""
    c = Clothes(point, normal, part, names)
    jacket(c)
    trousers(c)
    sleeves(c, chain)
    boots(c)
    return np.vstack(c.v), np.vstack(c.f), np.array(c.owner)
