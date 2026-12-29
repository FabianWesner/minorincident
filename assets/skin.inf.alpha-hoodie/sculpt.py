"""Low-poly body of the hooded girl, lofted over her front painting (paint/front.webp).

Points are (x, y, d) in pixels of that 1024 x 1536 painting: x to the viewer's right, y down,
d towards the viewer. Tracing the silhouette here lets paint.py project the painting straight on.
Run through paint.py with the 3dpipeline Python.
"""

import numpy as np
from scipy.interpolate import PchipInterpolator

MID, SOLE, TALL = 510.0, 1485.0, 1470.0
TOP = 14.2
# Loft sides of the body, a limb, a finger and a lock.
SIDES = (14, 12, 6, 5)


class Sculpt:
    """Every vertex has two places: where the painting shows it, and its final `shape`."""

    def __init__(self):
        self.round, self.limb, self.finger, self.lock_sides = SIDES
        self.v, self.f, self.part, self.shape = [], [], [], []

    def loft(self, part, rings, caps=(True, True), closed=True, shape=None):
        """Join equal point rows into an outward-facing skin. `part` may name each row."""
        rings = np.asarray(rings, float)
        shape = rings if shape is None else np.asarray(shape, float)
        m, n = rings.shape[:2]
        owner = [part] * m if isinstance(part, str) else part
        faces = []
        for j in range(m - 1):
            for i in range(n if closed else n - 1):
                a, b = j * n + i, j * n + (i + 1) % n
                faces += [(a, b, b + n), (a, b + n, a + n)]
        verts, final = rings.reshape(-1, 3).tolist(), shape.reshape(-1, 3).tolist()
        names = [k for k in owner for _ in range(n)]
        for on, row in zip(caps, (0, m - 1)):
            if on:
                verts.append(rings[row].mean(0).tolist())
                final.append(shape[row].mean(0).tolist())
                names.append(owner[row])
                for i in range(n):
                    a, b = row * n + i, row * n + (i + 1) % n
                    faces.append((len(verts) - 1, b, a) if row == 0 else (len(verts) - 1, a, b))
        faces = np.array(faces)
        tri = np.asarray(verts)[faces] - np.mean(verts, 0)
        # The painting's y runs down, so an outward shell has a negative volume here.
        if np.einsum("ij,ij->", tri[:, 0], np.cross(tri[:, 1], tri[:, 2])) > 0:
            faces = faces[:, ::-1]
        self.f.extend((faces + len(self.v)).tolist())
        self.v += verts
        self.shape += final
        self.part += names

    def mirror(self, start_v, start_f):
        """Repeat everything added since the marks on the other side."""
        base = len(self.v)
        for rows in (self.v, self.shape):
            rows += [[2 * MID - x, y, d] for x, y, d in rows[start_v:base]]
        self.part += self.part[start_v:base]
        self.f += [[a - start_v + base, c - start_v + base, b - start_v + base] for a, b, c in self.f[start_f:]]


def spline(points, steps):
    """Catmull-Rom through rows of numbers."""
    p = np.asarray(points, float)
    q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for t in np.linspace(0, len(p) - 1, steps):
        i = min(int(t), len(p) - 2)
        u = t - i
        a, b, c, d = q[i : i + 4]
        out.append(0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u**2 + (3 * b - a - 3 * c + d) * u**3))
    return np.array(out)


def oval(n, power=2.0, start=0.0):
    t = start + np.arange(n) * 2 * np.pi / n
    s, c = np.sin(t), np.cos(t)
    k = 2 / power
    return np.sign(s) * abs(s) ** k, np.sign(c) * abs(c) ** k


def column(rows, n, power=2.0, start=0.0):
    """Upright tube. Rows run bottom to top: y, left, right, half depth, centre depth."""
    s, c = oval(n, power, start)
    return [
        np.column_stack([(l + r) / 2 + s * (r - l) / 2, np.full(n, y), d + c * h]) for y, l, r, h, d in rows
    ]


def branch(rows, n, start=0.0):
    """Tube along a limb in the picture plane: x, y, d, half width, half depth."""
    rows = np.asarray(rows, float)
    s, c = oval(n, start=start)
    rings = []
    for i, (x, y, d, w, h) in enumerate(rows):
        t = rows[min(i + 1, len(rows) - 1), :3] - rows[max(i - 1, 0), :3]
        t /= np.linalg.norm(t)
        side = np.array([t[1], -t[0], 0.0])
        side = side / max(np.linalg.norm(side), 1e-6)
        out = np.cross(side, t)
        out = out if out[2] >= 0 else -out
        # Keep front, right, back, left seen along a climbing limb.
        rings.append(np.array([x, y, d]) + s[:, None] * side * w * -1 + c[:, None] * out * h)
    return rings


