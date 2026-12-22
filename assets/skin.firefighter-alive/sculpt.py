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
SIDES = [(24, 12, 6, 4, 26), (8, 5, 3, 3, 8), (5, 4, 3, 3, 5)]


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
        # paint.py lets both sides share one piece of the map.
        self.twins = start_v, base
        for x, y, d in self.v[start_v:base]:
            self.v.append([2 * MID - x, y, d])
        self.part += self.part[start_v:base]
        self.local += self.local[start_v:base]
        self.f += [[a - start_v + base, c - start_v + base, b - start_v + base] for a, b, c in self.f[start_f:]]

    def relief(self, part, at, across, along, lift, cells, corner=0.86, belly=0.0):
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
            self.v.append((p - sign * n * 3).tolist())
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


# Traced from the front and side paintings: y, left, right, half depth, centre depth.
LEG = [
    (1362, 284, 412, 58, -8), (1382, 274, 422, 74, -8), (1350, 268, 430, 82, -8), (1318, 268, 438, 80, -8), (1276, 279, 440, 72, -8),
    (1238, 275, 450, 82, -8), (1192, 285, 456, 76, -6), (1130, 296, 464, 80, -2), (1060, 306, 476, 84, 4), (980, 318, 488, 80, 2),
    (900, 330, 503, 80, 0), (820, 368, 512, 76, -1),
]


def legs(g):
    g.loft("leg", column(pick(LEG, g, (1, 4, 7, 11), (1, 7, 11)), g.limb + (g.lod == 0) * 2, 2.3), (False, False))
    if g.lod:
        return
    rows = LEG[1:]
    at = shell(column(rows, 64, 2.3))
    ys = [r[0] for r in rows][::-1]
    down = lambda u, y: at(u, float(np.interp(y, ys, range(len(rows))[::-1])))
    g.core = lambda p: np.array([400, p[1], 0])
    g.relief("pad", down, (-0.115, 0.105), (1030, 1164), 10, (2, 2), belly=7)
    # Bellows pocket on the outer thigh with its flap.
    g.relief("pocket", down, (-0.32, -0.09), (900, 1012), 10, (2, 2), 0.94, 9)
    g.relief("flap", down, (-0.335, -0.075), (880, 928), 17, (2, 1), 0.96)


def foot(n, half_w, back, front, y):
    """Footprint ring: a round toe, a squarer heel."""
    s, c = oval(n, 2.6)
    mid, half = (front + back) / 2, (front - back) / 2
    d = mid + c * half
    along = np.clip((d - back) / (front - back), 0, 1)
    x = 346 - 8 * along + s * half_w * (0.9 + 0.12 * np.sin(np.pi * along))
    return np.column_stack([x, np.full(n, float(y)), d])


def boots(g):
    n = [14, 4, 4][g.lod]
    # A thick lug sole that stands proud of the upper.
    sole = [(80, -114, 178, 1495), (88, -121, 190, 1486), (86, -118, 187, 1454), (74, -104, 172, 1450)]
    upper = [(81, -108, 177, 1452) if g.lod == 0 else (86, -118, 187, 1454), (82, -107, 176, 1430), (76, -104, 150, 1408), (70, -101, 108, 1396), (62, -92, 66, 1380), (58, -84, 52, 1350)]
    g.loft("sole", [foot(n, *r) for r in pick(sole, g, (0, 2), (0, 2))], (True, False))
    g.loft("boot", [foot(n, *r) for r in pick(upper, g, (0, 5), (0, 5))], (False, True))


# x, y, d, half width, half depth: from inside the shoulder down to the cuff roll.
SLEEVE = [
    (436, 452, -6, 34, 44), (402, 468, -6, 57, 63), (366, 494, -7, 64, 67), (334, 538, -8, 62, 64), (307, 588, -8, 59, 61),
    (281, 634, -8, 57, 58), (253, 680, -5, 55, 56), (233, 712, -3, 60, 60), (214, 746, -2, 62, 62), (205, 760, 0, 46, 46),
]


