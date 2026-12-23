"""Clothes, arms, hands and curls of the common worker, lofted over his registered paintings.

Points are (x, y, d) in pixels of the 1000 x 1000 orthographic paintings: x to the viewer's right from the
centre line, y down, d towards the viewer. The screaming head and the boots stay from the scan.
Run through paint.py with the 3dpipeline Python.
"""

import numpy as np
from scipy.spatial import cKDTree

MID, UNIT, CROWN = 500.0, 930.0, 18.0


class Sculpt:
    """Vertices with a piece name and `along`, `out`, `side`: the place on their own tube."""

    def __init__(self):
        self.v, self.f, self.part, self.tube = [], [], [], []

    def loft(self, part, rings, caps=(False, False), closed=True, along=None, axis=None):
        rings = np.asarray(rings, float)
        m, n = rings.shape[:2]
        names = [part] * m if isinstance(part, str) else list(part)
        t = np.linspace(0, 1, m) if along is None else np.asarray(along, float)
        turn = np.arange(n) * 2 * np.pi / n
        faces = []
        for j in range(m - 1):
            for i in range(n if closed else n - 1):
                a, b = j * n + i, j * n + (i + 1) % n
                # Short diagonals fold like cloth.
                p = rings.reshape(-1, 3)
                if np.linalg.norm(p[a] - p[b + n]) <= np.linalg.norm(p[b] - p[a + n]):
                    faces += [(a, b, b + n), (a, b + n, a + n)]
                else:
                    faces += [(a, b, a + n), (b, b + n, a + n)]
        verts = rings.reshape(-1, 3).tolist()
        tube = [(t[j], np.cos(u), np.sin(u)) for j in range(m) for u in turn]
        owner = [k for k in names for _ in range(n)]
        for on, row in zip(caps, (0, m - 1)):
            if on:
                c = len(verts)
                verts.append(rings[row].mean(0).tolist())
                tube.append((t[row], 0, 0))
                owner.append(names[row])
                for i in range(n):
                    a, b = row * n + i, row * n + (i + 1) % n
                    faces.append((c, b, a) if row == 0 else (c, a, b))
        faces = np.array(faces)
        p = np.asarray(verts)
        tri = p[faces]
        normal = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
        heart = np.repeat(rings.mean(1), n, 0) if axis is None else np.tile(np.asarray(axis, float), (m * n, 1))
        heart = np.vstack([heart, p[m * n :]])
        # y runs down: an outward face has its cross product inward here.
        if np.einsum("ij,ij->", normal, tri.mean(1) - heart[faces].mean(1)) > 0:
            faces = faces[:, ::-1]
        self.f += (faces + len(self.v)).tolist()
        self.v += verts
        self.part += owner
        self.tube += tube

    def mirror(self, start_v, start_f):
        base = len(self.v)
        self.v += [[-x, y, d] for x, y, d in self.v[start_v:base]]
        self.part += self.part[start_v:base]
        self.tube += self.tube[start_v:base]
        self.f += [[a - start_v + base, c - start_v + base, b - start_v + base] for a, b, c in self.f[start_f:]]


def oval(n, power=2.0, start=0.0):
    t = start + np.arange(n) * 2 * np.pi / n
    s, c = np.sin(t), np.cos(t)
    return np.sign(s) * abs(s) ** (2 / power), np.sign(c) * abs(c) ** (2 / power)


def column(rows, n, power=2.0, start=0.0):
    """Upright tube, bottom to top: y, left, right, half depth, centre depth."""
    s, c = oval(n, power, start)
    return np.array([np.column_stack([(l + r) / 2 + s * (r - l) / 2, np.full(n, float(y)), d + c * h]) for y, l, r, h, d in rows])


