"""Low-poly body of the guardsman, lofted over his front painting (paint/front.webp).

Points are (x, y, d) in pixels of that 1254 x 1254 painting: x to the viewer's right, y down,
d towards the viewer. Tracing the silhouette here lets paint.py project the paintings straight on.
"""

import numpy as np

MID, SOLE, TALL = 626.0, 1228.0, 1218.0
# Loft sides per LOD: trunk, limb, finger.
SIDES = [(18, 14, 6), (7, 4, 3), (5, 4, 3)]


class Sculpt:
    def __init__(self, lod):
        self.lod = lod
        self.round, self.limb, self.finger = SIDES[lod]
        self.v, self.f, self.part = [], [], []
        self.twin = {}  # mirrored face -> the face it repeats

    def add(self, part, verts, faces):
        base = len(self.v)
        self.v.extend(np.asarray(verts, float).tolist())
        self.part.extend([part] * len(verts))
        self.f.extend((np.asarray(faces, int) + base).tolist())

    def loft(self, part, rings, caps=(True, True)):
        """Join equal point rows into an outward-facing skin."""
        rings = np.asarray(rings, float)
        m, n = rings.shape[:2]
        faces = []
        for j in range(m - 1):
            for i in range(n):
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
        repeat = [[a - start_v + base, c - start_v + base, b - start_v + base] for a, b, c in self.f[start_f:]]
        self.twin.update((len(self.f) + i, start_f + i) for i in range(len(repeat)))
        self.f += repeat


def oval(n, power=2.0, start=0.0):
    t = start + np.arange(n) * 2 * np.pi / n
    s, c = np.sin(t), np.cos(t)
    k = 2 / power
    return np.sign(s) * abs(s) ** k, np.sign(c) * abs(c) ** k


def column(rows, n, power=2.0):
    """Upright tube. Rows run bottom to top: y, left, right, half depth, centre depth."""
    s, c = oval(n, power)
    return [np.column_stack([(l + r) / 2 + s * (r - l) / 2, np.full(n, y), d + c * h]) for y, l, r, h, d in rows]


def branch(rows, n, power=2.0):
    """Tube along a limb in the picture plane: x, y, d, half width, half depth."""
    rows = np.asarray(rows, float)
    s, c = oval(n, power)
    rings = []
    for i, (x, y, d, w, h) in enumerate(rows):
        t = rows[min(i + 1, len(rows) - 1), :3] - rows[max(i - 1, 0), :3]
        t /= np.linalg.norm(t)
        side = np.array([t[1], -t[0], 0.0])
        side = side / max(np.linalg.norm(side), 1e-6)
        out = np.cross(side, t)
        out = out if out[2] >= 0 else -out
        rings.append(np.array([x, y, d]) - s[:, None] * side * w + c[:, None] * out * h)
    return rings


def pick(rows, lod, one, two):
    return rows if lod == 0 else [rows[i] for i in (one if lod == 1 else two)]


def box(g, part, x0, x1, y0, y1, d0, d1, power=5.0, soft=0.86):
    """Rounded pouch: a short upright tube with pinched ends."""
    if g.lod == 2:
        g.loft(part, column([(y1, x0, x1, (d1 - d0) / 2, (d0 + d1) / 2), (y0, x0, x1, (d1 - d0) / 2, (d0 + d1) / 2)], 4, 8.0))
        return
    mx, hw, md, hd = (x0 + x1) / 2, (x1 - x0) / 2, (d0 + d1) / 2, (d1 - d0) / 2
    rows = [(y1, soft), (y1 - 7, 1.0), (y0 + 9, 1.0), (y0, soft)]
    if g.lod:
        rows = [(y1, 1.0), (y0, 1.0)]
    g.loft(part, column([(y, mx - hw * k, mx + hw * k, hd * k, md) for y, k in rows], 8 if g.lod == 0 else 4, power))


def legs(g):
    rows = [  # bottom to top
        (1092, 466, 540, 46, -8), (1064, 455, 556, 56, -8), (1048, 440, 570, 66, -8), (1028, 431, 576, 74, -8),
        (998, 436, 570, 68, -6), (978, 450, 566, 66, -5), (955, 446, 574, 70, -3), (900, 468, 580, 66, 6), (850, 466, 600, 74, 10),
        (790, 468, 612, 80, 12), (740, 474, 622, 82, 12), (690, 498, 626, 80, 8),
    ]
    rows = pick(rows, g.lod, (0, 3, 5, 7, 9, 11), (0, 3, 7, 11))
    g.loft("leg", column(rows, g.limb, 2.2), (False, False))
    if g.lod < 2:
        box(g, "cargo", 446, 524, 770, 884, -26, 86, 3.6, 0.88)
        if g.lod == 0:
            box(g, "cargo", 442, 530, 760, 792, -28, 91, 3.6, 0.93)


