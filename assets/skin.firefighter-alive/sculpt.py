"""Low-poly body of the living firefighter, lofted over his front painting (paint/front.webp).

Points are (x, y, d) in pixels of that 1024 x 1536 painting: x to the viewer's right, y down,
d towards the viewer. Sleeves, jacket, legs, gloves and boots are separate shells, so a raised
arm never drags the flank. Run through paint.py with the 3dpipeline Python.
"""

from pathlib import Path
import importlib.util

import numpy as np

# Loft helpers shared with the other hand-lofted figure.
_spec = importlib.util.spec_from_file_location("lofts", Path(__file__).resolve().parents[1] / "skin.inf.alpha-hoodie/sculpt.py")
lofts = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(lofts)
spline, oval, column, branch = lofts.spline, lofts.oval, lofts.column, lofts.branch

MID, SOLE, TALL = 512.0, 1495.0, 1480.0
# Ring sides: body, limb, finger, lock, helmet.
SIDES = [(28, 14, 7, 5, 40), (8, 5, 3, 3, 8), (5, 3, 3, 3, 6)]


class Sculpt(lofts.Sculpt):
    def __init__(self, lod):
        self.lod = lod
        self.round, self.limb, self.finger, self.lock, self.lathe = SIDES[lod]
        self.v, self.f, self.part = [], [], []

    def mirror(self, start_v, start_f):
        base = len(self.v)
        for x, y, d in self.v[start_v:base]:
            self.v.append([2 * MID - x, y, d])
        self.part += self.part[start_v:base]
        self.f += [[a - start_v + base, c - start_v + base, b - start_v + base] for a, b, c in self.f[start_f:]]


def blob(g, part, centre, radii, n, rows):
    """Closed ellipsoid."""
    cx, cy, cd = centre
    rx, ry, rd = radii
    s, c = oval(n)
    rings = []
    for t in np.linspace(0.88, -0.88, rows) * np.pi / 2:
        rings.append(np.column_stack([cx + s * rx * np.cos(t), np.full(n, cy + ry * np.sin(t)), cd + c * rd * np.cos(t)]))
    g.loft(part, rings, (True, True))


def pick(rows, g, one, two):
    return rows if g.lod == 0 else [rows[i] for i in (one if g.lod == 1 else two)]


def legs(g):
    rows = [
        (1394, 284, 428, 68, -8), (1330, 278, 424, 66, -10), (1262, 282, 420, 60, -10), (1215, 290, 426, 58, -10),
        (1190, 292, 434, 60, -8), (1140, 308, 447, 60, -6), (1095, 318, 462, 66, -2), (1050, 326, 470, 64, -2),
        (960, 336, 488, 68, 0), (890, 344, 506, 72, 0), (840, 364, 514, 74, 0), (795, 388, 510, 70, -2),
    ]
    g.loft("leg", column(pick(rows, g, (0, 2, 4, 6, 9, 11), (0, 3, 6, 9, 11)), g.limb + 2 * (g.lod == 0), 2.3), (False, False))


def foot(n, half_w, back, front, y):
    """Footprint ring: a round toe, a squarer heel."""
    s, c = oval(n, 2.6)
    mid, half = (front + back) / 2, (front - back) / 2
    d = mid + c * half
    along = np.clip((d - back) / (front - back), 0, 1)
    x = 346 - 8 * along + s * half_w * (0.9 + 0.12 * np.sin(np.pi * along))
    return np.column_stack([x, np.full(n, float(y)), d])


def boots(g):
    n = [18, 6, 3][g.lod]
    # A thick lug sole that stands proud of the upper.
    sole = [(64, -96, 140, 1495), (73, -106, 154, 1486), (74, -107, 156, 1464), (70, -102, 151, 1456), (63, -92, 140, 1452)]
    upper = [(66, -94, 143, 1455), (68, -94, 142, 1440), (66, -92, 130, 1420), (62, -90, 102, 1405), (59, -88, 72, 1390), (60, -86, 58, 1362), (60, -84, 52, 1348)]
    g.loft("sole", [foot(n, *r) for r in pick(sole, g, (0, 2, 4), (0, 2))], (True, False))
    g.loft("boot", [foot(n, *r) for r in pick(upper, g, (0, 2, 4, 6), (0, 3, 6))], (False, True))