def legs(g):
    rows = np.array([
        (1292, 349, 394, 24, -8), (1262, 347, 396, 25, -8), (1212, 345, 405, 29, -8), (1170, 342, 416, 36, -10),
        (1130, 339, 429, 43, -12), (1100, 341, 433, 45, -11), (1062, 352, 436, 43, -3), (1032, 366, 445, 46, 6),
        (1002, 371, 452, 49, 8), (965, 372, 456, 50, 5), (905, 369, 472, 56, 3), (850, 367, 487, 61, 2), (800, 372, 498, 62, 0),
    ], float)
    # Fill the ankle, the calf and the notch the painting has above it.
    full = rows.copy()
    full[:, 1] -= [3, 3, 5, 6, 5, 6, 10, 15, 13, 9, 4, 1, 0]
    full[:, 2] += [4, 4, 7, 7, 6, 6, 9, 8, 5, 4, 2, 0, 0]
    full[:, 3] *= [1.05, 1.06, 1.14, 1.14, 1.08, 1.06, 1.1, 1.08, 1.05, 1.04, 1.02, 1, 1]
    # A bent ankle must not come through the tongue.
    full[:3, 3] *= [0.66, 0.68, 0.84]
    full[:3, 4] -= [5, 5, 2]
    g.loft("leg", column(rows, g.limb), (False, False), shape=column(full, g.limb))


def foot(n, half_w, back, front, y, lift=None, start=0.0):
    """Footprint ring. The heel narrows and sits closer to the other shoe."""
    s, c = oval(n, 2.7, start)
    mid, half = (front + back) / 2, (front - back) / 2
    d = mid + c * half
    along = np.clip((d + 60) / 165, 0, 1)
    x = 374 - 14 * along + s * half_w * (0.86 + 0.14 * along)
    ys = np.full(n, float(y))
    if lift is not None:
        ys += lift(c)
    return np.column_stack([x, ys, d])


def shoes(g):
    n = 16
    sole = [(48, -55, 98, 1485), (56, -63, 106, 1477), (58, -65, 108, 1468), (58, -65, 108, 1440), (55, -62, 105, 1428), (46, -52, 94, 1427)]
    upper = [
        (54, -58, 98, 1434), (54, -58, 92, 1419), (52, -57, 79, 1406), (50, -55, 62, 1394), (47.5, -53, 48, 1376),
        (45, -50, 37, 1346), (46, -48, 31, 1312), (48, -48, 30, 1284), (45, -45, 29, 1268), (36, -38, 22, 1268), (31, -34, 16, 1286),
    ]
    g.loft("shoe", [foot(n, *row) for row in sole], (True, False))
    collar = lambda c: -7 * np.maximum(c, 0) + 5 * (1 - abs(c))
    g.loft("shoe", [foot(n, *row, collar if row[3] < 1290 else None) for row in upper], (False, False))


def shorts(g):
    belt = [(836, 462, 558, 44, 0), (814, 380, 640, 66, 0), (780, 370, 650, 71, 0), (738, 380, 640, 68, 0)]
    g.loft("belt", column(belt, g.round, 2.4), (True, False))
    start = len(g.v), len(g.f)
    s, c = oval(g.limb, 2.05)
    # A torn hem hangs in uneven points.
    torn = np.array([0, 15, 3, 18, -3, 11, 4, 15, -2, 17, 1, 10])

    def cuff(cx, cy, w, h, slope, hem=0):
        x = cx + s * w
        return np.column_stack([x, cy + (x - cx) * slope + hem, c * h])

    g.loft("shorts", [cuff(429, 846, 60.5, 60, 0.08), cuff(429, 856, 63.5, 63, 0.08, torn), cuff(434, 822, 64, 64, 0.05), cuff(446, 784, 57, 61, 0)], (False, False))
    strips = [
        [(373, 856, 27, 6, 3), (369, 870, 29, 4, 2.5), (372, 886, 28, 1, 1)],
        [(367, 854, 5, 7, 3), (364, 867, 5, 4, 2.5), (364, 879, 8, 1, 1)],
        [(369, 856, -20, 7, 3), (366, 872, -23, 4, 2.5), (370, 892, -21, 1, 1)],
        [(383, 860, 45, 6, 3), (381, 871, 48, 4, 2), (384, 881, 48, 1, 1)],
    ]
    for row in strips:
        g.loft("shorts", branch(row[::-1], 3), (False, False))
    return start


