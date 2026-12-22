"""Low-poly body of the hooded girl, lofted over her front painting (paint/front.webp).

Points are (x, y, d) in pixels of that 1024 x 1536 painting: x to the viewer's right, y down,
d towards the viewer. Tracing the silhouette here lets paint.py project the painting straight on.
Run through paint.py with the 3dpipeline Python.
"""

import numpy as np
from scipy.interpolate import PchipInterpolator

MID, SOLE, TALL = 510.0, 1485.0, 1470.0
# Loft sides and curve steps per LOD.
SIDES = [(14, 12, 6, 5), (6, 4, 3, 3), (4, 3, 3, 3)]


class Sculpt:
    def __init__(self, lod):
        self.lod = lod
        self.round, self.limb, self.finger, self.lock_sides = SIDES[lod]
        self.v, self.f, self.part = [], [], []

    def add(self, part, verts, faces):
        base = len(self.v)
        self.v.extend(np.asarray(verts, float).tolist())
        self.part.extend([part] * len(verts))
        self.f.extend((np.asarray(faces, int) + base).tolist())

    def loft(self, part, rings, caps=(True, True), closed=True):
        """Join equal point rows into an outward-facing skin."""
        rings = np.asarray(rings, float)
        m, n = rings.shape[:2]
        faces = []
        for j in range(m - 1):
            for i in range(n if closed else n - 1):
                a, b = j * n + i, j * n + (i + 1) % n
                faces += [(a, b, b + n), (a, b + n, a + n)]
        verts = rings.reshape(-1, 3).tolist()
        for on, row in zip(caps, (0, m - 1)):
            if on:
                verts.append(rings[row].mean(0).tolist())
                for i in range(n):
                    a, b = row * n + i, row * n + (i + 1) % n
                    faces.append((len(verts) - 1, b, a) if row == 0 else (len(verts) - 1, a, b))
        faces = np.array(faces)
        tri = np.asarray(verts)[faces] - np.mean(verts, 0)
        # The painting's y runs down, so an outward shell has a negative volume here.
        if np.einsum("ij,ij->", tri[:, 0], np.cross(tri[:, 1], tri[:, 2])) > 0:
            faces = faces[:, ::-1]
        self.add(part, verts, faces)

    def mirror(self, start_v, start_f):
        """Repeat everything added since the marks on the other side."""
        base = len(self.v)
        for x, y, d in self.v[start_v:base]:
            self.v.append([2 * MID - x, y, d])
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


def column(rows, n, power=2.0):
    """Upright tube. Rows run bottom to top: y, left, right, half depth, centre depth."""
    s, c = oval(n, power)
    return [
        np.column_stack([(l + r) / 2 + s * (r - l) / 2, np.full(n, y), d + c * h]) for y, l, r, h, d in rows
    ]


def branch(rows, n):
    """Tube along a limb in the picture plane: x, y, d, half width, half depth."""
    rows = np.asarray(rows, float)
    s, c = oval(n)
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
    n = g.limb
    rows = [
        (1292, 349, 394, 24, -8), (1262, 347, 396, 25, -8), (1212, 345, 405, 29, -8), (1170, 342, 416, 36, -10),
        (1130, 339, 429, 43, -12), (1100, 341, 433, 45, -11), (1062, 352, 436, 43, -3), (1032, 366, 445, 46, 6),
        (1002, 371, 452, 49, 8), (965, 372, 456, 50, 5), (905, 369, 472, 56, 3), (850, 367, 487, 61, 2), (800, 372, 498, 62, 0),
    ]
    if g.lod:
        rows = rows[::3] if g.lod == 1 else rows[::6]
    g.loft("leg", column(rows, n), (False, False))


def foot(n, half_w, back, front, y, lift=None):
    """Footprint ring. The heel narrows and sits closer to the other shoe."""
    s, c = oval(n, 2.7)
    mid, half = (front + back) / 2, (front - back) / 2
    d = mid + c * half
    along = np.clip((d + 60) / 165, 0, 1)
    x = 374 - 14 * along + s * half_w * (0.86 + 0.14 * along)
    ys = np.full(n, float(y))
    if lift is not None:
        ys += lift(c)
    return np.column_stack([x, ys, d])