def branch(rows, n, start=0.0):
    """Tube along a limb: x, y, d, half width in the picture plane, half depth."""
    rows = np.asarray(rows, float)
    s, c = oval(n, start=start)
    rings = []
    for i, (x, y, d, w, h) in enumerate(rows):
        t = rows[min(i + 1, len(rows) - 1), :3] - rows[max(i - 1, 0), :3]
        t /= np.linalg.norm(t)
        side = np.array([t[1], -t[0], 0.0])
        side /= max(np.linalg.norm(side), 1e-6)
        out = np.cross(side, t)
        out = out if out[2] >= 0 else -out
        rings.append(np.array([x, y, d]) + s[:, None] * side * w + c[:, None] * out * h)
    return np.array(rings)


# y, half width, front, back, half width of the opening
JACKET = [
    (648, 162, 80, -180, 104), (622, 160, 78, -180, 92), (585, 151, 73, -167, 78), (540, 138, 66, -152, 68), (490, 131, 61, -142, 64),
    (435, 130, 62, -135, 64), (380, 138, 58, -130, 66), (335, 150, 44, -124, 64), (305, 148, 30, -117, 60), (282, 130, 18, -109, 58),
    (263, 108, 6, -100, 56), (249, 84, -8, -92, 54),
]


def jacket(g, n=19, rows=JACKET):
    rings = []
    for y, w, front, back, gap in rows:
        a = np.arcsin(min(0.98, (gap / w) ** 1.15))
        t = np.linspace(a, 2 * np.pi - a, n)
        s, c = np.sin(t), np.cos(t)
        mid, half = (front + back) / 2, (front - back) / 2
        x = np.sign(s) * abs(s) ** (2 / 2.35) * w
        # The back hem hangs higher than the two front points.
        drop = np.where(y > 600, (y - 600) / 48 * (-26 * (c < 0.3) * np.clip(0.6 - c, 0, 1)), 0)
        ring = np.column_stack([x, y + drop, mid + np.sign(c) * abs(c) ** (2 / 2.35) * half])
        lip = ring[[0, -1]] + [[-3, 0, -13], [3, 0, -13]]
        rings.append(np.vstack([lip[0], ring, lip[1]]))
    hem = rings[0].copy()
    heart = np.array([0, 0, -57])
    hem[:, [0, 2]] = heart[[0, 2]] + (hem[:, [0, 2]] - heart[[0, 2]]) * 0.9
    neck = rings[-1].copy()
    neck[:, [0, 2]] = [0, -48] + (neck[:, [0, 2]] - [0, -48]) * 0.88
    neck[:, 1] += 12
    g.loft("jacket", [hem, *rings, neck], closed=False, axis=(0, 430, -45))


def shirt(g, n=12):
    rows = [(596, 112, 40, -124), (572, 114, 51, -126), (540, 112, 53, -122), (460, 108, 54, -118), (390, 108, 53, -114), (300, 92, 30, -100), (270, 72, 14, -84)]
    g.loft("shirt", column([(y, -w, w, (f - b) / 2, (f + b) / 2) for y, w, f, b in rows], n, 2.3), (True, True))
    # Neck, hidden behind the chin but not from below.
    g.loft("neck", column([(352, -64, 64, 58, -14), (300, -62, 62, 58, -20), (240, -56, 56, 56, -22)], 10))


def neckline(g, n=14):
    """Turned-down collar, higher at the nape, two points in front."""
    t = np.arange(n) * 2 * np.pi / n
    s, c = np.sin(t), np.cos(t)
    f = np.clip((c + 1) / 2, 0, 1)
    ring = lambda r, front, back, y: np.column_stack([s * r, y, (front + back) / 2 + c * (front - back) / 2])
    top = 236 + 88 * f**1.6
    fall = 258 + 80 * f**1.4 + 30 * np.exp(-(((abs(t - np.pi) - 2.5) / 0.26) ** 2))
    # The points stand apart over the knot of the tie, which closes the collar under the chin.
    open_ = np.exp(-((((t + np.pi) % (2 * np.pi) - np.pi) / 0.22) ** 2))
    top, fall = top + (334 - top) * open_, fall + (346 - fall) * open_
    g.loft("collar", [ring(72, 44, -82, top + 14), ring(76, 50, -92, top), ring(84, 56, -100, (top * 2 + fall) / 3), ring(88, 62, -101, fall), ring(80, 54, -92, fall - 4)], closed=True)