def torso(g):
    rows = [
        (767, 372, 648, 66, 0), (758, 360, 660, 75, 0), (746, 361, 659, 75, 0), (732, 370, 650, 69, 0), (690, 396, 624, 60, 0),
        (640, 416, 604, 53, 0), (590, 424, 596, 52, 2), (545, 424, 596, 57, 4), (505, 424, 596, 57, 2), (472, 420, 600, 50, -4),
        (448, 438, 582, 42, -8), (428, 462, 560, 36, -10),
    ]
    g.loft("tee", column(rows, g.round, 2.2), (True, True))
    neck = [(470, 466, 556, 34, -6), (430, 468, 556, 33, -7), (405, 474, 550, 32, -7), (380, 475, 548, 32, -6), (345, 476, 548, 34, -4)]
    g.loft("neck", column(neck, g.limb), (False, False))


def jacket(g):
    n = 17
    # y, half width, front depth, opening half width, left and right.
    rows = [
        (744, 139, 80, 58, 63), (738, 141, 83, 58, 63), (706, 141, 82, 54, 60), (697, 137, 80, 52, 58), (655, 121, 73, 45, 52),
        (600, 108, 69, 40, 48), (548, 109, 71, 38, 48), (505, 113, 70, 41, 53), (474, 126, 60, 60, 66), (452, 134, 46, 78, 80), (436, 104, 40, 70, 70),
    ]
    outer = []
    for y, w, h, left, right in rows:
        a, b = np.arcsin(right / w), 2 * np.pi - np.arcsin(left / w)
        t = np.linspace(a, b, n)
        s, c = np.sin(t), np.cos(t)
        k = 2 / 2.3
        dip = 4 * np.maximum(c, 0) if y > 735 else 0
        ring = np.column_stack([MID + np.sign(s) * abs(s) ** k * w, np.full(n, float(y)) + dip, np.sign(c) * abs(c) ** k * (h + 5) - 2])
        # Turned-in zip edge.
        lip = ring[[0, -1]] + [[-1, 0, -11], [1, 0, -11]]
        ring = np.vstack([lip[0], ring, lip[1]])
        outer.append(ring)
    hem = outer[0].copy()
    hem[:, 0] = MID + (hem[:, 0] - MID) * 0.93
    hem[:, 2] *= 0.86
    outer.insert(0, hem)
    g.loft("jacket", outer, (False, False), closed=False)


def hood_path():
    # Inner edge, crest, slope, outer roll and underside from the zip to the nape.
    half = [
        [(476, 496, 64), (472, 492, 71), (468, 493, 72), (464, 497, 70), (468, 502, 64)],
        [(466, 462, 58), (456, 455, 70), (436, 462, 72), (416, 470, 64), (430, 480, 54)],
        [(452, 426, 38), (438, 408, 47), (412, 424, 50), (384, 446, 40), (394, 460, 28)],
        [(458, 402, 4), (438, 383, 6), (402, 402, 4), (367, 438, -4), (376, 456, -10)],
        [(474, 388, -28), (456, 375, -38), (420, 396, -58), (392, 450, -80), (408, 478, -64)],
        [(510, 384, -40), (510, 371, -56), (510, 410, -92), (510, 502, -110), (510, 526, -76)],
    ]
    other = [[(2 * MID - x, y, d) for x, y, d in row] for row in half[-2::-1]]
    return np.array(half + other, float)


def hood(g):
    path = hood_path()
    rows = np.stack([spline(path[:, i], 19) for i in range(5)], 1)
    # Round the profile once.
    rows = np.stack([rows, (rows * 9 + np.roll(rows, -1, 1) * 9 - np.roll(rows, 1, 1) - np.roll(rows, -2, 1)) / 16], 2).reshape(19, 10, 3)
    g.loft("hood", rows[:, ::-1])


def resting(g, x, y):
    """Front of the clothes at a painting pixel."""
    tri = np.array(g.v)[np.array(g.f)]
    a, u, w = tri[:, 0], tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]
    det = u[:, 0] * w[:, 1] - u[:, 1] * w[:, 0]
    det = np.where(abs(det) < 1e-6, np.inf, det)
    s = ((x - a[:, 0]) * w[:, 1] - (y - a[:, 1]) * w[:, 0]) / det
    t = (u[:, 0] * (y - a[:, 1]) - u[:, 1] * (x - a[:, 0])) / det
    on = (s >= 0) & (t >= 0) & (s + t <= 1) & np.isfinite(det)
    return (a[:, 2] + s * u[:, 2] + t * w[:, 2])[on].max()