def shoes(g):
    n = [16, 4, 4][g.lod]
    sole = [(48, -55, 98, 1485), (56, -63, 106, 1477), (58, -65, 108, 1468), (58, -65, 108, 1440), (55, -62, 105, 1428), (46, -52, 94, 1427)]
    upper = [
        (54, -58, 98, 1434), (54, -58, 92, 1419), (52, -57, 79, 1406), (50, -55, 62, 1394), (47.5, -53, 48, 1376),
        (45, -50, 37, 1346), (46, -48, 31, 1312), (48, -48, 30, 1284), (45, -45, 29, 1268), (36, -38, 22, 1268), (31, -34, 16, 1286),
    ]
    if g.lod:
        sole = [sole[1], sole[4]] if g.lod == 1 else []
        upper = [upper[i] for i in ((0, 3, 8) if g.lod == 1 else (0, 8))]
    if sole:
        g.loft("shoe", [foot(n, *row) for row in sole], (True, False))
    else:
        upper[0] = (56, -62, 106, 1482)
    collar = lambda c: -7 * np.maximum(c, 0) + 5 * (1 - abs(c))
    g.loft("shoe", [foot(n, *row, collar if row[3] < 1290 else None) for row in upper], (False, False))


def shorts(g):
    n = g.round
    belt = [(836, 462, 558, 44, 0), (814, 376, 644, 66, 0), (780, 366, 654, 71, 0), (738, 378, 642, 68, 0)]
    g.loft("belt", column([belt, belt[1::2], [(850, 368, 652, 70, 0), belt[3]]][g.lod], n + n % 2, 2.4), (g.lod == 0, False))
    start = len(g.v), len(g.f)
    k = g.limb
    s, c = oval(k, 2.3)

    def cuff(cx, cy, w, h, slope):
        x = cx + s * w
        return np.column_stack([x, cy + (x - cx) * slope, c * h])

    rows = [cuff(432, 822, 62, 60, 0.26), cuff(430, 826, 73, 69, 0.26), cuff(433, 808, 73, 70, 0.14), cuff(440, 786, 64, 62, 0)]
    if g.lod < 2:
        g.loft("shorts", rows if g.lod == 0 else [rows[1], rows[3]], (False, False))
    strips = [
        [(372, 790, 18, 13, 6), (352, 812, 20, 11, 5), (345, 850, 20, 8, 4), (344, 890, 18, 6, 3), (341, 926, 16, 1.5, 1.5)],
        [(366, 795, -6, 10, 5), (338, 812, -8, 8, 4), (326, 832, -8, 1.5, 1.5)],
        [(368, 798, -30, 13, 5), (354, 830, -34, 9, 4), (350, 862, -34, 7, 3), (358, 902, -32, 1.5, 1.5)],
        [(364, 800, 4, 9, 4), (342, 842, 4, 7, 4), (329, 886, 2, 1.5, 1.5)],
    ]
    for row in strips[: [4, 1, 0][g.lod]]:
        g.loft("shorts", branch(row[::-1] if g.lod == 0 else row[::-2], 4 if g.lod == 0 else 3), (False, False))
    return start


def torso(g):
    rows = [
        (767, 372, 648, 66, 0), (758, 360, 660, 75, 0), (746, 361, 659, 75, 0), (732, 370, 650, 69, 0), (690, 392, 628, 62, 0),
        (640, 405, 615, 57, 0), (590, 410, 610, 57, 2), (545, 408, 612, 62, 4), (505, 412, 608, 60, 2), (472, 420, 600, 50, -4),
        (448, 438, 582, 42, -8), (428, 462, 560, 36, -10),
    ]
    if g.lod:
        rows = [rows[i] for i in ((1, 5, 8, 11) if g.lod == 1 else (1, 11))]
    g.loft("tee", column(rows, g.round, 2.2), (g.lod == 0, True))
    neck = [(470, 466, 556, 34, -6), (430, 468, 556, 33, -7), (405, 474, 550, 32, -7), (380, 475, 548, 32, -6), (345, 476, 548, 34, -4)]
    if g.lod < 2:
        g.loft("neck", column(neck[:: 1 if g.lod == 0 else 4], g.limb), (False, False))


def jacket(g):
    n = [17, 6, 4][g.lod]
    # y, half width, front depth, opening half width, left and right.
    rows = [
        (744, 139, 80, 58, 63), (738, 141, 83, 58, 63), (706, 141, 82, 54, 60), (697, 137, 80, 52, 58), (655, 121, 73, 45, 52),
        (600, 108, 69, 40, 48), (548, 109, 71, 38, 48), (505, 113, 70, 41, 53), (474, 126, 60, 60, 66), (452, 134, 46, 78, 80), (436, 104, 40, 70, 70),
    ]
    if g.lod:
        rows = [rows[i] for i in ((1, 4, 6, 9) if g.lod == 1 else (1, 5, 9))]
    outer = []
    for y, w, h, left, right in rows:
        a, b = np.arcsin(right / w), 2 * np.pi - np.arcsin(left / w)
        t = np.linspace(a, b, n)
        s, c = np.sin(t), np.cos(t)
        k = 2 / 2.3
        dip = 4 * np.maximum(c, 0) if y > 735 else 0
        ring = np.column_stack([MID + np.sign(s) * abs(s) ** k * w, np.full(n, float(y)) + dip, np.sign(c) * abs(c) ** k * (h + 5) - 2])
        if g.lod == 0:
            # Turned-in zip edge.
            lip = ring[[0, -1]] + [[-1, 0, -11], [1, 0, -11]]
            ring = np.vstack([lip[0], ring, lip[1]])
        outer.append(ring)
    if g.lod == 0:
        hem = outer[0].copy()
        hem[:, 0] = MID + (hem[:, 0] - MID) * 0.93
        hem[:, 2] *= 0.86
        outer.insert(0, hem)
    g.loft("jacket", outer, (False, False), closed=False)