def arms(g):
    n = g.limb
    g.loft("sleeve", branch(pick(SLEEVE, g, (1, 3, 6, 8), (1, 4, 8))[::-1], n), (True, False))
    if g.lod == 0:
        at = shell(branch(SLEEVE, 48))
        g.core = lambda p: np.array([np.interp(p[1], [470, 538, 588, 634], [390, 334, 307, 281]), p[1], -8])
        g.relief("patch", at, (0.14, 0.36), (1.75, 2.95), 6, (2, 1))
    # Traced over the front painting: wrist, back of the hand, knuckles.
    palm = [(212, 744, -2, 40, 38), (196, 776, 0, 39, 32), (180, 812, 3, 50, 31), (160, 852, 1, 50, 25), (152, 872, -4, 36, 17)]
    # Relaxed fingers, each bent a little more towards its tip.
    fingers = [
        [(186, 838, 2, 16, 16), (197, 880, 4, 17, 16), (203, 911, -8, 15.5, 15), (203, 929, -24, 10, 9)],
        [(165, 848, 2, 16, 16), (165, 893, 4, 17, 16), (164, 928, -10, 16, 15), (163, 946, -27, 10, 9)],
        [(145, 846, 2, 15, 15), (137, 886, 2, 16.5, 16), (131, 917, -11, 15, 14.5), (130, 933, -26, 9.5, 9)],
        [(131, 830, 0, 14, 14), (117, 862, 0, 15, 14.5), (109, 886, -11, 13.5, 13), (108, 900, -23, 8.5, 8)],
        [(204, 790, 2, 19, 18), (228, 826, 8, 18, 17), (243, 853, 2, 16, 15), (248, 870, -8, 9, 9)],
    ]
    if g.lod:
        # Far away the fingers close to one mitten beside the thumb.
        mitten = [(212, 746, 0, 39, 36), (172, 834, 2, 56, 30), (154, 922, -8, 44, 18)]
        mitten = mitten if g.lod == 1 else mitten[::2]
        g.loft("glove", branch(mitten[::-1], [0, 5, 4][g.lod]), (True, False))
        if g.lod == 1:
            g.loft("glove", branch([fingers[4][i] for i in (3, 0)], 3), (True, False))
        return
    g.loft("glove", branch(palm[::-1], 10), (True, False))
    for row in fingers:
        g.loft("glove", branch(row[::-1], g.finger), (True, False))
    at = shell(branch(palm, 48))
    g.core = lambda p: np.array([p[0], p[1], -60])
    g.relief("guard", at, (-0.12, 0.12), (1.3, 2.75), 3, (2, 1))


TORSO = [
    # y, half width, front depth, back depth
    (846, 192, 122, -116), (858, 206, 134, -128), (842, 210, 137, -131), (796, 198, 128, -122), (752, 182, 119, -113),
    (706, 188, 128, -119), (640, 190, 131, -120), (560, 186, 128, -118), (490, 180, 116, -114), (440, 164, 94, -102), (410, 138, 70, -86), (388, 112, 52, -70),
]


def torso_at(across, y, back=False, off=0.0):
    """Jacket surface `across` pixels from the middle."""
    ys = [r[0] for r in TORSO[2:]][::-1]
    w, f, b = (np.interp(y, ys, [r[k] for r in TORSO[2:]][::-1]) for k in (1, 2, 3))
    bow = np.clip(1 - (abs(across) / w) ** 2.5, 0, 1) ** 0.4
    half = (f - b) / 2 * bow
    return np.array([MID + across, y, (f + b) / 2 + (-half - off if back else half + off)])