def trinkets(g):
    """Choker, the chain slung from it and the hood's two cords."""
    turn = np.radians(np.linspace(-118, 118, 10))
    ring = np.column_stack([512 + np.sin(turn) * 48, 432 + 16 * np.cos(turn), -7 + np.cos(turn) * 38])
    hung = lambda path, r: [(x, y, resting(g, x, y) + r * 0.7, r, r) for x, y in path]
    # The front half lies on the collarbones.
    for p in ring[2:-2]:
        p[2] = max(p[2], resting(g, p[0], p[1]) + 3.5)
    chain = hung(spline([(512, 449), (507, 492), (493, 534), (468, 566), (436, 588)], 8), 5.5)
    cords = [
        hung([(473, 497), (464, 524), (462, 556), (456, 590)], 4.5) + hung([(454, 606)], 6),
        hung([(549, 497), (558, 522), (560, 548), (566, 572)], 4.5) + hung([(567, 586)], 6),
    ]
    g.loft("choker", branch([(*p, 5, 5) for p in ring], 3), (False, False))
    g.loft("chain", branch(chain, 3), (False, True))
    for cord in cords:
        g.loft("cord", branch(cord, 3), (False, True))


SLEEVE = [
    (412, 506, -4, 58, 48), (378, 520, -4, 60, 52), (346, 552, -3, 55, 50), (318, 581, -2, 49, 47), (303, 595, -2, 42, 42), (291, 606, -2, 45, 44),
    (287, 610, -2, 49, 48), (276, 623, -1, 48, 47), (272, 628, -1, 44, 43), (269, 632, -1, 46, 45), (262, 641, 0, 42, 41), (264, 638, 0, 31, 30),
]
FORE = [(282, 616, -1, 30, 28), (260, 641, 0, 28, 26), (226, 675, 2, 22, 21), (200, 703, 3, 17, 16), (184, 722, 4, 17.5, 15)]
PALM = [(186, 719, 4, 17.5, 15), (177, 738, 4, 22, 13.5), (168, 756, 3, 30, 14), (156, 774, 1, 31, 13), (147, 788, -1, 24, 9)]
FINGERS = [
    [(160, 780, 1, 11, 9), (145, 814, 5, 8.6, 8), (146, 838, -4, 8, 7), (146, 860, -16, 4, 4)],
    [(144, 777, 1, 11, 9), (121, 811, 6, 9, 8), (114, 838, -4, 8, 7), (109, 862, -17, 4, 4)],
    [(131, 773, 0, 10, 9), (105, 807, 5, 8, 7.5), (96, 830, -4, 7.5, 7), (89, 846, -16, 4, 4)],
    [(126, 772, -2, 8, 8), (104, 790, 2, 6.8, 6.5), (95, 805, -5, 6, 6), (86, 819, -14, 3, 3)],
    [(186, 762, 4, 15, 12), (201, 790, 10, 10.5, 10), (207, 811, 8, 9.5, 8.5), (213, 827, 0, 5, 5)],
]


def palm(rows, n):
    """Step across the palm rather than along the forearm's axis."""
    s, c = oval(n)
    return [np.column_stack([x + s * w * 0.96, y + s * w * (0.62 - 0.012 * (y - 719)), d + c * h]) for x, y, d, w, h in rows]


def arms(g):
    g.loft("sleeve", branch(SLEEVE[::-1], g.limb), (False, False))
    # Forearm and hand are one skin.
    hand, fore = palm(PALM, g.limb), branch(FORE[::-1], g.limb)
    rings = hand[:0:-1] + [(hand[0] + fore[0]) / 2] + fore[1:]
    thick = [np.mean(r, 0) + (r - np.mean(r, 0)) * [1, 1, k] for r, k in zip(rings, [1.25, 1.3, 1.25, 1.15] + [1] * 5)]
    g.loft(["hand"] * 4 + ["arm"] * 5, rings, (True, False), shape=thick)
    for row in FINGERS:
        row = np.array(row, float)
        # Short, chubby and curled around the palm.
        short = row.copy()
        short[:, :2] = row[0, :2] + (row[:, :2] - row[0, :2]) * [[0], [0.74], [0.8], [0.74]]
        short[0, :2] -= (row[1, :2] - row[0, :2]) * 0.3
        short[:, 2] += [0, 1, -7, -20]
        short[:, 3:] *= [[1.22], [1.34], [1.36], [1.7]]
        # A last small ring rounds the tip.
        for r in (row, short):
            r[-1, :3] = r[-2, :3] + (r[-1, :3] - r[-2, :3]) * 0.8
        tips = [np.vstack([r, np.append(r[-1, :3] + (r[-1, :3] - r[-2, :3]) * 0.32, r[-1, 3:] * 0.5)]) for r in (row, short)]
        g.loft("hand", branch(tips[0][::-1], g.finger), (True, False), shape=branch(tips[1][::-1], g.finger))