def hood(g):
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
    path = np.array(half + other, float)
    steps = [19, 5, 4][g.lod]
    rows = np.stack([spline(path[:, i], steps) for i in range(5)], 1)
    if g.lod == 0:
        # Round the profile once.
        rows = np.stack([rows, (rows * 9 + np.roll(rows, -1, 1) * 9 - np.roll(rows, 1, 1) - np.roll(rows, -2, 1)) / 16], 2).reshape(steps, 10, 3)
    else:
        rows = rows[:, [0, 1, 3, 4] if g.lod == 1 else [0, 1, 3]]
    g.loft("hood", rows[:, ::-1])


def arms(g):
    n = g.limb
    sleeve = [
        (412, 506, -4, 58, 48), (378, 520, -4, 60, 52), (346, 552, -3, 55, 50), (318, 581, -2, 49, 47), (303, 595, -2, 42, 42), (291, 606, -2, 45, 44),
        (287, 610, -2, 49, 48), (276, 623, -1, 48, 47), (272, 628, -1, 44, 43), (269, 632, -1, 46, 45), (262, 641, 0, 42, 41), (264, 638, 0, 31, 30),
    ]
    fore = [(282, 616, -1, 30, 28), (260, 641, 0, 28, 26), (226, 675, 2, 22, 21), (200, 703, 3, 17, 16), (184, 722, 4, 15.5, 13)]
    if g.lod:
        sleeve = [sleeve[i] for i in ((0, 3, 7, 10) if g.lod == 1 else (0, 9))]
        fore = fore[::4]
    for row, part in ((sleeve, "sleeve"), (fore, "arm")):
        g.loft(part, branch(row[::-1], n), (False, False))
    palm = [(186, 719, 4, 15.5, 13), (177, 738, 4, 22, 13.5), (168, 756, 3, 30, 14), (156, 774, 1, 31, 13), (147, 788, -1, 24, 9)]
    fingers = [
        [(160, 780, 1, 11, 9), (145, 814, 5, 8.6, 8), (146, 838, -4, 8, 7), (146, 860, -16, 4, 4)],
        [(144, 777, 1, 11, 9), (121, 811, 6, 9, 8), (114, 838, -4, 8, 7), (109, 862, -17, 4, 4)],
        [(131, 773, 0, 10, 9), (105, 807, 5, 8, 7.5), (96, 830, -4, 7.5, 7), (89, 846, -16, 4, 4)],
        [(126, 772, -2, 8, 8), (104, 790, 2, 6.8, 6.5), (95, 805, -5, 6, 6), (86, 819, -14, 3, 3)],
        [(186, 762, 4, 15, 12), (201, 790, 10, 10.5, 10), (207, 811, 8, 9.5, 8.5), (213, 827, 0, 5, 5)],
    ]
    if g.lod == 2:
        g.loft("hand", branch([(186, 719, 4, 15, 13), (118, 850, -8, 26, 7)][::-1], 3), (True, False))
        return
    # Step across the palm rather than along the forearm's axis.
    s, c = oval(n if g.lod == 0 else 4)
    rings = [np.column_stack([x + s * w * 0.96, y + s * w * (0.62 - 0.012 * (y - 719)), d + c * h]) for x, y, d, w, h in palm[:: 1 if g.lod == 0 else 3]]
    g.loft("hand", rings[::-1], (g.lod == 0, g.lod == 0))
    for row in fingers if g.lod == 0 else [fingers[1], fingers[4]]:
        row = row if g.lod == 0 else [row[0], row[2]]
        g.loft("hand", branch(row[::-1], g.finger), (True, False))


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
    d += 20 * bump(0, 316, 10, 9) + 9 * bump(0, 297, 7, 17)
    d -= 10 * bump(41, 294, 24, 14)
    d += 5 * bump(36, 268, 28, 9) + 5 * bump(50, 324, 18, 14)
    d += 5 * bump(0, 384, 20, 9)
    rim = np.hypot((x - 514) / 34, (y - 352) / 18)
    return d + 4 * np.exp(-(((rim - 1.1) / 0.3) ** 2)) - 9 * np.exp(-((rim / 0.72) ** 4))


