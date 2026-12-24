"""What both women of this rig wear alike: a skirt that falls over their knees, the thighs under it, and laced shoes.

Every function lays its change over `base`, the one of sculpt.py or what a figure made of it; `wear` puts them on.
"""

from functools import partial

import numpy as np

import sculpt as body
from sculpt import rigid, step, tube, unit


def wear(*names):
    for name in names:
        setattr(body, name, partial(globals()[name], base=getattr(body, name)))


# How far from her middle the solver holds the cloth over either knee (motion/apron.ts, drape.at).
KNEE = 0.090
# How thick the loops of the bows are.
BOW = 1.0
# How much slimmer the thighs are under the skirt, in front and at their sides.
SLIM = (0.34, 0.16)


def skirt_weights(points, base):
    """The Grove woman's, spread evenly from knee to knee and round their outside, so no single fold hangs or stands out in a corner.
    At mid-thigh the hips hold some of the front, or it stands over her lap like a tent. Seated, the solver lets the hem fall over
    the knees (`hangingSkirt: 'kneeFall'`, motion/apron.ts); it counts on what the joints bear at (0.195, 0.400) and (0.232, 0.306)."""
    points = np.asarray(points, float)
    rows = []
    for row, p in zip(base(points), points):
        w, side = dict(row), body.side_of(p[2])
        front = float(step(-0.06, 0.15, p[0]))
        if not front or w.get("hip", 0) > 0.5:
            rows.append(row)
            continue
        far, y = abs(p[2]), p[1]
        shin = w.get("shin" + side, 0) * (1 - front) + front * 0.24 * float(step(0.46, 0.31, y) * step(0.02, 0.09, far))
        lap = max(w.get("backpackSocket", 0), front * 0.27 * float(step(0.62, 0.42, y)) if far > KNEE else 0)
        hip = w.get("hip", 0) + front * 0.09 * float(step(0.46, 0.50, y) * step(0.62, 0.55, y))
        thighs = {n: w[n] for n in ("legL", "legR") if n in w}
        rest = (1 - shin - lap - hip) / sum(thighs.values())
        w = {n: k * rest for n, k in thighs.items()} | {"shin" + side: shin, "backpackSocket": lap, "hip": hip}
        w = {n: k for n, k in w.items() if k > 1e-3}
        assert len(w) <= 4, (p, w)
        rows.append([(n, round(k / sum(w.values()), 4)) for n, k in w.items()])
    return rows


def skirt_plain(turn, y, off):
    w, f, b = body.curve(body.SKIRT, y)
    s, c = np.sin(turn), np.cos(turn)
    return np.stack([(f + b) / 2 + body.spow(c, 0.92) * ((f - b) / 2 + off), y * np.ones_like(turn), body.spow(s, 0.92) * (w + off)], -1)


def skirt_at(turn, y, off=0.0, *, base):
    """Shallower folds at her sides: seated, a deep one stood out of the hem as a ragged corner."""
    p = base(turn, y, off)
    c = np.cos(turn)
    return p + (skirt_plain(turn, y, off) - p) * (0.65 * step(0.75, 0.25, np.abs(c + 0.05)))[..., None]


def skirt(g, base):
    """The Grove woman's skirt, which lies over her knees. Its waistband reaches well up under the shirt, or a gap opens between
    the two when she lies folded."""
    first = len(g.v)
    base(g)
    for i in range(first, len(g.v)):
        if g.part[i] == "skirt" and g.v[i][1] > 0.69:
            g.v[i] = (g.v[i][0], 0.770, g.v[i][2])
            g.w[i] = rigid("hip")
    if g.lod == 0:
        # In front the lining bends where the cloth bends, at the knee and at mid-thigh, or it comes through on her lap.
        i = g.part.index("lining", first) + 16
        # Beside her hips it stays: any lower, it closes over the raw end of a lost leg.
        for j, turn in enumerate((np.arange(0, 32, 2) + 0.5) * np.pi / 16):
            k = float(step(0.30, 0.75, np.cos(turn)))
            if k:
                rows = np.concatenate([body.skirt_at(np.array([turn]), np.array([y]), off) for y, off in ((0.450 - 0.050 * k, -0.010 - 0.012 * k), (0.600 - 0.100 * k, -0.010 - 0.040 * k))])
                for at, p, w in zip((i + j, i + j + 16), rows, body.worn(rows)):
                    g.v[at], g.w[at] = p.tolist(), w