def foot(n, cx, half, back, front, y):
    s, c = oval(n, 2.8)
    d = (front + back) / 2 + c * (front - back) / 2
    along = np.clip((d + 60) / 200, 0, 1)
    return np.column_stack([cx - 14 * along + s * half * (0.86 + 0.14 * along), np.full(n, float(y)), d])


def boots(g):
    n = [16, 5, 4][g.lod]
    sole = [(503, 62, -58, 136, 1228), (502, 72, -65, 148, 1218), (502, 72, -65, 148, 1196), (503, 66, -60, 141, 1186)]
    upper = [  # centre x, half width, back, front, y
        (503, 65, -58, 137, 1192), (503, 63, -56, 130, 1166), (504, 59, -55, 108, 1146), (503, 52, -53, 74, 1126),
        (502, 48, -52, 56, 1104), (501, 48, -53, 50, 1078), (501, 51, -56, 53, 1056),
    ]
    sole = pick(sole, g.lod, (1, 2), ())
    upper = pick(upper, g.lod, (0, 2, 4, 6), (0, 3, 6))
    if g.lod == 0:
        g.loft("boot", [foot(n, *row) for row in sole], (True, True))
        g.loft("boot", [foot(n, *row) for row in upper], (False, True))
    else:
        # The far boots are one closed volume, so no seam can open above the sole.
        rows = [(503, 66, -60, 138, 1228), (502, 71, -63, 146, 1200)] + upper[2:]
        g.loft("boot", [foot(n, *row) for row in rows], (True, True))


def arms(g):
    sleeve = [  # cuff to shoulder
        (386, 600, -16, 36, 36), (388, 592, -16, 51, 51), (394, 574, -17, 52, 52), (401, 558, -17, 46, 46),
        (403, 552, -17, 40, 40), (414, 526, -18, 44, 44), (438, 482, -18, 48, 48), (461, 440, -18, 50, 52),
        (488, 396, -16, 56, 58), (506, 378, -13, 57, 60), (528, 367, -10, 50, 56), (552, 362, -8, 32, 40),
    ]
    fore = [(400, 562, -17, 30, 30), (385, 596, -16, 31, 30), (370, 626, -13, 25, 24), (358, 650, -10, 22, 21)]
    sleeve = pick(sleeve, g.lod, (0, 2, 4, 6, 8, 10, 11), (0, 2, 6, 9, 11))
    fore = pick(fore, g.lod, (0, 1, 3), (0, 3))
    g.loft("sleeve", branch(sleeve, g.limb, 2.2), (g.lod == 0, True))
    g.loft("forearm", branch(fore, g.limb), (False, False))
    if g.lod == 2:
        g.loft("glove", branch([(366, 628, -12, 30, 24), (338, 690, -8, 44, 24), (318, 772, -6, 26, 9)], 4), (True, True))
        return
    # Gauntlet, palm and four separate fingers with a thumb.
    palm = [(368, 624, -13, 26, 24), (363, 638, -12, 36, 29), (356, 655, -11, 31, 26), (349, 668, -10, 33, 24),
            (338, 692, -8, 43, 23), (329, 716, -7, 42, 21), (325, 728, -7, 30, 15)]
    g.loft("glove", branch(pick(palm, g.lod, (0, 2, 4, 6), ()), g.limb, 2.5), (True, True))
    fingers = [  # x, y, d, radius
        [(368, 672, 4, 18), (392, 696, 14, 15), (404, 718, 18, 13.5), (408, 732, 19, 8)],
        [(354, 712, 6, 15), (357, 744, 12, 14), (356, 764, 12, 13), (354, 777, 10, 8)],
        [(337, 718, -4, 15), (334, 755, 1, 14), (326, 778, 0, 13), (321, 791, -2, 8)],
        [(322, 715, -16, 14), (311, 749, -13, 13), (303, 769, -14, 12), (298, 782, -16, 7)],
        [(313, 704, -27, 12), (297, 728, -27, 11), (290, 746, -28, 10), (286, 758, -29, 6)],
    ]
    if g.lod:
        fingers = [[(368, 672, 4, 18), (408, 732, 19, 9)], [(340, 712, -4, 34), (312, 784, -4, 14)]]
    for row in fingers:
        if not g.lod:
            x, y, d, r = row[0]
            root = ((x + 342) / 2, (y + 684) / 2, (d - 10) / 2, r * 0.9)
            row = [root] + row
        g.loft("glove", branch([(x, y, d, r * 1.16, r * 1.1) for x, y, d, r in row], g.finger if g.lod == 0 else 4), (True, True))