def head(g):
    ys = [[200, 228, 252, 268, 281, 293, 305, 316, 326, 336, 345, 354, 363, 371, 380, 388], [200, 280, 325, 376], [210, 376]][g.lod]
    angles = [np.radians([-108, -82, -60, -45, -33, -23, -14, -6, 0, 6, 14, 23, 33, 45, 60, 82, 108]), np.radians([-105, -48, 0, 48, 105]), np.radians([-100, -40, 40, 100])][g.lod]
    rows = []
    for y in ys:
        w = np.interp(y, FACE[:, 0], FACE[:, 1])
        s = np.sin(angles)
        x = FACE_X + np.sign(s) * abs(s) ** (2 / 2.3) * w
        d = face_front(x, y)
        behind = np.cos(angles) < 0
        d[behind] = FACE_D + np.cos(angles[behind]) * 60
        rows.append(np.column_stack([x, np.full(len(x), y), d]))
    rows.append(np.column_stack([FACE_X + np.sin(angles) * 10, np.full(len(angles), 391.0), np.full(len(angles), 34.0)]))
    under = rows[-1].copy()
    under[:, 1], under[:, 2] = 384, 0
    rows.append(under)
    g.loft("face", rows[::-1], (False, False), closed=False)
    if g.lod == 0:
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


def hair(g):
    cap = [(127, 10, 10), (134, 46, 48), (148, 73, 74), (168, 91, 91), (190, 102, 99), (214, 108, 104), (252, 104, 103), (300, 92, 92), (335, 70, 70)]
    n = [16, 6, 4][g.lod]
    if g.lod:
        cap = [cap[i] for i in ((0, 3, 8) if g.lod == 1 else (0, 3, 8))]
    rings = []
    for y, w, h in cap[::-1]:
        s, c = oval(n)
        x, d = 513 + s * w, -22 + c * h
        if y > 195:
            inside = c > -0.2
            d = np.where(inside, np.minimum(d, face_front(x, y) - 7 - 14 * (y > 230)), d)
        rings.append(np.column_stack([x, np.full(n, float(y)), d]))
    g.loft("hair", rings, (False, True))
    if g.lod < 2:
        s, c = oval(8 if g.lod == 0 else 4)
        g.loft("hair", [np.column_stack([528 + s * r * 60, np.full(len(s), y), -62 + c * r * 44]) for y, r in ((128, 0.5), (112, 0.95), (88, 1), (64, 0.72), (50, 0.2))[:: 1 if g.lod == 0 else 2]])
    chosen = LOCKS
    if g.lod == 1:
        chosen = [LOCKS[i] for i in (0, 1, 7, 11, 19, 20, 21, 23)]
    elif g.lod == 2:
        chosen = [LOCKS[i] for i in (0, 1, 19, 21)]
    for lock in chosen:
        lock = np.array(lock, float)
        if lock[:, 2].min() > 20:
            # Drape the fringe on the brow and cheeks. The raised head shows it from below.
            near = np.array([face_front(x, y) for x, y in lock[:, :2]]) + 15
            lock[:, 2] = (lock[:, 2] + np.minimum(lock[:, 2], near) * 1.6) / 2.6
        if lock[:, 1].min() < 180 and lock[:, 2].max() < -40:
            # The ponytail swings well behind the crown.
            lock[:, 2] *= np.linspace(1.1, 1.55, len(lock))
            # Fewer locks must still fill the tail's silhouette.
            lock[:, 3] = lock[:, 3] * [1, 1.7, 2.6][g.lod] + [0, 4, 9][g.lod] * (np.arange(len(lock)) < len(lock) - 1)
        steps = max(4, round(1.35 * len(lock))) if g.lod == 0 else 4 - g.lod
        rows = spline(lock, steps)
        rows[:, 3] = np.maximum(rows[:, 3], 0.6)
        wide = np.column_stack([rows[:, :4], np.minimum(rows[:, 3] * 0.62, 15) * (1 + 0.8 * (rows[:, 2] < -48))])
        g.loft("hair", branch(wide[::-1], g.lock_sides), (False, True))


def sculpt(lod):
    g = Sculpt(lod)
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
    head(g)
    hair(g)
    return np.array(g.v), np.array(g.f), np.array(g.part)


def proportion(points, part):
    """Match the rig's bone lengths after painting. The exporter stretches a limb along its bone only."""
    out = points.copy()
    leg = part == "leg"
    # Hip and ankle stay. The kneecap moves to the clips' knee.
    out[leg, 1] = PchipInterpolator([700, 812, 1022, 1290, 1400], [700, 812, 1050, 1290, 1400])(points[leg, 1])
    side = np.where(points[:, 0] < MID, 1, -1)
    x = MID - (MID - points[:, 0]) * side
    # Frayed hems reach further down the stretched thigh.
    hem = (part == "shorts") & (points[:, 1] > 786)
    out[hem, 1] = 786 + (points[hem, 1] - 786) * 1.4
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