def legs(g, base):
    """Slimmer thighs stay under the skirt, most of all far off, where it has two rows."""
    first = len(g.v)
    base(g)
    for i in range(first, len(g.v)):
        if g.lod == 2 and g.v[i][1] > 0.40:
            axis = np.array([0.010, g.v[i][1], 0.100 * np.sign(g.v[i][2])])
            g.v[i] = (axis + (np.array(g.v[i]) - axis) * 0.55).tolist()
        if g.lod == 0 and g.part[i] == "leg" and 0.33 < g.v[i][1] < 0.62:
            # Flattest in front, where the cloth lies on them as she falls back.
            y = g.v[i][1]
            axis = np.array([0.012, y, 0.100 * np.sign(g.v[i][2])])
            q = np.array(g.v[i]) - axis
            k = float(step(0.33, 0.40, y) * step(0.62, 0.56, y))
            g.v[i] = (axis + q * [1 - k * (SLIM[0] if q[0] > 0 else 0.12), 1, 1 - SLIM[1] * k]).tolist()


def shoes(g, base):
    """Thick flat laces tied in a full bow with two loose ends. Bow and tongue lie close to the shoe: on all fours, soles up, she
    knelt on them and her palms hung in the air."""
    if g.lod:
        return base(g)
    first, grid = len(g.v), g.grid
    g.grid = lambda part, *a, **k: None if part == "lace" else grid(part, *a, **k)
    try:
        base(g)
    finally:
        del g.grid
    for i in range(first, len(g.v)):
        if g.part[i] == "tongue" and g.v[i][1] > 0.132:
            g.v[i][1] = 0.132 + 0.45 * (g.v[i][1] - 0.132)

    def laces(side):
        hold = rigid("foot" + body.side_of(side))
        at = lambda a, h, w: body.shoe_point(np.array(float(a)), float(h), np.array(float(w)), side)
        ahead, up = unit(at(1, 0, 0) - at(0, 0, 0)), np.array([0, 1.0, 0])
        # Three bars arched over the tongue, seen from above only.
        for a, h, w in ((0.130, 0.113, 0.036), (0.107, 0.122, 0.036), (0.085, 0.129, 0.034)):
            q = np.array([-1, -0.55, 0, 0.55, 1])
            line = np.array([at(a - 0.012 * k * k, h - 0.019 * k * k, w * k) for k in q])
            lean = unit(ahead * 0.92 - up * 0.38)
            rows = np.stack([line - lean * 0.0088 - up * 0.004, line + up * 0.0058, line + lean * 0.0088 - up * 0.004], 1)
            normal = np.stack([up - lean * 0.9, up + 0 * lean, up + lean * 0.9]) + unit(at(0, 0, 1) - at(0, 0, 0)) * (0.7 * q)[:, None, None]
            grid("lace", rows, hold, closed=False, out=np.repeat(line - up * 0.05, 3, 0), normal=unit(normal).reshape(-1, 3))
        tie = at(0.076, 0.131, 0)
        for q in (-1, 1):
            out = unit(at(0, 0, q) - at(0, 0, 0))
            # A loop: narrow at the knot, round and full at its end.
            path = [(*(tie + out * d + up * h - ahead * b), high * BOW, deep * BOW) for d, h, b, high, deep in ((0.002, 0.001, 0, 0.0050, 0.0050), (0.019, 0.0070, 0.001, 0.0080, 0.0125), (0.041, 0.0050, 0.003, 0.0090, 0.0155), (0.056, -0.004, 0.005, 0.0055, 0.0090))]
            rings = tube(path, 5, start=np.pi / 2, up=ahead)
            normal = unit(rings - np.array(path)[:, None, :3])
            normal = np.vstack([normal.reshape(-1, 3), [out]])
            grid("lace", rings, hold, caps=(False, True), normal=normal)
            line = [tie + out * d + ahead * a + up * h for d, a, h in ((0.005, 0.008, 0.005), (0.019, 0.020, 0.0045), (0.036, 0.027, -0.010))]
            grid("lace", [[p - out * 0.004 + ahead * 0.004, p + out * 0.004 - ahead * 0.004] for p in line], hold, closed=False, out=np.repeat(line, 2, 0) - up * 0.1, normal=np.repeat([unit(up + 0.4 * out)], 6, 0))
        knot = tube([(*(tie + up * 0.002 - ahead * 0.008), 0.0085, 0.0085), (*(tie + up * 0.003 + ahead * 0.011), 0.0080, 0.0080)], 4, up=up)
        normal = unit(np.vstack([(knot - tie + up * 0.006).reshape(-1, 3), [ahead + up]]))
        grid("lace", knot, hold, caps=(False, True), normal=normal)

    g.both(laces)