def tie(g):
    knot = [(326, 33, 62, 9), (350, 35, 67, 15), (384, 22, 63, 11)]
    blade = [(380, 20, 60, 8), (440, 29, 60, 8), (510, 38, 65, 7), (556, 44, 76, 7), (612, 50, 84, 7), (658, 5, 82, 4)]
    for rows in (knot, blade):
        g.loft("tie", [np.array([(-w, y, d - 6), (0, y, d + h), (w, y, d - 6), (0, y, d - 9)]) for y, w, d, h in rows], (True, True))


SLEEVE = [
    (-112, 330, -52, 36, 46), (-146, 350, -52, 47, 57), (-176, 377, -50, 56, 65), (-197, 402, -47, 54, 62), (-213, 421, -43, 58, 65),
    (-226, 437, -39, 52, 59), (-238, 451, -35, 57, 63), (-243, 458, -33, 53, 58),
]
CUFF = [(-238, 452, -35, 55, 60), (-251, 469, -31, 69, 75), (-258, 477, -28, 63, 69), (-263, 484, -27, 69, 74), (-275, 499, -22, 67, 71), (-279, 504, -20, 58, 61), (-268, 490, -24, 48, 50)]
FORE = [(-246, 464, -30, 44, 48), (-270, 494, -22, 45, 50), (-291, 522, -13, 42, 47), (-308, 548, -4, 38, 44), (-319, 570, 4, 38, 48)]
PALM = [(-328, 590, 9, 41, 59), (-337, 612, 12, 42, 66), (-343, 632, 12, 36, 64), (-346, 646, 12, 20, 50)]
# Path, then radius.
FINGERS = [
    [(-338, 612, 56), (-358, 642, 72), (-364, 672, 81), (-350, 696, 82), 23],
    [(-342, 620, 23), (-366, 652, 28), (-372, 685, 30), (-354, 712, 27), 24],
    [(-341, 620, -11), (-362, 652, -16), (-367, 682, -19), (-348, 706, -22), 23],
    [(-337, 610, -43), (-354, 637, -54), (-357, 662, -60), (-340, 682, -63), 20.5],
    [(-318, 586, 46), (-304, 603, 72), (-289, 622, 90), (-275, 641, 95), 25],
]


def smooth(points, t):
    p = np.asarray(points, float)
    q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for u in np.asarray(t) * (len(p) - 1):
        i = min(int(u), len(p) - 2)
        u -= i
        a, b, c, d = q[i : i + 4]
        out.append(0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u**2 + (3 * b - a - 3 * c + d) * u**3))
    return np.array(out)


def finger(g, *path, sides=8, thumb=False, joints=(0, 0.3, 0.52, 0.74, 0.9, 1.0), size=(0.98, 0.98, 1.07, 1.0, 0.97, 0.62)):
    *points, r = path
    t = np.array(joints)
    p = smooth(points, t)
    # Back of the finger: away from the palm (towards -x), the thumb's faces up and out.
    # The root sits well inside the palm.
    p[0] -= (p[1] - p[0]) / np.linalg.norm(p[1] - p[0]) * r * 0.5
    away = np.array([-0.2, -0.75, 0.6]) if thumb else np.array([-1.0, -0.2, 0.0])
    u = np.arange(sides) * 2 * np.pi / sides
    rings = []
    for i in range(len(p)):
        d = p[min(i + 1, len(p) - 1)] - p[max(i - 1, 0)]
        d /= np.linalg.norm(d)
        up = away - d * (away @ d)
        up /= np.linalg.norm(up)
        across = np.cross(d, up)
        rings.append(p[i] + r * size[i] * (np.cos(u)[:, None] * up * 0.95 + np.sin(u)[:, None] * across))
    end = p[-1] + (p[-1] - p[-2]) / np.linalg.norm(p[-1] - p[-2]) * r * 0.36
    rings.append(np.tile(end, (sides, 1)) + (rings[-1] - p[-1]) * 0.45)
    g.loft("finger", rings, (True, True), along=[*t, 1.08])