FACE = np.array([
    # y, half width, front depth
    (200, 80, 66), (235, 82, 76), (262, 83, 79), (295, 81, 79), (320, 76, 78), (340, 67, 75), (356, 57, 71), (371, 44, 64), (383, 29, 55), (392, 12, 42),
], float)
FACE_X, FACE_D = 517.0, -10.0


def face_front(x, y):
    """Sculpted front of the skull at a painting pixel."""
    w, b = np.interp(y, FACE[:, 0], FACE[:, 1]), np.interp(y, FACE[:, 0], FACE[:, 2])
    u = x - FACE_X
    d = FACE_D + b * np.sqrt(np.clip(1 - (abs(u) / w) ** 2.3, 0, 1))
    bump = lambda cx, cy, sx, sy: np.exp(-(((abs(u) - cx) / sx) ** 2) - ((y - cy) / sy) ** 2)
    d += 23 * bump(0, 317, 12, 9) + 8 * bump(0, 300, 8, 16)
    d -= 10 * bump(41, 294, 24, 14)
    d += 5 * bump(36, 268, 28, 9) + 5 * bump(50, 324, 18, 14)
    d += 5 * bump(0, 384, 20, 9)
    rim = np.hypot((x - 514) / 34, (y - 352) / 18)
    return d + 4 * np.exp(-(((rim - 1.1) / 0.3) ** 2)) - 9 * np.exp(-((rim / 0.72) ** 4))


def visage(ys, angles):
    """Rows of the face from brow to chin, turned in under the jaw."""
    angles = np.radians(angles)
    rows = []
    for y in ys:
        w = np.interp(y, FACE[:, 0], FACE[:, 1])
        s = np.sin(angles)
        x = FACE_X + np.sign(s) * abs(s) ** (2 / 2.3) * w
        d = face_front(x, y)
        behind = np.cos(angles) < 0
        d[behind] = FACE_D + np.cos(angles[behind]) * 60
        rows.append(np.column_stack([x, np.full(len(x), y), d]))
    return rows


def head(g):
    angles = np.array([-108, -82, -60, -45, -33, -23, -14, -6, 0, 6, 14, 23, 33, 45, 60, 82, 108])
    rows = visage([200, 228, 252, 268, 281, 293, 305, 316, 326, 336, 345, 354, 363, 371, 380, 388], angles)
    rows.append(np.column_stack([FACE_X + np.sin(np.radians(angles)) * 10, np.full(17, 391.0), np.full(17, 34.0)]))
    under = rows[-1].copy()
    under[:, 1], under[:, 2] = 384, 0
    rows.append(under)
    g.loft("face", rows[::-1], (False, False), closed=False)
    for x in (432, 602):
        s, c = oval(7)
        g.loft("face", [np.column_stack([x + s * r * 13, 313 + c * r * 18 - 1, np.full(7, d)]) for r, d in ((1, -26), (1, -12), (0.75, -5))], (False, True))