def collar(g):
    """A folded shirt collar: it stands round the neck and falls in two points beside the open throat."""
    degrees = np.array([14, 32, 58, 90, 135, 180, 225, 270, 302, 328, 346], float)
    t = np.radians(degrees)
    front = np.minimum(degrees, 360 - degrees)

    def ring(radius, y, depth):
        r = np.interp(front, [14, 32, 58, 90, 180], radius)
        return np.column_stack([MID + np.sin(t) * r, np.interp(front, [14, 32, 58, 90, 180], y), -6 + np.cos(t) * r * depth])

    rows = [
        ring([40, 46, 48, 48, 46], [318, 306, 292, 284, 280], 1.0),
        ring([44, 56, 62, 58, 54], [314, 298, 284, 276, 272], 1.4),
        ring([34, 66, 72, 70, 66], [352, 374, 334, 310, 303], 1.85),
        ring([30, 46, 56, 56, 52], [346, 356, 328, 312, 310], 1.7),
    ]
    faces, n = [], len(t)
    for j in range(len(rows) - 1):
        for i in range(n - 1):
            a, b = j * n + i, j * n + i + 1
            faces += [(a, b + n, b), (a, a + n, b + n)]
    # Both sides of the cloth show at the open throat.
    faces += [(a, c, b) for a, b, c in faces]
    verts = np.concatenate(rows)
    half = len(faces) // 2
    g.add("collar", verts, faces[:half])
    g.add("collar", verts - [0, 0, 1.5], faces[half:])


def flag_patch(g):
    """The shoulder flag lies on the sleeve, wrapped over its upper outer side."""
    a, b = np.array([(461, 440, -18), (506, 378, -13)], float)
    along = (b - a) / np.linalg.norm(b - a)
    side = np.array([along[1], -along[0], 0])
    side /= np.linalg.norm(side)
    out = np.cross(side, along)
    out = out if out[2] >= 0 else -out
    rows = []
    for u in (0.2, 0.55, 0.9):
        centre = a + (b - a) * u
        radius = 58 + 5 * u
        rows.append([centre + side * np.sin(v) * radius * 1.02 + out * np.cos(v) * radius * 1.07 for v in np.radians([20, 45, 70])])
    verts = np.array(rows).reshape(-1, 3)
    faces = []
    for j in range(2):
        for i in range(2):
            p = j * 3 + i
            faces += [(p, p + 1, p + 4), (p, p + 4, p + 3)]
    faces = np.array(faces)
    tri = verts[faces]
    normal = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    # The painting's y runs down, so outward winding points its cross product inwards.
    if np.einsum("ij,j->i", normal, out).sum() > 0:
        faces = faces[:, ::-1]
    g.add("flag", verts, faces)