def arms(g):
    g.loft("sleeve", ripple(branch(SLEEVE, 12), 1.0), (True, False))
    g.loft("cuff", branch(CUFF, 12))
    hand = branch(PALM, 10)
    fore = branch(FORE, 10)
    g.loft(["fore"] * len(FORE) + ["palm"] * len(PALM), [*fore, *hand], (False, True))
    for i, path in enumerate(FINGERS):
        finger(g, *path, thumb=i == 4)
    # Boot shaft under the hem.
    g.loft("boot", column([(934, -208, -66, 74, -52), (900, -202, -68, 72, -52), (862, -184, -84, 52, -50)], 10))
    # The armhole is a torn sleeve stump of the jacket: it closes the shoulder and hides the joint.
    stump = np.array([(-104, 322, -52, 50, 62), (-136, 342, -52, 61, 71), (-160, 361, -51, 65, 74), (-156, 358, -51, 57, 66)], float)
    ring = branch(stump, 14)
    axis = np.array([-0.72, 0.69, 0])
    ring[2] += axis * np.array([12, -5, 9, -9, 14, 0, 11, -8, 6, -4, 13, -6, 10, -8])[:, None]
    g.loft("stump", ring, (True, False))


def ripple(rings, size):
    """Break up the rings so folds run slantwise."""
    rings = np.array(rings)
    for j, ring in enumerate(rings):
        u = np.arange(len(ring)) * 2 * np.pi / len(ring)
        centre = ring.mean(0)
        k = 1 + size * (0.035 * np.sin(2 * u + j * 1.7) + 0.02 * np.sin(3 * u - j * 2.3))
        rings[j] = centre + (ring - centre) * k[:, None]
    return rings


LEG = [
    (886, -190, -80, 58, -52), (911, -208, -60, 80, -52), (876, -211, -57, 85, -52), (854, -208, -54, 86, -50), (836, -200, -55, 80, -49),
    (812, -200, -50, 85, -46), (788, -189, -51, 82, -40), (766, -184, -45, 89, -33), (744, -177, -42, 93, -30),
    (720, -167, -34, 92, -33), (692, -154, -18, 90, -38), (660, -142, -6, 90, -42), (628, -132, -2, 88, -44), (596, -120, -2, 82, -45),
]


def trousers(g, n=14):
    start = len(g.v), len(g.f)
    rings = ripple(column(LEG, n, 2.15), 0.7)
    # Loose cloth: the folds climb around the shin instead of lying in level hoops.
    for ring, (y, *_) in zip(rings[2:], LEG[2:]):
        u = np.arange(n) * 2 * np.pi / n
        ring[:, 1] += np.clip((y - 690) / 90, 0, 1) * 11 * np.sin(u * 2 + y * 0.021) * np.clip((890 - y) / 40, 0, 1)
    g.loft("leg", rings, (False, True))
    g.mirror(*start)
    seat = [(700, -34, 34, 44, -46), (684, -86, 86, 78, -46), (652, -128, 128, 92, -45), (622, -128, 128, 91, -45), (606, -126, 126, 96, -42), (574, -122, 122, 95, -40)]
    g.loft(["seat"] * 4 + ["belt"] * 2, column(seat, 16, 2.3), (True, False))