LOCKS = [
    # Parted fringe
    [(513, 196, 74, 5), (490, 182, 80, 14), (455, 204, 82, 23), (430, 245, 74, 21), (411, 287, 64, 14), (402, 316, 58, 1)],
    [(518, 196, 74, 5), (545, 180, 80, 14), (580, 205, 80, 23), (605, 248, 70, 22), (630, 288, 58, 17), (654, 316, 48, 11), (650, 348, 42, 1)],
    [(511, 194, 80, 5), (482, 204, 87, 15), (463, 236, 88, 15), (450, 264, 82, 12), (430, 292, 74, 9), (412, 322, 66, 1)],
    [(518, 194, 80, 5), (546, 200, 87, 14), (566, 226, 88, 16), (580, 264, 82, 14), (604, 296, 70, 11), (630, 312, 58, 1)],
    [(511, 200, 82, 4), (492, 209, 90, 6), (485, 232, 92, 4), (495, 260, 90, 1)],
    [(519, 200, 82, 5), (536, 192, 91, 8), (551, 206, 94, 8), (551, 232, 94, 6), (534, 261, 91, 1)],
    # Bob
    [(445, 185, 56, 10), (412, 236, 48, 22), (377, 268, 38, 20), (357, 301, 32, 14), (366, 338, 28, 10), (396, 364, 28, 1)],
    [(432, 226, 56, 12), (400, 272, 50, 21), (386, 312, 40, 18), (402, 352, 34, 11), (434, 374, 34, 1)],
    [(424, 262, 50, 14), (412, 312, 44, 17), (428, 347, 38, 10), (467, 369, 34, 1)],
    [(592, 186, 54, 14), (622, 232, 42, 18), (638, 266, 34, 9), (654, 270, 32, 4), (661, 262, 32, 1)],
    [(608, 242, 52, 16), (640, 284, 42, 17), (661, 314, 34, 10), (643, 351, 34, 1)],
    [(604, 278, 50, 17), (626, 320, 42, 15), (633, 350, 36, 9), (604, 373, 34, 1)],
    [(600, 300, 14, 18), (606, 340, 14, 13), (571, 370, 22, 1)],
    [(420, 262, 0, 26), (400, 322, -6, 24), (418, 356, -8, 12), (440, 372, -8, 1)],
    # Nape
    [(424, 250, -62, 30), (412, 316, -66, 26), (430, 372, -60, 2)],
    [(462, 250, -94, 32), (456, 320, -98, 27), (470, 380, -88, 2)],
    [(510, 250, -104, 34), (512, 326, -108, 29), (506, 386, -96, 2)],
    [(560, 250, -94, 32), (566, 320, -98, 27), (556, 380, -88, 2)],
    [(600, 250, -60, 30), (614, 316, -62, 26), (602, 370, -56, 2)],
    # Ponytail
    [(562, 120, -52, 22), (542, 80, -62, 31), (482, 53, -70, 25), (416, 44, -74, 15), (371, 62, -74, 11), (348, 94, -72, 6), (358, 111, -70, 1)],
    [(534, 122, -48, 18), (492, 96, -58, 24), (440, 92, -66, 25), (396, 118, -74, 23), (350, 169, -82, 17), (300, 190, -86, 13), (265, 214, -86, 10), (262, 246, -84, 6), (283, 270, -82, 1)],
    [(510, 124, -54, 16), (450, 118, -68, 24), (402, 150, -82, 28), (372, 204, -92, 26), (340, 246, -96, 19), (308, 276, -96, 14), (303, 310, -92, 10), (324, 331, -88, 5), (340, 324, -86, 1)],
    [(480, 108, -80, 20), (430, 84, -92, 22), (386, 112, -100, 18), (340, 146, -106, 12), (296, 153, -106, 9), (285, 188, -102, 6), (300, 219, -100, 3), (323, 224, -98, 1)],
    [(556, 122, -66, 20), (590, 130, -78, 17), (615, 154, -84, 12), (640, 164, -84, 6), (655, 150, -82, 4), (651, 135, -80, 1)],
    [(578, 130, -84, 28), (620, 178, -98, 24), (636, 214, -98, 12), (634, 234, -96, 1)],
    [(572, 84, -66, 6), (590, 58, -66, 6), (589, 34, -66, 5), (570, 24, -66, 4), (554, 34, -66, 3), (552, 51, -66, 1)],
    [(534, 72, -70, 7), (518, 42, -72, 6), (495, 20, -72, 5), (471, 22, -72, 4), (455, 36, -72, 1)],
    [(480, 134, -90, 32), (416, 180, -110, 42), (388, 240, -116, 38), (364, 298, -110, 22), (366, 332, -104, 2)],
    [(540, 110, -100, 40), (520, 150, -128, 44), (470, 220, -138, 40), (430, 290, -134, 26), (420, 340, -128, 2)],
]


def scalp(rows, n, tuck=0):
    rings = []
    for y, w, h in rows[::-1]:
        s, c = oval(n)
        x, d = 513 + s * w, -22 + c * h
        if y > 195:
            inside = c > -0.2
            d = np.where(inside, np.minimum(d, face_front(x, y) - 7 - (14 + tuck) * (y > 230)), d)
        rings.append(np.column_stack([x, np.full(n, float(y)), d]))
    return rings


def lock(path, steps, sides, thick=15, start=0.0):
    path = np.array(path, float)
    if path[:, 2].min() > 20:
        # Drape the fringe on the brow and cheeks. The raised head shows it from below.
        near = np.array([face_front(x, y) for x, y in path[:, :2]]) + 15
        path[:, 2] = (path[:, 2] + np.minimum(path[:, 2], near) * 1.6) / 2.6
    if path[:, 1].min() < 180 and path[:, 2].max() < -40:
        # The ponytail swings well behind the crown.
        path[:, 2] *= np.linspace(1.1, 1.55, len(path))
    rows = spline(path, steps)
    rows[:, 3] = np.maximum(rows[:, 3], 0.6 if path[-1, 3] else 0)
    wide = np.column_stack([rows[:, :4], np.minimum(rows[:, 3] * 0.62, thick) * (1 + 0.8 * (rows[:, 2] < -48))])
    return branch(wide[::-1], sides, start)