def trunk(g):
    pelvis = [(752, 508, 744, 62, 8), (712, 496, 756, 82, 8), (668, 502, 750, 82, 6), (636, 508, 744, 80, 4)]
    g.loft("pelvis", column(pick(pelvis, g.lod, (0, 1, 3), (0, 3)), g.round, 2.4), (True, False))
    belt = [(652, 501, 751, 86, 3), (647, 500, 752, 91, 3), (621, 500, 752, 91, 3), (614, 503, 749, 86, 3)]
    if g.lod < 2:
        g.loft("belt", column(pick(belt, g.lod, (1, 2), ()), g.round, 2.6), (False, False))
    shirt = [
        (640, 508, 744, 76, 2), (560, 506, 746, 74, 0), (470, 498, 754, 74, -2), (410, 494, 758, 72, -4),
        (366, 490, 762, 70, -8), (338, 516, 736, 62, -9), (312, 556, 696, 46, -8),
    ]
    g.loft("shirt", column(pick(shirt, g.lod, (0, 3, 6), (0, 3, 6)), g.round, 2.4), (False, True))
    vest = [  # plate carrier
        (614, 500, 752, 92, 1), (604, 490, 762, 103, 2), (540, 488, 764, 110, 4), (470, 494, 758, 112, 5),
        (420, 508, 744, 108, 4), (384, 522, 730, 98, -1), (362, 542, 710, 82, -8),
    ]
    g.loft("vest", column(pick(vest, g.lod, (0, 1, 3, 6), (1, 3, 6)), g.round, 3.6), (True, True))
    # Five small pouches sit tight under the carrier.
    if g.lod == 0:
        for k in range(-2, 3):
            box(g, "pouch", MID + 52 * k - 25, MID + 52 * k + 25, 514 + 3 * abs(k), 598, 76 - 8 * abs(k), 162 - 6 * k * k, 4.5, 0.9)
    else:
        box(g, "pouch", 498, 754, 516, 598, 60, 142)
    if g.lod < 2:
        box(g, "sidepouch", 486, 524, 562, 632, -26, 46, 4.0, 0.88)
        box(g, "sidepouch", 728, 766, 562, 632, -26, 46, 4.0, 0.88)
    if g.lod == 0:
        # Holster pair behind the right hip, folded map at the left.
        box(g, "holster", 478, 508, 548, 655, -66, -32, 4.0, 0.84)
        box(g, "holster", 488, 514, 562, 640, -92, -64, 4.0, 0.84)
        box(g, "map", 744, 764, 532, 600, 18, 58, 8.0, 0.95)
        box(g, "pouch", 560, 692, 505, 592, -124, -90)
    if g.lod < 2:
        start = len(g.v), len(g.f)
        strap = [(556, 440, 108, 27, 14), (548, 380, 103, 28, 15), (540, 334, 68, 30, 17), (536, 312, 14, 31, 17),
                 (539, 318, -44, 30, 16), (548, 362, -94, 28, 15), (556, 420, -108, 27, 14)]
        g.loft("strap", branch(pick(strap, g.lod, (0, 3, 6), ()), 8 if g.lod == 0 else 4, 3.5), (True, True))
        g.mirror(*start)
    if g.lod == 0:
        collar(g)
    neck = [(352, 582, 670, 44, -4), (300, 584, 668, 41, -4), (262, 586, 666, 40, -6)]
    g.loft("neck", column(pick(neck, g.lod, (0, 2), (0, 2)), g.limb), (False, False))


FACE = np.array([  # y, half width, front depth of the skull
    (100, 80, 80), (135, 88, 98), (165, 93, 108), (190, 95, 107), (215, 92, 106), (238, 84, 104),
    (256, 79, 102), (272, 70, 100), (286, 55, 96), (297, 36, 84), (303, 14, 64),
], float)
FACE_D = -8.0


def face_front(x, y):
    w, b = np.interp(y, FACE[:, 0], FACE[:, 1]), np.interp(y, FACE[:, 0], FACE[:, 2])
    u = x - MID
    d = FACE_D + (b - FACE_D) * np.clip(1 - (abs(u) / np.maximum(w, 1)) ** 2.4, 0, 1) ** (1 / 2.4)
    bump = lambda cx, cy, sx, sy: np.exp(-(((abs(u) - cx) / sx) ** 2) - ((y - cy) / sy) ** 2)
    d += 29 * bump(0, 224, 17, 14) + 6 * bump(0, 206, 9, 18)
    d -= 8 * bump(45, 190, 24, 17)
    d += 7 * bump(44, 158, 34, 9) + 3 * bump(52, 232, 22, 16)
    d += 6 * bump(0, 280, 24, 11)
    return d