def arms(g):
    n = g.limb
    # x, y, d, half width, half depth: shoulder down to the cuff roll.
    sleeve = [
        (412, 468, -6, 8, 14), (394, 470, -6, 28, 34), (370, 486, -6, 47, 50), (338, 520, -8, 54, 54), (312, 574, -8, 50, 51),
        (290, 612, -8, 49, 50), (266, 658, -6, 48, 48), (240, 700, -3, 45, 46), (227, 722, -2, 50, 50), (214, 744, -1, 49, 49), (207, 757, 0, 38, 38),
    ]
    g.loft("sleeve", branch(pick(sleeve, g, (0, 2, 4, 6, 9), (0, 2, 5, 9))[::-1], n), (True, True))
    palm = [(218, 740, 0, 34, 33), (205, 764, 2, 36, 32), (192, 790, 5, 44, 30), (177, 825, 8, 50, 28), (164, 858, 10, 48, 25), (158, 872, 10, 38, 20)]
    fingers = [
        [(196, 848, 16, 17, 16), (206, 885, 24, 16, 15), (207, 912, 27, 14, 13), (207, 922, 27, 8, 8)],
        [(168, 854, 14, 17, 16), (168, 895, 22, 16, 15), (170, 925, 25, 14, 13), (171, 936, 25, 8, 8)],
        [(142, 846, 10, 17, 16), (136, 885, 17, 15.5, 14), (134, 915, 19, 13.5, 12), (134, 927, 19, 8, 8)],
        [(128, 828, 4, 15, 14), (114, 860, 9, 14, 13), (107, 887, 11, 12.5, 11), (105, 897, 11, 7, 7)],
        [(203, 785, 8, 22, 20), (232, 822, 24, 18, 16), (245, 854, 30, 15, 13), (249, 866, 31, 8, 8)],
    ]
    if g.lod == 2:
        g.loft("glove", branch([(214, 745, 0, 36, 34), (178, 830, 8, 50, 28), (150, 915, 20, 34, 12)][::-1], 4), (True, True))
        return
    g.loft("glove", branch(pick(palm, g, (0, 3, 5), ())[::-1], n), (True, True))
    for row in fingers if g.lod == 0 else [fingers[1], fingers[4]]:
        row = row if g.lod == 0 else [(*row[0][:3], 30 if row[0][0] < 190 else 18, 16), row[2]]
        g.loft("glove", branch(row[::-1], g.finger), (True, False))


TORSO = [
    # y, half width, front depth, back depth
    (866, 148, 100, -96), (848, 153, 104, -100), (800, 150, 100, -96), (730, 148, 96, -92), (690, 147, 98, -92), (640, 141, 100, -94),
    (575, 136, 104, -96), (520, 135, 104, -98), (470, 150, 96, -98), (432, 156, 78, -92), (404, 138, 60, -80), (380, 92, 48, -62),
]


def orient(g, part, rings, sign):
    """Open band facing away from (1) or towards (-1) its upright axis."""
    start = len(g.f)
    g.loft(part, rings, (False, False), closed=False)
    v = np.asarray(g.v)
    axis = np.array([MID, 0, -10])
    for i in range(start, len(g.f)):
        a, b, c = v[g.f[i]]
        out = (a + b + c) / 3 - axis
        # With y running down, an outward face has its pixel normal towards the axis.
        if np.cross(b - a, c - a) @ (out * [1, 0, 1]) * sign > 0:
            g.f[i] = g.f[i][::-1]


def jacket(g):
    rows = pick(TORSO, g, (0, 2, 4, 6, 8, 10, 11), (0, 3, 6, 9, 11))
    rings = column([(y, MID - w, MID + w, (f - b) / 2, (f + b) / 2) for y, w, f, b in rows], g.round, 2.5)
    g.loft("jacket", rings, (True, False))
    # Standing collar, folded open at the throat.
    band = [(408, 98, 66, -66), (384, 100, 66, -70), (352, 92, 56, -74), (338, 90, 50, -74)]
    n = [24, 8, 5][g.lod]
    t = np.linspace(0.42, 2 * np.pi - 0.42, n)
    outer = []
    for y, w, f, b in pick(band, g, (0, 3), (0, 3)):
        s, c = np.sin(t), np.cos(t)
        dip = 26 * np.clip(c, 0, 1) ** 3 if y < 400 else 0
        outer.append(np.column_stack([MID + np.sign(s) * abs(s) ** 0.85 * w, np.full(n, float(y)) + dip, (f + b) / 2 + np.sign(c) * abs(c) ** 0.85 * (f - b) / 2]))
    skin = lambda rings, sign: orient(g, "collar", rings, sign)
    skin(outer, 1)
    if g.lod < 2:
        inner = [r * [1, 1, 1] - [0, 0, 0] for r in outer]
        for r in inner:
            r[:, 0] = MID + (r[:, 0] - MID) * 0.9
            r[:, 2] = -10 + (r[:, 2] + 10) * 0.9
        # The lining faces the neck.
        skin(inner, -1)