def curls(g, scalp, sides=5, tiers=None):
    """Locks that lie on the scanned hair and lift their tips. `scalp`: points and outward normals in this space."""
    tree = cKDTree(scalp[0])
    whorl = np.array([14.0, 30.0, -38.0])
    tiers = tiers or [(7, 8, 124, 25, 0.2), (9, 88, 128, 25, 0.55)]
    jobs = [(count, k, begin, length, width, 2 * np.pi * (k + phase) / count + 0.17 * np.sin(k * 2.4), None) for count, begin, length, width, phase in tiers for k in range(count)]
    # The scan has a torn loop at the right temple. Two locks fall over it.
    jobs += [(2, 3, 0, 124, 24, 0, ((-58, 44, 66), (-0.9, 0.6, 0.15))), (2, 5, 0, 104, 25, 0, ((-80, 70, 88), (-0.7, 0.9, -0.35))), (2, 2, 0, 128, 24, 0, ((-70, 46, 22), (-0.8, 0.7, 0.3)))]
    for count, k, begin, length, width, angle, seat in jobs:
        start = begin + 13 * np.sin(k * 2.9 + 0.7)
        reach = length * (1 + 0.13 * np.sin(k * 3.7 + begin))
        # Walk over the skull. Every step falls back onto the hair.
        p, heading = whorl.copy(), np.array([np.sin(angle), 0.12, np.cos(angle)])
        if seat:
            p, heading = np.array(seat[0], float), np.array(seat[1], float)
        steps, at, normals = 24, [], []
        for i in range(steps + 1):
            _, near = tree.query(p, k=400)
            q, m = scalp[0][near].mean(0), scalp[1][near].mean(0)
            m /= np.linalg.norm(m)
            at.append(q)
            normals.append(m)
            bend = np.cross(heading, m) * (0.085 if begin < 50 or k % 3 else -0.07)
            heading = heading + bend - m * ((heading + bend) @ m)
            heading /= np.linalg.norm(heading)
            p = q + heading * (begin + reach) / steps
        at, normals = np.array(at), np.array(normals)
        for _ in range(3):
            at[1:-1] = (at[:-2] + 2 * at[1:-1] + at[2:]) / 4
            normals[1:-1] = (normals[:-2] + 2 * normals[1:-1] + normals[2:]) / 4
        # The parting over the brow stays open.
        tip = at[-1]
        if tip[1] > 150 and tip[2] > 40 and abs(tip[0]) < 105:
            continue
        begin_at = max(0.0, start)
        first, last = begin_at / (begin + reach), min(1.0, (begin_at + reach) / (begin + reach))
        place = first + np.array([0, 0.2, 0.42, 0.64, 0.82, 0.94, 1.0]) * (last - first)
        rings, size = [], width * np.array([0.1, 0.74, 1.04, 0.92, 0.62, 0.3, 0.02])
        lift = np.array([-20, 6, 13, 12, 15, 26, 40])
        # Tips curl to one side, neighbours not all the same way.
        hook = np.array([0, 0, 0, 0.05, 0.22, 0.6, 1.0]) * width * (0.9 if k % 3 else -0.8)
        u = np.arange(sides) * 2 * np.pi / sides
        spots = [np.array([np.interp(w * steps, np.arange(steps + 1), a[:, i]) for i in range(3)]) for w in place for a in (at,)]
        ups = [np.array([np.interp(w * steps, np.arange(steps + 1), normals[:, i]) for i in range(3)]) for w in place]
        for i in range(7):
            d = spots[min(i + 1, 6)] - spots[max(i - 1, 0)]
            d /= np.linalg.norm(d)
            up = ups[i] - d * (ups[i] @ d)
            up /= np.linalg.norm(up)
            across = np.cross(d, up)
            rings.append(spots[i] + up * lift[i] + across * hook[i] + size[i] * (np.cos(u)[:, None] * up * 0.74 + np.sin(u)[:, None] * across))
        g.loft("curl", rings, (False, True))


def spikes(g, scalp, spots):
    """One cone per lock: x, y, d of its root on the hair and where its tip points."""
    tree = cKDTree(scalp[0])
    for *spot, dx, dy, dd, size in spots:
        _, near = tree.query(spot, k=200)
        root = scalp[0][near].mean(0)
        way = np.array([dx, dy, dd], float)
        d = way / np.linalg.norm(way)
        up = scalp[1][near].mean(0)
        up -= d * (up @ d)
        up /= np.linalg.norm(up)
        across = np.cross(d, up)
        u = np.arange(3) * 2 * np.pi / 3
        ring = root - d * size * 0.4 + size * (np.cos(u)[:, None] * up * 0.55 + np.sin(u)[:, None] * across)
        tip = np.tile(root + way + up * 12, (3, 1))
        g.loft("curl", [ring, tip])