def head(g):
    ys = [
        [112, 135, 152, 166, 178, 190, 202, 214, 224, 232, 242, 251, 260, 270, 280, 290, 299],
        [112, 160, 195, 230, 270, 299], [112, 200, 299],
    ][g.lod]
    angles = np.radians([
        [-180, -145, -112, -86, -66, -50, -36, -24, -13, -4, 4, 13, 24, 36, 50, 66, 86, 112, 145],
        [-180, -110, -55, 0, 55, 110], [-135, -45, 45, 135],
    ][g.lod])
    rows = []
    for y in ys[::-1]:
        w = np.interp(y, FACE[:, 0], FACE[:, 1])
        s = np.sin(angles)
        x = MID + np.sign(s) * abs(s) ** (2 / 2.4) * w
        d = face_front(x, y)
        behind = np.cos(angles) < -1e-6
        back = np.interp(y, [100, 200, 240, 270, 303], [92, 96, 80, 55, 30])
        d[behind] = FACE_D + np.cos(angles[behind]) * back
        rows.append(np.column_stack([x, np.full(len(x), float(y)), d]))
    g.loft("face", rows, (True, True))
    if g.lod < 1:
        for x in (MID - 101, MID + 101):
            g.loft("ear", column([(246, x - 8, x + 8, 9, -14), (232, x - 15, x + 15, 17, -12), (208, x - 17, x + 17, 20, -14), (192, x - 9, x + 9, 11, -15)], 8 if g.lod == 0 else 4))
    # A full mop of curls fills the helmet at the temples, ears and nape.
    mop = [(268, 552, 700, 40, -44), (244, 518, 734, 56, -48), (206, 501, 751, 66, -50), (162, 500, 752, 74, -44),
           (120, 516, 736, 74, -34), (84, 556, 696, 54, -26)]
    mop = pick(mop, g.lod, (0, 2, 5), (0, 2, 5))
    g.loft("curl", column(mop, [11, 5, 4][g.lod], 2.4), (True, True))
    if g.lod:
        return
    curls = [  # x from the middle, y, d, radius
        (-112, 176, 18, 24), (-106, 160, -8, 27), (-120, 222, -34, 23), (-94, 236, -54, 27),
        (-64, 248, -76, 29), (-22, 254, -88, 30), (-90, 196, -72, 32), (-46, 214, -92, 34), (-66, 150, 80, 19),
    ]
    curls = [(x, y, d, r) for x, y, d, r in curls] + [(-x, y + 3, d, r) for x, y, d, r in curls]
    for i, (x, y, d, r) in enumerate(curls):
        flick = (1 if x > 0 else -1) * (0.35 + 0.3 * (i % 3))
        s, c = oval(6, start=i * 0.4)
        rows = [(1.2, 0.22, 0.9), (0.6, 0.9, 0.3), (-0.3, 1.08, 0.0), (-0.95, 0.55, 0.0)]
        g.loft("curl", [np.column_stack([MID + x + s * r * k + lean * flick * r, np.full(6, y + r * h), d + c * r * k * 0.82]) for h, k, lean in rows])


def helmet(g):
    n = [26, 8, 6][g.lod]
    t = np.arange(n) * 2 * np.pi / n  # zero faces the viewer
    turn = np.abs(np.degrees(np.arctan2(np.sin(t), np.cos(t))))
    rim = np.interp(turn, [0, 35, 58, 75, 100, 130, 180], [142, 145, 162, 192, 208, 206, 200])
    levels = [[0.025, 0.1, 0.24, 0.4, 0.57, 0.74, 0.88, 1.0], [0.08, 0.4, 1.0], [0.06, 0.45, 1.0]][g.lod]
    s, c = np.sin(t), np.cos(t)
    k = 2 / 2.25

    def ring(level, grow=1.0, lift=0.0):
        y = 20 + (rim - 20) * level
        w = np.interp(y, [20, 34, 52, 75, 108, 150, 215], [22, 74, 104, 122, 134, 138, 138]) * grow
        front = np.interp(y, [20, 34, 52, 75, 108, 150], [20, 68, 98, 116, 130, 132]) * grow
        back = np.interp(y, [20, 34, 52, 75, 108, 150, 215], [-40, -88, -116, -134, -146, -150, -144]) * grow
        mid = -10.0
        d = mid + np.sign(c) * abs(c) ** k * np.where(c >= 0, front - mid, mid - back)
        return np.column_stack([MID + np.sign(s) * abs(s) ** k * w, y - lift, d])

    rows = [ring(v) for v in levels[::-1]]
    if g.lod == 0:
        # A rolled edge gives the shell its thickness.
        rows = [ring(1.0, 0.94, 3), ring(1.0, 1.02), ring(0.93, 1.04), ring(0.87, 1.0)] + [ring(v) for v in levels[-3::-1]]
    # The far shells are closed flat; up close a dark liner leaves no daylight above the head.
    g.loft("helmet", rows, (g.lod == 1, True))
    if g.lod == 0:
        # Seen from below and above alike, so both windings.
        rim_ = ring(1.0, 0.96, 3)
        for side, sag in ((1, 0.0), (-1, 1.0)):
            verts = np.vstack([rim_, rim_.mean(0) - [0, 34, 0]]) - [0, sag, 0]
            g.add("liner", verts, [(n, i, (i + 1) % n)[::side] for i in range(n)])
    if g.lod == 0:
        # The webbing band stands proud of the cover.
        g.loft("band", [ring(0.8, 1.02), ring(0.78, 1.07), ring(0.64, 1.07), ring(0.62, 1.01)], (False, False))
    if g.lod < 2:
        box(g, "mount", 601, 651, 62, 122, 108, 144, 6.0, 0.86)
        for x in (MID - 133, MID + 133) if g.lod == 0 else ():
            box(g, "rail", x - 7, x + 7, 96, 140, -48, 24, 4.0)


