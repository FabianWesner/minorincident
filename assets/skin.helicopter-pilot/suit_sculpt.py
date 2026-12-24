"""Low-poly body of the living firefighter, lofted ring by ring.

Points are (x, y, d) in pixels of a 1024 x 1536 front view: x to the viewer's right, y down,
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
SIDES = [(28, 14, 7, 5, 40), (8, 5, 3, 3, 8), (5, 4, 3, 3, 6)]


class Sculpt(lofts.Sculpt):
    """`local` holds -1..1 across a raised piece, for its stitching."""

    def __init__(self, lod):
        self.lod = lod
        self.round, self.limb, self.finger, self.lock, self.lathe = SIDES[lod]
        self.v, self.f, self.part, self.shape, self.local = [], [], [], [], []

    def pad(self):
        self.local += [[0.0, 0.0]] * (len(self.v) - len(self.local))

    def mirror(self, start_v, start_f):
        self.pad()
        base = len(self.v)
        for x, y, d in self.v[start_v:base]:
            self.v.append([2 * MID - x, y, d])
        self.part += self.part[start_v:base]
        self.local += self.local[start_v:base]
        self.f += [[a - start_v + base, c - start_v + base, b - start_v + base] for a, b, c in self.f[start_f:]]

    def relief(self, part, at, across, along, lift, cells, corner=0.86, belly=0.0, root=3):
        """A pad raised over the surface `at(u, v)`, with a skirt down to it."""
        self.pad()
        nu, nv = cells
        us, vs = np.linspace(-1, 1, nu + 1), np.linspace(-1, 1, nv + 1)
        U = lambda a: np.mean(across) + a * (across[1] - across[0]) / 2
        V = lambda b: np.mean(along) + b * (along[1] - along[0]) / 2
        base = len(self.v)
        top, foot = [], []
        for b in vs:
            for a in us:
                k = corner if abs(b) == 1 else 1
                u, v = U(a * k), V(b)
                p = at(u, v)
                eu, ev = (across[1] - across[0]) * 0.02, (along[1] - along[0]) * 0.02
                n = np.cross(at(u + eu, v) - at(u - eu, v), at(u, v + ev) - at(u, v - ev))
                n /= max(np.linalg.norm(n), 1e-9)
                top.append((p, n, a, b))
        # Outwards: away from the axis the caller's surface wraps.
        p, n = top[0][:2]
        sign = np.sign(n @ (p - self.core(p))) or 1
        for p, n, a, b in top:
            self.v.append((p + sign * n * (lift + belly * (1 - a * a) * (1 - b * b))).tolist())
            self.local.append([a, b])
        edge = [i for i in range(nu + 1)] + [j * (nu + 1) + nu for j in range(1, nv + 1)]
        edge += [nv * (nu + 1) + i for i in range(nu - 1, -1, -1)] + [j * (nu + 1) for j in range(nv - 1, 0, -1)]
        for i in edge:
            p, n, a, b = top[i]
            self.v.append((p - sign * n * root).tolist())
            self.local.append([a, b])
        self.part += [part] * (len(self.v) - base)
        faces = []
        for j in range(nv):
            for i in range(nu):
                a = j * (nu + 1) + i
                faces += [(a, a + 1, a + nu + 2), (a, a + nu + 2, a + nu + 1)]
        skirt = (nu + 1) * (nv + 1)
        for k in range(len(edge)):
            m = (k + 1) % len(edge)
            faces += [(edge[k], skirt + k, skirt + m), (edge[k], skirt + m, edge[m])]
        q = np.array(self.v[base:])
        tri = q[np.array(faces[0])]
        # With y running down, an outward face has its pixel normal towards the body.
        flip = np.cross(tri[1] - tri[0], tri[2] - tri[0]) @ (top[0][1] * sign) > 0
        self.f += [[base + a, base + (c if flip else b), base + (b if flip else c)] for a, b, c in faces]


def shell(rings):
    """Point on a lofted tube: u is the turn (0 in front, a quarter to the viewer's right), v the ring."""
    r = np.asarray(rings, float)
    m, n = r.shape[:2]

    def at(u, v):
        a, b = (u % 1) * n, np.clip(v, 0, m - 1.001)
        i, j = int(a) % n, int(b)
        fu, fv = a - int(a), b - j
        row = lambda k: r[k, i] * (1 - fu) + r[k, (i + 1) % n] * fu
        return row(j) * (1 - fv) + row(j + 1) * fv

    return at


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


LEG = [
    (1374, 296, 416, 54, -10), (1398, 280, 432, 72, -9), (1392, 275, 437, 77, -9), (1368, 276, 436, 76, -10), (1358, 283, 429, 69, -10),
    (1320, 274, 432, 74, -10), (1278, 284, 424, 65, -10), (1235, 283, 432, 66, -10), (1190, 292, 438, 65, -8), (1140, 304, 451, 66, -6),
    (1095, 312, 466, 72, -2), (1040, 320, 476, 72, -2), (960, 332, 488, 74, 0), (880, 344, 506, 76, 0), (820, 372, 512, 74, -1),
]


def legs(g):
    g.loft("leg", column(pick(LEG, g, (1, 5, 8, 10, 12, 14), (1, 8, 10, 14)), g.limb + 2 * (g.lod == 0), 2.3), (False, False))
    if g.lod:
        return
    rows = LEG[2:]
    at = shell(column(rows, 64, 2.3))
    ys = [r[0] for r in rows][::-1]
    down = lambda u, y: at(u, float(np.interp(y, ys, range(len(rows))[::-1])))
    g.core = lambda p: np.array([390, p[1], 0])
    g.relief("pad", down, (-0.135, 0.135), (1012, 1162), 7, (4, 5), belly=5)
    # Bellows pocket on the outer thigh with its flap.
    g.relief("pocket", down, (-0.36, -0.15), (942, 1048), 12, (3, 3), 0.94, 7)
    g.relief("flap", down, (-0.375, -0.135), (916, 962), 20, (3, 1), 0.96)


def foot(n, half_w, back, front, y):
    """Footprint ring: a round toe, a squarer heel."""
    s, c = oval(n, 2.6)
    mid, half = (front + back) / 2, (front - back) / 2
    d = mid + c * half
    along = np.clip((d - back) / (front - back), 0, 1)
    x = 346 - 8 * along + s * half_w * (0.9 + 0.12 * np.sin(np.pi * along))
    return np.column_stack([x, np.full(n, float(y)), d])


def boots(g):
    n = [18, 6, 4][g.lod]
    # A thick lug sole that stands proud of the upper.
    sole = [(76, -108, 172, 1495), (87, -120, 188, 1487), (88, -121, 190, 1466), (84, -116, 185, 1457), (74, -104, 172, 1452)]
    upper = [
        (79, -108, 176, 1456), (82, -108, 177, 1444), (81, -106, 168, 1428), (76, -104, 144, 1414), (72, -101, 112, 1405),
        (68, -98, 80, 1396), (63, -92, 60, 1384), (60, -86, 54, 1350),
    ]
    g.loft("sole", [foot(n, *r) for r in pick(sole, g, (0, 2, 4), (0, 3))], (True, False))
    g.loft("boot", [foot(n, *r) for r in pick(upper, g, (0, 2, 4, 7), (0, 3, 7))], (False, True))


SLEEVE = [
    (412, 468, -6, 8, 14), (394, 470, -6, 30, 36), (370, 486, -6, 50, 53), (338, 520, -8, 56, 57), (312, 574, -8, 51, 53),
    (290, 612, -8, 53, 54), (266, 658, -6, 48, 49), (240, 700, -3, 49, 50), (227, 722, -2, 53, 54), (212, 748, -1, 53, 54), (206, 760, 0, 40, 40),
]


def arms(g):
    n = g.limb
    # x, y, d, half width, half depth: shoulder down to the cuff roll.
    g.loft("sleeve", branch(pick(SLEEVE, g, (0, 2, 4, 6, 9), (0, 2, 5, 9))[::-1], n), (True, True))
    if g.lod == 0:
        at = shell(branch(SLEEVE, 48))
        g.core = lambda p: np.array([np.interp(p[1], [470, 520, 574, 612], [390, 338, 312, 290]), p[1], -8])
        g.relief("patch", at, (0.13, 0.35), (2.35, 3.75), 6, (3, 2))
    palm = [
        (220, 738, 0, 37, 35), (207, 764, 0, 39, 33), (193, 792, 2, 51, 34), (178, 826, 2, 59, 32), (166, 858, -2, 55, 28), (160, 878, -6, 40, 19),
    ]
    # Relaxed fingers curl towards the palm.
    fingers = [
        [(198, 836, 0, 14, 13), (204, 870, 5, 19, 18), (207, 900, -4, 18.5, 17.5), (205, 918, -26, 17, 16), (202, 904, -47, 15, 14), (202, 882, -52, 11, 10)],
        [(177, 846, 0, 14, 13), (177, 882, 5, 19, 18), (178, 914, -5, 18.5, 17.5), (176, 933, -29, 17, 16), (174, 917, -51, 15, 14), (174, 893, -56, 11, 10)],
        [(156, 846, 0, 14, 13), (150, 879, 3, 18.5, 17.5), (148, 908, -7, 18, 17), (148, 925, -30, 16, 15), (148, 909, -51, 14.5, 13.5), (149, 887, -56, 10.5, 10)],
        [(140, 836, -2, 13, 12), (128, 863, -2, 17, 16), (124, 887, -10, 16, 15), (125, 901, -29, 14.5, 14), (128, 887, -46, 13, 12), (130, 868, -50, 9.5, 9)],
        [(196, 780, 0, 20, 19), (222, 812, 10, 20, 19), (238, 838, 8, 18.5, 17), (241, 860, -4, 15.5, 14.5), (238, 868, -14, 8, 8)],
    ]
    if g.lod:
        # Far away the fingers close to one mitten beside the thumb.
        mitten = [(214, 745, 0, 38, 35), (180, 826, 2, 58, 31), (166, 890, 0, 50, 24), (164, 934, -24, 38, 18)]
        g.loft("glove", branch((mitten if g.lod == 1 else mitten[:2] + mitten[3:])[::-1], [0, 6, 4][g.lod]), (True, True))
        if g.lod == 1:
            g.loft("glove", branch([fingers[4][i] for i in (3, 2, 0)], 4), (True, False))
        return
    g.loft("glove", branch(palm[::-1], n + 2), (True, True))
    for row in fingers:
        g.loft("glove", branch(row[::-1], g.finger), (True, False))
    at = shell(branch(palm, 48))
    g.core = lambda p: np.array([p[0], p[1], -60])
    g.relief("guard", at, (-0.1, 0.1), (1.75, 3.35), 6, (2, 2))


TORSO = [
    # y, half width, front depth, back depth
    (896, 192, 118, -112), (906, 206, 130, -124), (898, 211, 135, -129), (850, 205, 131, -124), (790, 188, 122, -116), (735, 170, 114, -108),
    (690, 170, 114, -108), (630, 173, 118, -110), (560, 172, 121, -112), (500, 176, 115, -112), (455, 176, 98, -106), (424, 160, 76, -94), (396, 122, 56, -76),
]


def torso_at(across, y, back=False, off=0.0):
    """Jacket surface `across` pixels from the middle."""
    ys = [r[0] for r in TORSO[2:]][::-1]
    w, f, b = (np.interp(y, ys, [r[k] for r in TORSO[2:]][::-1]) for k in (1, 2, 3))
    bow = np.clip(1 - (abs(across) / w) ** 2.5, 0, 1) ** 0.4
    half = (f - b) / 2 * bow
    return np.array([MID + across, y, (f + b) / 2 + (-half - off if back else half + off)])


def jacket(g):
    rows = pick(TORSO, g, (1, 3, 5, 7, 9, 11, 12), (1, 6, 10))
    rings = column([(y, MID - w, MID + w, (f - b) / 2, (f + b) / 2) for y, w, f, b in rows], g.round, 2.5)
    g.loft("jacket", rings, (True, True))
    # Stand-up collar: open at the zip, its points folded wide. Outside up, over the lip, inside down.
    # start angle, half width, front, back, height in front, height behind
    band = [
        (0.16, 112, 88, -78, 462, 410), (0.40, 126, 84, -84, 396, 376), (0.60, 154, 88, -94, 352, 340), (0.64, 153, 84, -92, 343, 332),
        (0.62, 141, 76, -84, 350, 340), (0.42, 112, 70, -72, 398, 380), (0.18, 98, 76, -64, 458, 412),
    ]
    band = pick(band, g, (0, 2, 5), (0, 2, 5))
    n = [26, 9, 5][g.lod]
    skin = []
    for start, w, f, b, front, behind in band:
        t = np.linspace(start, 2 * np.pi - start, n)
        s, c = np.sin(t), np.cos(t)
        k = np.clip(c, 0, 1) ** 1.3
        x = MID + np.sign(s) * abs(s) ** 0.8 * w
        skin.append(np.column_stack([x, front * k + behind * (1 - k), (f + b) / 2 + np.sign(c) * abs(c) ** 0.8 * (f - b) / 2]))
    skin.append(skin[0])
    g.pad()
    g.loft("collar", skin, (False, False), closed=False)
    for ring in range(len(band) + 1):
        g.local += [[a, min(ring, 7 - ring) / 3] for a in np.linspace(-1, 1, n)]
    # Close the two front edges of the fold.
    for column_, turn in ((0, 1), (n - 1, -1)):
        base = len(g.v)
        edge = [r[column_] for r in skin[:-1]]
        g.v += [p.tolist() for p in edge]
        g.part += ["collar"] * len(edge)
        g.local += [[1, 1]] * len(edge)
        for i in range(1, len(edge) - 1):
            a, b, c = 0, i, i + 1
            tri = np.array([edge[a], edge[b], edge[c]])
            out = np.cross(tri[1] - tri[0], tri[2] - tri[0]) @ (skin[1][column_] - skin[1][column_ + turn])
            g.f.append([base + a, base + (c if out > 0 else b), base + (b if out > 0 else c)])


def strap_path(across):
    """Over the shoulder: from the belt in front to the belt behind."""
    front = [torso_at(across, y) for y in (703, 650, 580, 510, 460, 428, 404)]
    back = [torso_at(across * 0.94, y, True) for y in (404, 428, 470, 530, 600, 660, 703)]
    top = [front[-1] * (1 - t) + back[0] * t + [0, -15, 0] for t in (0.25, 0.5, 0.75)]
    return np.array(front + top + back)


def gear(g):
    """Harness, belt and the things that hang on them."""
    if g.lod == 2:
        return
    n = [16, 6][g.lod]
    s, c = oval(n)
    d = torso_at(-98, 585)[2]
    disc = lambda rows: [np.column_stack([MID - 98 + s * r, 585 + c * r, np.full(n, d + k)]) for r, k in rows]
    g.loft("lamp", disc([(38, 4), (45, 14), (45, 40), (40, 45), (34, 45), (32, 38)]) if g.lod == 0 else disc([(42, 4), (44, 42)]), (False, True))
    def box(part, across, y, w, h, deep, sunk=4):
        x, z = MID + across, torso_at(across, y)[2]
        rows = ((-sunk, 1.0), (deep - 6, 1.0), (deep, 0.84)) if g.lod == 0 else ((-sunk, 1.0), (deep, 0.92))
        e = oval([16, 4][g.lod], 6)
        g.loft(part, [np.column_stack([x + e[0] * w * k, y + e[1] * h * k, np.full(len(e[0]), z + k2)]) for k2, k in rows], (False, True))
    box("radio", 100, 492, 29, 50, 42)
    box("torch", -92, 640, 34, 34, 20)
    if g.lod:
        return
    box("pouch", 100, 628, 25, 40, 30)
    ring = [(np.cos(a), np.sin(a)) for a in np.linspace(0, 2 * np.pi, 15)]
    g.loft("ring", branch([(MID - 98 + 18 * a, 482 + 23 * b, torso_at(-98, 482)[2] + 17 + 5 * b, 4.6, 4.6) for a, b in ring], 5), (False, False))
    antenna = [(MID + 114, 448, torso_at(100, 448)[2] + 22, 6, 6), (MID + 117, 400, torso_at(100, 420)[2] + 28, 4.5, 4.5)]
    g.loft("pouch", branch(antenna, 5), (False, True))
    g.core = lambda p: np.array([p[0], p[1], 0])
    for side in (-1, 1):
        path = strap_path(98 * side)

        def at(u, v):
            q = np.clip(v, 0, len(path) - 1.001)
            i = int(q)
            p = path[i] * (1 - q + i) + path[i + 1] * (q - i)
            # Lean with the jacket towards the flank.
            y = min(max(p[1], 404), 716)
            slope = torso_at(98 * side + 10, y)[2] - torso_at(98 * side - 10, y)[2]
            return p + np.array([u, 0, np.sign(p[2]) * slope / 20 * u * min(1, abs(p[2]) / 60)])

        g.relief("strap", at, (-25, 25), (0, len(path) - 1), 9, (1, 22), 1.0)
    g.relief("chest", lambda u, y: torso_at(u, y, off=6), (-92, 92), (518, 554), 7, (6, 1), 1.0)
    g.relief("chest", lambda u, y: torso_at(u, y, True, 6), (-92, 92), (462, 492), 7, (6, 1), 1.0)
    around = shell(column([(y, MID - w, MID + w, (f - b) / 2, (f + b) / 2) for y, w, f, b in ((738, 176, 119, -113), (694, 176, 119, -113))], 64, 2.5))
    belt = [[around(u, v) * [1, 1, 1] + [0, 0, 0] for u in np.arange(28) / 28] for v in (0, 0.02, 0.98, 0.999)]
    belt = np.array(belt)
    centre = np.array([MID, 0, 3])
    for k, grow in enumerate((0.97, 1.055, 1.055, 0.97)):
        belt[k][:, [0, 2]] = centre[[0, 2]] + (belt[k][:, [0, 2]] - centre[[0, 2]]) * grow
    g.loft("belt", belt, (False, False))
    g.relief("buckle", lambda u, y: torso_at(u, y, off=10), (-37, 37), (690, 743), 8, (2, 2), 0.96)
    g.relief("clip", lambda u, y: torso_at(u, y, off=12), (-33, 33), (514, 558), 9, (2, 2), 0.86, 4)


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
    knit = [(440, 436, 588, 74, 0), (400, 448, 576, 66, 0), (372, 458, 566, 56, -4)]
    if g.lod == 0:
        g.loft("neck", column(neck, g.limb), (False, False))
        g.loft("knit", column(knit, g.limb + 4), (False, False))
    else:
        # One closed plug keeps the throat shut far away.
        g.loft("knit", column([(440, 430, 594, 78, -4), (335, 452, 572, 56, -8)], [0, 6, 5][g.lod]), (False, True))


def ears(g):
    """One side; mirrored by the caller."""
    if g.lod < 2:
        n = [10, 5][g.lod]
        blob(g, "ear", (408, 281, -16), (16, 33, 22), n, [5, 3][g.lod])


# Locks under the brim on one side: x, y, d, radius.
FRINGE = [
    [(524, 172, 70, 20), (508, 196, 100, 24), (478, 210, 99, 17), (456, 208, 92, 2)],
    [(560, 168, 66, 22), (556, 196, 100, 24), (538, 218, 102, 15), (524, 220, 99, 2)],
    [(586, 172, 52, 22), (594, 198, 90, 22), (586, 222, 92, 13), (580, 228, 90, 2)],
    [(474, 170, 66, 22), (454, 192, 96, 22), (430, 208, 80, 16), (420, 226, 64, 2)],
    [(440, 176, 50, 24), (414, 204, 68, 22), (408, 232, 56, 14), (414, 256, 46, 2)],
    [(614, 180, 30, 24), (622, 212, 56, 20), (612, 240, 52, 11), (606, 250, 48, 2)],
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
    if g.lod == 2:
        cap[5] = (366, 84, 72)
    rings = []
    for y, w, h in pick(cap, g, (0, 2, 4, 5), (1, 3, 5))[::-1]:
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

    # From the hair under the brim, round its rolled edge, to the foot of the dome.
    rim = [(0.54, -2), (0.70, 6), (0.955, 12), (0.995, 14), (1.028, 4), (1.012, -8), (0.975, -11), (0.94, -6), (0.68, -13)]
    g.loft("brim", [disc(*r) for r in pick(rim, g, (1, 3, 5, 8), (1, 4, 8))], (False, False))
    ks = pick([0, 26, 44, 58, 92, 122, 146, 161, 170], g, (0, 3, 5, 7, 8), (0, 4, 8))
    g.loft("dome", [dome_point(t, k) for k in ks], (False, True))
    if g.lod < 2:
        # Comb from the plate over the crown down to the brim.
        path = np.array([dome_point(np.pi, k)[0] for k in (14, 70, 120, 152)] + [(MID, 38, DOME_D)] + [dome_point(0, k)[0] for k in (156, 136)])
        path = path if g.lod == 0 else path[[0, 2, 4, 6]]
        s, c = oval([6, 3][g.lod])
        rings = []
        for i in range(len(path)):
            t = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
            t /= np.linalg.norm(t)
            # Up and away from the crown, in the plane of the comb.
            up = np.array([0.0, -t[2], t[1]])
            up *= -np.sign(up[1] or 1)
            rings.append(path[i] + s[:, None] * [12, 0, 0] + c[:, None] * up * 10)
        g.loft("comb", rings, (True, True))
    shield(g)


# Outline of the front plate, clockwise in the painting.
SHIELD = [(512, 38), (548, 48), (584, 52), (598, 76), (594, 128), (578, 154), (512, 166), (446, 154), (430, 128), (426, 76), (440, 52), (476, 48)]


def shield_depth(x, y):
    """The plate follows the dome, standing a finger off it at the top."""
    front = np.array([dome_point(0, k)[0] for k in (165, 150, 130, 110, 90, 60, 30, 0)])
    return np.interp(y, front[:, 1], front[:, 2]) + np.interp(y, [40, 180], [26, 20]) - 20 * ((x - MID) / 84) ** 2


def shield(g):
    outline = np.array(SHIELD if g.lod < 2 else SHIELD[::2], float)
    centre = np.array([512.0, 112.0])
    rings = []
    for k, lift in pick([(0.97, -13), (1.02, -9), (1.02, -2), (0.95, 2), (0.66, 4), (0.33, 4)], g, (0, 2, 4), (0, 2)):
        p = centre + (outline - centre) * k
        rings.append(np.column_stack([p, shield_depth(p[:, 0], p[:, 1]) + lift]))
    g.loft("shield", rings, (True, True))
    if g.lod == 0:
        for x in (-1, 1):
            # A bolt with its bracket where the brim meets the shell.
            for angle, k in ((1.0, 20), (2.0, 20)):
                p = dome_point(np.array([x * angle]), k)[0]
                blob(g, "rivet", p, (9, 13, 13), 8, 4)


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
    g.pad()
    v, f = np.array(g.v), np.array(g.f)
    # A loft over an open turn closes on itself without area.
    area = np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1)
    return v, f[area > 1e-3], np.array(g.part), np.array(g.local)


TRUNK = ("jacket", "strap", "chest", "belt", "buckle", "clip", "ring", "pouch", "lamp", "torch", "radio", "collar", "knit")


def space(points, part):
    """Painting pixels to the scan space the exporter reads: X to the viewer's right, Y up, Z forward.

    The rig's chest joint sits a quarter up the trunk, the exporter takes it halfway. Shift the trunk's
    rows so belt and pockets keep their drawn height.
    """
    y = points[:, 1].copy()
    trunk = np.isin(part, TRUNK) & (y < 850)
    p = (850 - y[trunk]) / 486
    y[trunk] = 850 - 486 * np.where(p < 0.255, p / 0.51, 0.5 + (p - 0.255) / 1.49)
    return np.column_stack([(points[:, 0] - MID) / TALL, (SOLE - y) / TALL, points[:, 2] / TALL])