def gear(g):
    """Relief for the things that catch the light on his chest."""
    if g.lod == 2:
        return
    n = [14, 5][g.lod]
    s, c = oval(n)
    disc = [np.column_stack([404 + s * r, 548 + c * r, np.full(n, float(d))]) for r, d in ((34, 100), (34, 130), (27, 134), (22, 128))]
    g.loft("lamp", disc if g.lod == 0 else disc[:2], (False, True))
    box = lambda part, x, y, w, h, d0, d1: g.loft(
        part, [np.column_stack([x + oval(n, 6)[0] * w * k, y + oval(n, 6)[1] * h * k, np.full(n, float(d))]) for d, k in ((d0, 1.0), (d1 - 5, 1.0), (d1, 0.82))], (False, True)
    )
    box("torch", 404, 608, 23, 38, 94, 126)
    box("radio", 616, 478, 27, 46, 88, 126)
    if g.lod == 0:
        box("buckle", 512, 705, 34, 23, 86, 103)
        box("clip", 512, 503, 30, 18, 90, 114)
        ring = [(np.cos(a), np.sin(a)) for a in np.linspace(0, 2 * np.pi, 13)]
        g.loft("ring", branch([(616 + 17 * a, 585 + 20 * b, 113, 4.5, 4.5) for a, b in ring], 4), (False, False))


FACE = np.array([
    # y, half width, front depth
    (150, 78, 66), (185, 92, 82), (222, 100, 92), (252, 101, 93), (285, 99, 97), (312, 89, 96), (334, 72, 91), (350, 52, 84), (362, 32, 74), (372, 12, 56),
], float)
FACE_D = -6.0


def face_front(x, y):
    """Sculpted front of the skull at a painting pixel."""
    w, b = np.interp(y, FACE[:, 0], FACE[:, 1]), np.interp(y, FACE[:, 0], FACE[:, 2])
    u = x - MID
    d = FACE_D + b * np.clip(1 - (abs(u) / np.maximum(w, 1)) ** 2.6, 0, 1) ** 0.45
    bump = lambda cx, cy, sx, sy: np.exp(-(((abs(u) - cx) / sx) ** 2) - ((y - cy) / sy) ** 2)
    d += 15 * bump(0, 291, 11, 10) + 5 * bump(0, 276, 8, 16)
    d -= 6 * bump(48, 262, 30, 20)
    d += 5 * bump(48, 226, 34, 11) + 4 * bump(52, 298, 24, 18) + 3 * bump(0, 350, 24, 10)
    return d


def head(g):
    ys = [
        [150, 170, 190, 208, 222, 234, 244, 254, 264, 274, 283, 291, 299, 308, 318, 328, 338, 348, 357, 365, 372],
        [150, 225, 265, 318, 350, 372],
        [150, 260, 340, 372],
    ][g.lod]
    angles = np.radians([
        [-180, -140, -108, -86, -68, -54, -42, -32, -23, -15, -7, 0, 7, 15, 23, 32, 42, 54, 68, 86, 108, 140, 180],
        [-180, -100, -55, -22, 0, 22, 55, 100, 180],
        [-180, -90, -35, 35, 90, 180],
    ][g.lod])
    rows = []
    for y in ys:
        w = np.interp(y, FACE[:, 0], FACE[:, 1])
        s, c = np.sin(angles), np.cos(angles)
        x = MID + np.sign(s) * abs(s) ** (2 / 2.5) * w
        d = face_front(x, y)
        behind = c < 0
        d[behind] = FACE_D + c[behind] * (100 - max(0, y - 300) * 0.9)
        rows.append(np.column_stack([x, np.full(len(x), y), d]))
    g.loft("face", rows[::-1], (True, False))
    neck = [(415, 466, 558, 46, -6), (385, 466, 558, 44, -6), (340, 470, 554, 42, -8)]
    if g.lod == 0:
        g.loft("neck", column(neck, g.limb), (False, False))
        g.loft("knit", column([(418, 446, 578, 66, -2), (388, 454, 570, 60, -2), (362, 462, 562, 52, -5)], g.limb + 4), (False, False))