def sculpt(lod):
    g = Sculpt(lod)
    start = len(g.v), len(g.f)
    legs(g)
    boots(g)
    arms(g)
    g.mirror(*start)
    trunk(g)
    head(g)
    helmet(g)
    if lod == 0:
        flag_patch(g)
    twin = np.array([g.twin.get(i, -1) for i in range(len(g.f))])
    return np.array(g.v), np.array(g.f), np.array(g.part), twin


def proportion(points, part):
    """Toward the target's chunkier build: big gloves, thick arms, heavy boots."""
    out = points.copy()
    side = np.where(points[:, 0] < MID, 1, -1)
    x = MID - (MID - points[:, 0]) * side
    p = np.column_stack([x, points[:, 1], points[:, 2]])
    arm = np.isin(part, ["sleeve", "forearm", "flag"])
    line = np.array([(520, 362, -14), (430, 500, -18), (362, 645, -11)], float)
    best = np.full(len(p), np.inf)
    spot, down = np.zeros_like(p), np.zeros(len(p))
    for i in range(2):
        axis = line[i + 1] - line[i]
        t = np.clip((p - line[i]) @ axis / (axis @ axis), 0, 1)
        at = line[i] + t[:, None] * axis
        far = np.linalg.norm(p - at, axis=1)
        take = far < best
        best[take], spot[take], down[take] = far[take], at[take], i + t[take]
    thick = spot + (p - spot) * (1.24 + 0.12 * np.clip(down, 0, 1))[:, None]
    glove = part == "glove"
    thick[glove] = line[2] + (p[glove] - line[2]) * 1.24
    # Sleeves are rolled higher than in the painting, baring a strong forearm.
    forearm = part == "forearm"
    thick[forearm] = spot[forearm] + (p - spot)[forearm] * 1.46
    lower = (arm & (down > 1.0)) | glove
    lower &= ~glove
    wanted = np.where(forearm, np.interp(down, [1.55, 2.0], [1.34, 2.0]), np.interp(down, [1.0, 1.7], [1.0, 1.44]))
    elbow, wrist = line[1], line[2]
    thick[lower] += (wanted - down)[lower][:, None] * (wrist - elbow)
    move = arm | glove
    out[move] = thick[move]
    out[move, 0] = MID - (MID - thick[move, 0]) * side[move]
    boot = part == "boot"
    out[boot, 0] = MID - (MID - (500 + (x[boot] - 496) * 1.16)) * side[boot]
    out[boot, 2] = points[boot, 2] * 1.06
    out[boot, 1] = SOLE - (SOLE - points[boot, 1]) * 1.08
    # Broad shoulders: the chest and arms spread from the spine.
    upper = np.isin(part, ["shirt", "vest", "strap", "collar", "pouch", "sidepouch", "holster", "map", "flag", "sleeve", "forearm", "glove", "belt"])
    wide = np.interp(points[:, 1], [300, 370, 620], [1.0, 1.18, 1.16])
    out[upper, 0] = MID + (out[upper, 0] - MID) * wide[upper]
    out[upper, 2] *= 1.1
    legs_ = np.isin(part, ["leg", "cargo"])
    wide_leg = 530 + (x[legs_] - 540) * 1.34
    # The knees and cuffs keep a slit of daylight between them.
    gap = 7 * np.clip((points[legs_, 1] - 720) / 60, 0, 1)
    out[legs_, 0] = MID - (MID - np.minimum(wide_leg, MID - gap)) * side[legs_]
    out[legs_, 2] *= 1.2
    return out


def space(points):
    """Painting pixels to the scan space the exporter reads: X to the viewer's right, Y up, Z forward."""
    return np.column_stack([(points[:, 0] - MID) / TALL, (SOLE - points[:, 1]) / TALL, points[:, 2] / TALL])