def hair(g):
    cap = [(127, 10, 10), (134, 46, 48), (148, 73, 74), (168, 91, 91), (190, 102, 99), (214, 108, 104), (252, 104, 103), (300, 92, 92), (335, 70, 70)]
    g.loft("hair", scalp(cap, 16), (False, True))
    s, c = oval(8)
    g.loft("hair", [np.column_stack([528 + s * r * 60, np.full(8, y), -62 + c * r * 44]) for y, r in ((128, 0.5), (112, 0.95), (88, 1), (64, 0.72), (50, 0.2))])
    for path in LOCKS:
        g.loft("hair", lock(path, max(4, round(1.3 * len(path))), g.lock_sides), (False, True))


# Fringe, bob and ponytail as a few solid clumps.
CLUMPS = [
    [(520, 186, 66, 12), (480, 188, 84, 22), (440, 236, 78, 26), (414, 292, 62, 22), (404, 344, 48, 4)],
    [(512, 186, 66, 12), (554, 188, 84, 22), (596, 238, 74, 26), (628, 296, 54, 22), (642, 348, 38, 4)],
    [(456, 176, 10, 16), (404, 262, 20, 28), (398, 320, 16, 28), (416, 378, 14, 8)],
    [(586, 176, 10, 16), (626, 262, 18, 28), (628, 320, 12, 26), (612, 374, 14, 8)],
    [(552, 176, -30, 34), (530, 104, -58, 60), (446, 78, -72, 66), (360, 124, -80, 56), (302, 204, -84, 38), (282, 290, -82, 0)],
]


def coarse(g, lod):
    """Distant bodies: closed volumes only. A thin shell or strand breaks up at this size."""
    far = lod == 2
    square = lambda n: np.pi / n if n % 2 == 0 else 0
    tube = lambda rows, n: column(rows, n, 2.2, square(n))
    start = len(g.v), len(g.f)
    leg = [(1280, 342, 402, 31, -8), (1125, 334, 436, 47, -12), (1030, 352, 452, 50, 6), (790, 368, 500, 63, 0)]
    if far:
        leg = [(1280, 334, 406, 36, -8), (1040, 340, 460, 54, 4), (768, 398, 488, 50, 0)]
    g.loft("leg", tube(leg, 3 if far else 5), (False, False))
    shoe = [(58, -65, 107, 1484), (54, -58, 74, 1402), (47, -48, 32, 1266)]
    n = 4 if far else 6
    # The far shoe is straight from sole to collar and closed below: a corpse shows its soles.
    g.loft("shoe", [foot(n, *row, start=np.pi / n) for row in (shoe[::2] if far else shoe)], (True, False))
    n = 3 if far else 5
    sleeve = [(424, 498, -4, 50, 46), (340, 556, -3, 58, 52), (264, 639, 0, 46, 45)]
    g.loft("sleeve", branch(sleeve[::-1], n), (not far, False))
    fore = [(276, 622, -1, 29, 27), (186, 719, 4, 18, 15), (160, 770, 2, 36, 18), (122, 838, -10, 24, 13)]
    names = ["hand", "hand", "arm", "arm"]
    if far:
        fore, names = [(276, 622, -1, 32, 30), (182, 724, 4, 24, 20), (120, 836, -8, 34, 18)], names[1:]
    g.loft(names, branch(fore[::-1], n if far else 4), (not far, False))
    if not far:
        g.loft("hand", branch([(208, 822, 6, 9, 9), (180, 756, 4, 14, 12)], 3), (False, False))
    g.mirror(*start)
    n = 6 if far else 8
    g.loft("belt", tube([(836, 430, 590, 56, 0), (842 if far else 806, 342 if far else 378, 678 if far else 642, 74, 0), (744, 376, 644, 70, 0)][far:], n), (not far, False))
    if not far:
        start = len(g.v), len(g.f)
        g.loft("shorts", tube([(856, 364, 494, 65, 0), (786, 390, 500, 60, 0)], 6), (False, False))
        g.mirror(*start)
    chest = [(768, 366, 654, 80, 0), (706, 368, 652, 86, 0), (600, 400, 620, 74, 0), (505, 394, 626, 74, 0), (442, 402, 618, 48, -4)]
    if far:
        # The shoulders close in a stub of a neck.
        body = tube([chest[0], chest[2], chest[4]], n)
        g.loft("jacket", body + [np.full((n, 3), (512.0, 372.0, 4.0))], (False, False))
    else:
        g.loft("jacket", tube(chest, n))
    path = hood_path()
    rows = np.stack([spline(path[:, i], 4 if far else 5) for i in ((0, 1, 3) if far else (0, 1, 3, 4))], 1)
    g.loft("hood", rows[:, ::-1], (False, False), closed=not far)
    if not far:
        g.loft("neck", tube([(462, 466, 556, 36, -6), (350, 474, 550, 36, -4)], 4), (False, False))
    rows = visage([220, 338, 388], [-84, 0, 84]) if far else visage([200, 275, 335, 388], [-100, -52, -17, 17, 52, 100])
    under = rows[-1] * [0, 1, 0] + [FACE_X, 2, -6]
    g.loft("face", [under, *rows[::-1]], (False, False), closed=False)
    cap = [(124, 14, 14), (166, 92, 90), (232, 112, 106), (310, 108, 102), (372, 74, 78)]
    g.loft("hair", scalp([(122, 30, 30), (200, 116, 108), (404, 88, 82)] if far else cap, 6, 45 if far else 0), (not far, True))
    if far:
        g.loft("hair", lock(CLUMPS[4], 4, 3, 34), (False, False))
    else:
        for i, path in enumerate(CLUMPS):
            g.loft("hair", lock(path, (4, 4, 3, 3, 6)[i], 4, 22 if i < 4 else 34), (False, False))
    # The exporter scales a scan by its height. Reach as high and as low as the full figure.
    v = np.array(g.v)
    tail, sole = v[:, 1] < 118, v[:, 1] > v[:, 1].max() - 1e-6
    v[tail, 1] = 118 - (118 - v[tail, 1]) * (118 - TOP) / (118 - v[:, 1].min())
    v[sole, 1] = SOLE
    g.v = v.tolist()
    g.shape = v.tolist()