def ears(g):
    """One side; mirrored by the caller."""
    n = [12, 5, 4][g.lod]
    blob(g, "ear", (408, 281, -16), (16, 33, 22), n, [7, 3, 3][g.lod])


# Locks under the brim on one side: x, y, d, radius.
FRINGE = [
    [(524, 172, 70, 20), (508, 196, 100, 24), (478, 210, 99, 17), (452, 214, 90, 2)],
    [(560, 168, 66, 22), (556, 196, 100, 24), (538, 218, 102, 15), (520, 228, 98, 2)],
    [(586, 172, 52, 22), (594, 198, 90, 22), (586, 222, 92, 13), (576, 238, 88, 2)],
    [(474, 170, 66, 22), (454, 192, 96, 22), (430, 208, 80, 16), (416, 230, 62, 2)],
    [(440, 176, 50, 24), (414, 204, 68, 22), (408, 232, 56, 14), (414, 256, 46, 2)],
    [(614, 180, 30, 24), (622, 212, 56, 20), (612, 240, 52, 11), (602, 258, 46, 2)],
]
SIDE = [
    [(418, 196, 46, 22), (408, 232, 34, 13), (412, 260, 22, 7), (418, 280, 18, 2)],
    [(414, 190, 24, 28), (400, 224, 30, 22), (404, 252, 34, 12), (412, 272, 30, 2)],
    [(406, 200, -30, 30), (388, 244, -34, 24), (388, 284, -38, 16), (398, 308, -36, 2)],
    [(422, 204, -68, 32), (400, 262, -70, 28), (404, 312, -62, 18), (420, 338, -50, 2)],
    [(458, 208, -90, 34), (442, 272, -96, 32), (446, 322, -84, 20), (460, 350, -70, 2)],
]
BACK = [
    [(512, 196, -100, 38), (512, 272, -110, 36), (508, 320, -100, 24), (512, 356, -84, 2)],
    [(486, 240, -108, 28), (466, 300, -100, 22), (472, 340, -84, 2)],
]


def hair(g):
    # The skull cap of hair behind the face.
    n = [20, 8, 5][g.lod]
    cap = [(140, 74, 70), (168, 98, 96), (210, 110, 108), (262, 108, 100), (305, 90, 84), (336, 60, 56)]
    rings = []
    for y, w, h in pick(cap, g, (0, 2, 4, 5), (0, 2, 5))[::-1]:
        s, c = oval(n)
        x, d = MID + s * w, -22 + c * h
        if y > 160:
            d = np.where(c > -0.15, np.minimum(d, -18), d)
        rings.append(np.column_stack([x, np.full(n, float(y)), d]))
    g.loft("hair", rings, (True, True))
    locks = [(row, mirrored) for row in SIDE + BACK for mirrored in (False, True) if not (mirrored and row is BACK[0])]
    locks += [(row, False) for row in FRINGE]
    if g.lod == 1:
        locks = [(SIDE[2], False), (SIDE[2], True), (BACK[0], False), (FRINGE[0], False), (FRINGE[3], False)]
    elif g.lod == 2:
        locks = [(FRINGE[0], False)]
    for row, mirrored in locks:
        lock = np.array(row, float)
        if mirrored:
            lock[:, 0] = 2 * MID - lock[:, 0]
        rows = spline(lock, [7, 3, 3][g.lod])
        rows[:, 3] = np.maximum(rows[:, 3], 1.5) * [1, 1.3, 1.5][g.lod]
        g.loft("hair", branch(np.column_stack([rows, rows[:, 3] * 0.7])[::-1], g.lock), (False, True))


BRIM_D, BRIM_RX, BRIM_RD, DOME_D, DOME_RX, DOME_RD = -20.0, 196.0, 196.0, -18.0, 150.0, 142.0


def brim_y(d):
    """The brim is a tilted disc: high over the face, low over the nape."""
    return 208 - (d - BRIM_D) * 0.25


# Height over the brim against radius.
DOME = np.array([(0, 1.0), (26, 0.995), (58, 0.955), (92, 0.865), (122, 0.72), (146, 0.53), (161, 0.32), (170, 0.1)], float)