def jacket(g):
    rows = pick(TORSO, g, (1, 4, 7, 11), (1, 9))
    rings = column([(y, MID - w, MID + w, (f - b) / 2, (f + b) / 2) for y, w, f, b in rows], g.round, 2.5)
    g.loft("jacket", rings, (True, g.lod == 2))
    # Stand-up collar: open at the zip, its points folded wide. Outside up, over the lip, inside down.
    # start angle, half width, front, back, height in front, height behind
    band = [
        (0.17, 112, 88, -78, 470, 412), (0.44, 134, 88, -86, 398, 372), (0.62, 168, 92, -98, 346, 326), (0.66, 166, 87, -95, 334, 316),
        (0.60, 146, 78, -84, 346, 330), (0.40, 108, 70, -70, 412, 384),
    ]
    band = pick(band, g, (0, 3, 5), (0, 3, 5))
    n = [22, 8, 6][g.lod]
    skin = []
    for start, w, f, b, front, behind in band:
        t = np.linspace(start, 2 * np.pi - start, n)
        s, c = np.sin(t), np.cos(t)
        k = np.clip(c, 0, 1) ** 1.3
        x = MID + np.sign(s) * abs(s) ** 0.8 * w
        skin.append(np.column_stack([x, front * k + behind * (1 - k), (f + b) / 2 + np.sign(c) * abs(c) ** 0.8 * (f - b) / 2]))
    if g.lod == 0:
        skin.append(skin[0])
    g.pad()
    g.loft("collar", skin, (False, False), closed=False)
    for ring in range(len(skin)):
        g.local += [[a, [0, 0.45, 0.93, 1, 0.9, 0.4, 0][ring] if g.lod == 0 else ring % 2] for a in np.linspace(-1, 1, n)]
    if g.lod:
        return
    # Close the two front edges of the fold.
    for column_, turn in ((0, 1), (n - 1, -1)):
        base = len(g.v)
        edge = [r[column_] for r in skin[:-1]]
        g.v += [p.tolist() for p in edge]
        g.part += ["collar"] * len(edge)
        g.local += [[1, 1]] * len(edge)
        # Outer and inner face meet in a ladder: the fold is hollow, a fan would cross it.
        last = len(edge) - 1
        for i in range((last + 1) // 2):
            for a, b, c in ((i, i + 1, last - i), (i + 1, last - i - 1, last - i)):
                tri = np.array([edge[a], edge[b], edge[c]])
                out = np.cross(tri[1] - tri[0], tri[2] - tri[0]) @ (skin[1][column_] - skin[1][column_ + turn])
                g.f.append([base + a, base + (c if out > 0 else b), base + (b if out > 0 else c)])


def strap_path(across):
    """Over the shoulder: from the belt in front to the pack behind."""
    front = [torso_at(across, y) for y in (738, 640, 540, 470, 424)]
    back = [torso_at(across * 0.94, y, True) for y in (412, 470, 560)]
    top = [front[-1] * (1 - t) + back[0] * t + [0, -16, 0] for t in (0.3, 0.7)]
    return np.array(front + top + back)


def gear(g):
    """Harness, belt, pack and the things that hang on them."""
    def box(part, across, y, w, h, deep, sunk=4, n=(8, 4), power=6, back=False, crown=0.86):
        """A rounded block on the chest or back."""
        x, z = MID + across, torso_at(across, y, back)[2]
        out = -1 if back else 1
        rows = ((-sunk, 1.0), (deep - 7, 1.0), (deep, crown)) if g.lod == 0 else ((-sunk, 1.0), (deep, 0.92))
        e = oval(n[min(g.lod, 1)], power, 0 if n[min(g.lod, 1)] > 4 else np.pi / 4)
        if n[min(g.lod, 1)] == 4:
            e = np.sign(e[0]), np.sign(e[1])
        g.loft(part, [np.column_stack([x + e[0] * w * k, y + e[1] * h * k, np.full(len(e[0]), z + out * k2)]) for k2, k in rows], (False, True))

    # Compact air pack between the straps, lettered for his station.
    far = g.lod == 1
    box("pack", 0, 552 + 14 * far, 104 - 8 * far, 116 - 16 * far, 50, sunk=10, n=(12, 4), power=5, back=True)
    if g.lod == 2:
        return
    n = [14, 5][g.lod]
    s, c = oval(n)
    d = torso_at(-98, 596)[2]
    disc = lambda rows: [np.column_stack([MID - 98 + s * r, 596 + c * r, np.full(n, d + k)]) for r, k in rows]
    g.loft("lamp", disc([(45, 4), (49, 40), (41, 47), (36, 40)]) if g.lod == 0 else disc([(46, 4), (46, 42)]), (False, True))
    box("radio", 100, 500, 30, 54, 42, sunk=16)
    if g.lod:
        return
    box("torch", -104, 668, 52, 46, 20)
    box("pouch", 104, 634, 27, 44, 28)
    ring = [(np.cos(a), np.sin(a)) for a in np.linspace(0, 2 * np.pi, 11)]
    g.loft("ring", branch([(MID - 98 + 19 * a, 474 + 24 * b, torso_at(-98, 474)[2] + 17 + 5 * b, 4.8, 4.8) for a, b in ring], 4), (False, False))
    antenna = [(MID + 114, 452, torso_at(100, 452)[2] + 22, 6, 6), (MID + 117, 404, torso_at(100, 424)[2] + 28, 4.5, 4.5)]
    g.loft("pouch", branch(antenna, 4), (False, True))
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

        g.relief("strap", at, (-26, 26), (0, len(path) - 1), 9, (1, len(path) - 1), 1.0)
    g.relief("chest", lambda u, y: torso_at(u, y, off=6), (-92, 92), (524, 562), 7, (2, 1), 1.0)
    # The belt stands off the bulging jacket.
    row = lambda y, grow: (y, MID - 187 * grow, MID + 187 * grow, 123 * grow, 3)
    g.loft("belt", column([row(762, 1.0), row(760, 1.05), row(730, 1.06), row(728, 1.0)], 20, 2.5), (False, False))
    g.relief("buckle", lambda u, y: torso_at(u, y, off=11), (-40, 40), (717, 771), 8, (2, 1), 0.96)
    g.relief("clip", lambda u, y: torso_at(u, y, off=12), (-35, 35), (518, 568), 9, (2, 1), 0.86, 4)


FACE = np.array([
    # y, half width, front depth
    (150, 78, 66), (185, 92, 82), (222, 100, 92), (252, 101, 93), (285, 99, 97), (312, 94, 96), (334, 80, 91), (350, 61, 84), (362, 39, 74), (371, 15, 56),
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
        [160, 200, 226, 242, 254, 266, 277, 286, 294, 304, 318, 334, 349, 362, 372],
        [150, 264, 326, 372],
        [150, 270, 372],
    ][g.lod]
    angles = np.radians([
        [-180, -112, -84, -62, -46, -32, -20, -9, 0, 9, 20, 32, 46, 62, 84, 112, 180],
        [-180, -92, -48, -15, 15, 48, 92, 180],
        [-180, -76, -24, 24, 76, 180],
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
        g.loft("neck", column(neck[::2], 8), (False, False))
        g.loft("knit", column(knit, 12), (False, True))
    else:
        # One closed plug keeps the throat shut far away.
        g.loft("knit", column([(440, 430, 594, 78, -4), (335, 452, 572, 56, -8)], [0, 4, 4][g.lod]), (False, True))


def ears(g):
    """One side; mirrored by the caller."""
    if g.lod == 0:
        n = 7
        blob(g, "ear", (406, 281, -14), (17, 34, 23), n, 4)


# Locks under the brim: x, y, d, radius. The fringe clears his brows but for one stray lock.
FRINGE = [
    [(520, 168, 74, 24), (500, 198, 104, 22), (506, 222, 106, 13), (520, 240, 102, 1.5)],
    [(552, 166, 70, 22), (540, 196, 102, 20), (536, 214, 102, 11), (544, 228, 99, 1.5)],
    [(486, 168, 72, 26), (462, 196, 100, 22), (440, 212, 90, 13), (420, 214, 78, 1.5)],
    [(588, 172, 56, 26), (596, 198, 86, 22), (608, 214, 74, 12), (626, 216, 62, 1.5)],
    [(448, 176, 54, 26), (418, 206, 66, 22), (404, 234, 58, 13), (410, 256, 50, 1.5)],
    [(610, 182, 36, 26), (622, 214, 54, 21), (622, 242, 50, 12), (608, 262, 48, 1.5)],
]
SIDE = [
    [(410, 192, 30, 28), (400, 226, 30, 22), (404, 262, 30, 13), (416, 290, 34, 1.5)],
    [(406, 196, -8, 30), (386, 230, -16, 24), (376, 258, -30, 14), (366, 266, -46, 1.5)],
    [(408, 210, -50, 32), (386, 258, -58, 26), (388, 298, -56, 16), (374, 322, -62, 1.5)],
    [(436, 214, -84, 34), (412, 276, -92, 28), (410, 316, -86, 17), (396, 338, -92, 1.5)],
    [(430, 250, -74, 30), (420, 306, -72, 22), (428, 336, -58, 13), (440, 354, -48, 1.5)],
]
BACK = [
    [(500, 210, -106, 38), (500, 280, -120, 34), (508, 322, -112, 20), (528, 348, -112, 1.5)],
    [(470, 226, -100, 32), (460, 292, -110, 28), (454, 332, -100, 16), (438, 352, -104, 1.5)],
    [(552, 226, -104, 32), (548, 290, -114, 26), (556, 330, -104, 15), (574, 348, -104, 1.5)],
]


def hair(g):
    # The skull cap of hair behind the face.
    n = [12, 6, 5][g.lod]
    cap = [(140, 74, 70), (168, 98, 96), (210, 108, 106), (262, 104, 100), (305, 88, 84), (336, 60, 56)]
    if g.lod == 2:
        cap[5] = (366, 84, 72)
    rings = []
    for y, w, h in pick(cap, g, (1, 3, 5), (1, 3, 5))[::-1]:
        s, c = oval(n)
        x, d = MID + s * w, -22 + c * h
        if y > 160:
            d = np.where(c > -0.15, np.minimum(d, -18), d)
        rings.append(np.column_stack([x, np.full(n, float(y)), d]))
    g.loft("hair", rings, (True, False))
    g.pad()
    locks = [(row, mirrored) for row in SIDE for mirrored in (False, True)] + [(row, False) for row in FRINGE + BACK]
    if g.lod == 1:
        locks = [(FRINGE[0], False), (FRINGE[4], False), (FRINGE[5], False)]
    elif g.lod == 2:
        locks = []
    for k, (row, mirrored) in enumerate(locks):
        lock = np.array(row, float)
        if mirrored:
            # Not a mirror image: its curls end a little higher.
            lock[:, 0] = 2 * MID - lock[:, 0] + 3
            lock[1:, 1] -= [2, 7, 9]
        rows = spline(lock, [5, 3, 3][g.lod])
        rows[:, 3] = np.maximum(rows[:, 3], 1.5) * [1.12, 1.35, 1.5][g.lod]
        start = len(g.v)
        # Diamond in section, so each lock shows a lit and a shaded side.
        g.loft("hair", branch(np.column_stack([rows, rows[:, 3] * 0.62])[::-1], g.lock, 0.4 * (g.lod == 0)), (False, False))
        for i in range(len(g.v) - start):
            g.local.append([i % g.lock / g.lock, 10 * (k + 1) + 1 - (i // g.lock) / (len(rows) - 1)])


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
    rim = [(0.54, -2), (0.95, 12), (1.0, 14), (1.03, 3), (1.0, -10), (0.95, -7), (0.70, -13)]
    g.loft("brim", [disc(*r) for r in pick(rim, g, (0, 3, 6), (0, 3, 6))], (False, False))
    ks = pick([0, 30, 62, 98, 130, 152, 166], g, (0, 3, 6), (0, 4))
    g.loft("dome", [dome_point(t, k) for k in ks], (False, True))
    if g.lod == 0:
        # Comb from the plate over the crown down to the brim.
        path = np.array([dome_point(np.pi, k)[0] for k in (16, 70, 122, 154)] + [(MID, 38, DOME_D)] + [dome_point(0, k)[0] for k in (150,)])
        s, c = oval(5)
        rings = []
        for i in range(len(path)):
            t = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
            t /= np.linalg.norm(t)
            # Up and away from the crown, in the plane of the comb.
            up = np.array([0.0, -t[2], t[1]])
            up *= -np.sign(up[1] or 1)
            rings.append(path[i] + s[:, None] * [12, 0, 0] + c[:, None] * up * 10)
        g.loft("comb", rings, (False, False))
    shield(g)


# Outline of the front plate, clockwise in the painting.
SHIELD = [(512, 38), (548, 48), (584, 52), (598, 76), (594, 128), (578, 154), (512, 166), (446, 154), (430, 128), (426, 76), (440, 52), (476, 48)]


def shield_depth(x, y):
    """The plate follows the dome, standing a finger off it at the top."""
    front = np.array([dome_point(0, k)[0] for k in (165, 150, 130, 110, 90, 60, 30, 0)])
    return np.interp(y, front[:, 1], front[:, 2]) + np.interp(y, [40, 180], [26, 20]) - 20 * ((x - MID) / 84) ** 2


def shield(g):
    outline = np.array(SHIELD if g.lod == 0 else SHIELD[::2], float)
    centre = np.array([512.0, 112.0])
    rings = []
    for k, lift in pick([(1.0, -14), (1.02, -2), (0.95, 3), (0.5, 5)], g, (0, 1), (1,)):
        p = centre + (outline - centre) * k
        rings.append(np.column_stack([p, shield_depth(p[:, 0], p[:, 1]) + lift + [0, 15, 14][g.lod]]))
    start = len(g.f)
    g.loft("shield", rings, (g.lod < 2, True))
    a, b, c = np.array(g.v)[g.f[start]]
    if g.lod == 2 and np.cross(b - a, c - a)[2] > 0:
        # A single fan has no inside to tell its front by.
        g.f[start:] = [[i, k, j] for i, j, k in g.f[start:]]
    if g.lod == 0:
        # Leather brackets with a bolt where the brim meets the shell.
        g.core = lambda p: np.array([MID, p[1], DOME_D])
        for angle in (-2.1, -1.02, 1.02, 2.1):
            g.relief("rivet", lambda u, v: dome_point(np.array([u]), -v)[0], (angle - 0.13, angle + 0.13), (-40, -2), 6, (1, 1), 0.8)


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
    return v, f[area > 1e-3], np.array(g.part), np.array(g.local), g.twins


TRUNK = ("jacket", "strap", "chest", "belt", "buckle", "clip", "ring", "pouch", "lamp", "torch", "radio", "collar", "knit", "pack")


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