def sculpt(lod):
    """Painted places, triangles, piece names and final places."""
    g = Sculpt()
    if lod:
        coarse(g, lod)
    else:
        start = len(g.v), len(g.f)
        legs(g)
        shoes(g)
        arms(g)
        g.mirror(*start)
        start = shorts(g)
        g.mirror(*start)
        torso(g)
        jacket(g)
        hood(g)
        trinkets(g)
        head(g)
        hair(g)
    v, f = np.array(g.v), np.array(g.f)
    # Rings that close in a point leave flat triangles behind.
    tri = v[f]
    solid = np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1) > 1e-3
    return v, f[solid], np.array(g.part), np.array(g.shape)


def proportion(points, part):
    """Match the rig's bone lengths after painting. The exporter stretches a limb along its bone only."""
    out = points.copy()
    # The rig's hips are wider than the painted ones.
    clothes = np.isin(part, ["jacket", "tee"])
    out[clothes, 0] = MID + (points[clothes, 0] - MID) * (1 + 0.13 * np.clip((points[clothes, 1] - 600) / 140, 0, 1))
    leg = part == "leg"
    # Hip and ankle stay. The kneecap moves to the clips' knee.
    out[leg, 1] = PchipInterpolator([700, 812, 1022, 1290, 1400], [700, 812, 1050, 1290, 1400])(points[leg, 1])
    side = np.where(points[:, 0] < MID, 1, -1)
    x = MID - (MID - points[:, 0]) * side
    # Frayed hems reach further down the stretched thigh.
    hem = (part == "shorts") & (points[:, 1] > 786)
    out[hem, 1] = 786 + (points[hem, 1] - 786) * 1.15
    shoe = part == "shoe"
    out[shoe, 0] = MID - (MID - (367 + (x[shoe] - 367) * 1.13)) * side[shoe]
    # Thicken the arm around the line shoulder, elbow, wrist, and enlarge the hand about the wrist.
    arm = np.isin(part, ["sleeve", "arm"])
    p = np.column_stack([x, points[:, 1], points[:, 2]])
    best = np.full(len(p), np.inf)
    spot = np.zeros_like(p)
    down = np.zeros(len(p))
    line = np.array([(386, 490, 0), (285, 612, 0), (185, 720, 0)], float)
    for i in range(2):
        axis = line[i + 1] - line[i]
        t = np.clip((p - line[i]) @ axis / (axis @ axis), 0, 1)
        at = line[i] + t[:, None] * axis
        far = np.linalg.norm(p - at, axis=1)
        take = far < best
        best[take], spot[take], down[take] = far[take], at[take], i + t[take]
    swell = 1 + 0.22 * np.clip(down, 0, 1)
    thick = spot + (p - spot) * swell[:, None]
    hand = part == "hand"
    thick[hand] = line[2] + (p[hand] - line[2]) * 1.2
    move = arm | hand
    out[move] = thick[move]
    out[move, 0] = MID - (MID - thick[move, 0]) * side[move]
    return out


def space(points):
    """Painting pixels to the scan space the exporter reads: X to the viewer's right, Y up, Z forward."""
    return np.column_stack([(points[:, 0] - MID) / TALL, (SOLE - points[:, 1]) / TALL, points[:, 2] / TALL])