def dome_point(angle, k):
    """angle 0 faces forward. k is the height over the brim."""
    r = np.interp(k, DOME[:, 0], DOME[:, 1])
    s, c = np.sin(angle), np.cos(angle)
    x = MID + np.sign(s) * abs(s) ** 0.9 * DOME_RX * r
    d = DOME_D + np.sign(c) * abs(c) ** 0.9 * DOME_RD * r
    # The disc's tilt fades out towards the crown.
    y = brim_y(BRIM_D) - (d - BRIM_D) * 0.25 * np.clip(1 - k / 170, 0, 1) - k
    return np.column_stack([x, y * np.ones_like(x), d])


def helmet(g):
    n = g.lathe
    t = np.arange(n) * 2 * np.pi / n
    s, c = np.sin(t), np.cos(t)

    def disc(k, drop):
        x, d = MID + s * BRIM_RX * k, BRIM_D + c * BRIM_RD * k
        return np.column_stack([x, brim_y(d) + drop, d])

    # From under the brim, round its rolled edge, to the foot of the dome.
    rim = [(0.70, 6), (0.955, 12), (0.995, 14), (1.028, 4), (1.012, -8), (0.975, -11), (0.94, -6), (0.74, -15)]
    g.loft("brim", [disc(*r) for r in pick(rim, g, (0, 2, 4, 7), (0, 3, 7))], (False, False))
    ks = pick([0, 26, 44, 58, 92, 122, 146, 161, 170], g, (0, 3, 5, 7, 8), (0, 4, 8))
    g.loft("dome", [dome_point(t, k) for k in ks], (False, True))
    if g.lod < 2:
        # Comb over the crown, and the amber lamp at its front.
        comb = [dome_point(np.pi, 70)[0], dome_point(np.pi, 120)[0], dome_point(np.pi, 155)[0], (MID, 40, DOME_D), dome_point(0, 158)[0], dome_point(0, 132)[0]]
        path = np.array(comb)
        s, c = oval([6, 3][g.lod])
        rings = []
        for i, (x, y, d) in enumerate(path):
            t = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
            t /= np.linalg.norm(t)
            # Up and away from the crown, in the plane of the comb.
            up = np.array([0.0, -t[2], t[1]])
            up *= -np.sign(up[1] or 1)
            rings.append(path[i] + s[:, None] * [11, 0, 0] + c[:, None] * up * 9)
        g.loft("comb", rings, (True, True))
        blob(g, "amber", (512, 44, 92), (15, 13, 14), [8, 4][g.lod], 3)
    shield(g)


# Outline of the front plate, clockwise in the painting.
SHIELD = [(512, 46), (545, 58), (584, 56), (596, 78), (590, 130), (566, 162), (512, 182), (458, 162), (434, 130), (428, 78), (440, 56), (479, 58)]


def shield_depth(x, y):
    """The plate stands off the dome, leaning back with it."""
    return np.interp(y, [40, 70, 110, 145, 185], [88, 122, 148, 162, 172]) - 16 * ((x - MID) / 84) ** 2


def shield(g):
    outline = np.array(SHIELD if g.lod < 2 else SHIELD[::2], float)
    centre = np.array([512.0, 112.0])
    rings = []
    for k, lift in pick([(1.02, -44), (1.0, -5), (0.92, 2), (0.66, 4), (0.33, 4)], g, (0, 1, 3), (0, 1)):
        p = centre + (outline - centre) * k
        rings.append(np.column_stack([p, shield_depth(p[:, 0], p[:, 1]) + lift]))
    g.loft("shield", rings, (True, True))
    if g.lod == 0:
        for x in (-1, 1):
            blob(g, "rivet", (512 + x * 150, 150, 30), (13, 14, 15), 8, 4)


def sculpt(lod):
    g = Sculpt(lod)
    start = len(g.v), len(g.f)
    legs(g)
    boots(g)
    arms(g)
    ears(g)
    g.mirror(*start)
    jacket(g)
    gear(g)
    head(g)
    hair(g)
    helmet(g)
    return np.array(g.v), np.array(g.f), np.array(g.part)


def space(points):
    """Painting pixels to the scan space the exporter reads: X to the viewer's right, Y up, Z forward."""
    return np.column_stack([(points[:, 0] - MID) / TALL, (SOLE - points[:, 1]) / TALL, points[:, 2] / TALL])