TUFTS = [
    (-60, 40, 60, -55, -14, 45, 30), (70, 45, 50, 60, -4, 30, 30), (110, 90, 40, 58, 26, 14, 30), (-112, 80, 40, -64, 14, 18, 32),
    (122, 140, -30, 48, 44, -8, 32), (-70, 45, -80, -44, 14, -48, 34),
    (-60, 130, -140, -24, 58, -30, 36), (0, 150, -150, 6, 62, -26, 36),
]


def coarse(g, lod, scalp):
    """Distant tiers: closed volumes with the near figure's outline."""
    far = lod == 2
    pick = lambda rows, keep: [rows[i] for i in keep]
    start = len(g.v), len(g.f)
    n = 3 if far else 5
    g.loft("leg", column(pick(LEG, [2, 8, 13] if far else [1, 4, 8, 13]), n, 2.2, np.pi / n))
    n = 4 if far else 5
    foot = lambda y, back, front, w, cx: np.column_stack([cx + oval(n, 2.6, np.pi / n)[0] * w, np.full(n, float(y)), (front + back) / 2 + oval(n, 2.6, np.pi / n)[1] * (front - back) / 2])
    sole, instep, shaft = foot(965, -112, 156, 72, -160), foot(905, -110, 128, 70, -158), foot(862, -116, 24, 56, -136)
    g.loft("boot", [sole, shaft] if far else [sole, instep, shaft])
    n = 3 if far else 4
    arm = [(-120, 332, -52, 60, 72), (-197, 402, -47, 60, 68), (-262, 484, -27, 70, 76)]
    # Closed at the elbow: a bent arm showed the hollow sleeve.
    g.loft("sleeve", branch(arm[:: 2 if far else 1], n, np.pi / n), (False, True))
    hand = [(-250, 468, -29, 42, 48), (-317, 570, 4, 38, 48), (-346, 632, 14, 42, 74), (-352, 706, 22, 24, 62)]
    if far:
        hand = hand[1:]
        hand[0] = (-262, 484, -25, 46, 52)
    g.loft(["palm", "palm", "finger"] if far else ["fore", "palm", "palm", "finger"], branch(hand, n, np.pi / n), (False, True))
    if not far:
        thumb = branch([(-312, 580, 44, 24, 24), (-268, 652, 100, 8, 8)], 3)
        thumb[1] = thumb[1].mean(0)
        g.loft("finger", thumb)
    g.mirror(*start)
    chest = [(646, 160, 64, -170), (440, 134, 64, -138), (318, 162, 44, -122), (250, 84, 0, -92)]
    if far:
        chest = pick(chest, [0, 2, 3])
    g.loft("jacket", column([(y, -w, w, (f - b) / 2, (f + b) / 2) for y, w, f, b in chest], 5 if far else 7, 2.4, np.pi if far else 0), (False, True))
    spikes(g, scalp, TUFTS[::3] if far else TUFTS)


def sculpt(lod, scalp):
    g = Sculpt()
    if lod:
        coarse(g, lod, scalp)
    else:
        start = len(g.v), len(g.f)
        arms(g)
        g.mirror(*start)
        trousers(g)
        shirt(g)
        neckline(g)
        tie(g)
        jacket(g)
        curls(g, scalp)
    v, f = np.array(g.v), np.array(g.f)
    # The exporter scales by standing height: no curl may rise above the scan's own crown.
    high = v[:, 1] < 60
    if lod or v[:, 1].min() < CROWN:
        v[high, 1] = 60 - (60 - v[high, 1]) * (60 - CROWN) / (60 - v[:, 1].min())
    tri = v[f]
    solid = np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1) > 1e-3
    return v, f[solid], np.array(g.part), np.array(g.tube)


def to_pixels(scan):
    return scan * [UNIT, -UNIT, UNIT] + [0, MID, 0]


def to_scan(pixels):
    return (pixels - [0, MID, 0]) / [UNIT, -UNIT, UNIT]
