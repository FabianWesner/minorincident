"""Low-poly body of the helicopter pilot: white flight helmet, amber goggles, mic boom, olive suit,
parachute harness, cargo trousers and laced boots.

Same painting pixels and loft helpers as the living firefighter (1024 x 1536 front view: x to the
viewer's right, y down, d towards the viewer). Run through paint.py with the 3dpipeline Python.
"""

from pathlib import Path
import importlib.util
import sys

import numpy as np


def load(name, path):
    if name not in sys.modules:
        spec = importlib.util.spec_from_file_location(name, path)
        sys.modules[name] = module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
    return sys.modules[name]


ff = load("ff_sculpt", Path(__file__).resolve().parents[1] / "skin.firefighter-alive/sculpt.py")
spline, column, branch, oval, shell, blob, pick = ff.spline, ff.column, ff.branch, ff.oval, ff.shell, ff.blob, ff.pick
MID, SOLE, TALL, FACE_D = ff.MID, ff.SOLE, ff.TALL, ff.FACE_D

# Slimmer than the turnout coat: y, half width, front depth, back depth.
ff.TORSO = [
    (880, 140, 86, -92), (892, 170, 106, -110), (875, 178, 114, -118), (830, 178, 114, -116), (785, 162, 104, -108),
    (740, 154, 102, -102), (690, 160, 106, -104), (630, 174, 116, -110), (560, 186, 124, -114), (500, 190, 120, -112),
    (458, 186, 104, -106), (428, 164, 82, -96), (398, 118, 56, -76),
]
# x, y, d, half width, half depth: shoulder down to the cuff roll.
ff.SLEEVE = [
    (412, 498, -6, 8, 14), (394, 504, -6, 28, 34), (367, 516, -6, 45, 48), (336, 540, -8, 54, 56), (312, 580, -8, 49, 52),
    (288, 616, -8, 56, 58), (268, 654, -6, 47, 49), (242, 698, -3, 48, 50), (228, 720, -2, 55, 56), (213, 748, -1, 55, 56),
    (207, 760, 0, 40, 40),
]
TRUNK = ("jacket", "strap", "chest", "belt", "buckle", "pouch", "collar", "knit")
ff.TRUNK = TRUNK

LEG = [
    (1330, 296, 418, 58, -8), (1310, 276, 434, 74, -8), (1282, 271, 440, 78, -8), (1252, 280, 432, 68, -8), (1205, 286, 434, 62, -8),
    (1150, 294, 440, 62, -6), (1095, 308, 456, 66, -2), (1040, 316, 468, 68, -2), (960, 326, 484, 72, 0), (880, 340, 506, 76, 0),
    (812, 372, 512, 74, -1),
]


def legs(g):
    g.loft("leg", column(pick(LEG, g, (0, 2, 4, 6, 8, 10), (0, 2, 6, 10)), g.limb + 2 * (g.lod == 0), 2.3), (False, False))
    if g.lod:
        return
    rows = LEG[2:]
    at = shell(column(rows, 64, 2.3))
    ys = [r[0] for r in rows][::-1]
    down = lambda u, y: at(u, float(np.interp(y, ys, range(len(rows))[::-1])))
    g.core = lambda p: np.array([390, p[1], 0])
    # Cargo pocket on the front of the outer thigh with its buttoned flap.
    g.relief("pocket", down, (-0.35, -0.05), (962, 1108), 15, (3, 3), 0.94, 9)
    g.relief("flap", down, (-0.37, -0.035), (932, 990), 25, (3, 1), 0.96)


def boots(g):
    n = [18, 6, 4][g.lod]
    sole = [(78, -108, 176, 1495), (90, -120, 192, 1487), (91, -121, 194, 1464), (86, -116, 188, 1454), (75, -104, 174, 1448)]
    upper = [
        (81, -108, 180, 1452), (85, -108, 181, 1440), (83, -106, 172, 1422), (78, -104, 148, 1406), (73, -101, 112, 1394),
        (69, -98, 82, 1382), (65, -94, 66, 1362), (64, -90, 62, 1318), (68, -88, 63, 1282), (72, -90, 66, 1268),
    ]
    g.loft("sole", [ff.foot(n, *r) for r in pick(sole, g, (0, 2, 4), (0, 3))], (True, False))
    g.loft("boot", [ff.foot(n, *r) for r in pick(upper, g, (0, 2, 4, 6, 9), (0, 4, 9))], (False, True))


def collar(g):
    """Open shirt collar with two flat points."""
    band = [
        # start angle, half width, front, back, height in front, height behind
        (0.20, 84, 100, -72, 478, 418), (0.46, 124, 100, -84, 446, 392), (0.55, 116, 92, -84, 404, 362),
        (0.45, 80, 74, -68, 388, 360), (0.20, 62, 64, -56, 434, 392),
    ]
    band = pick(band, g, (0, 2, 4), (0, 2, 4))
    n = [22, 9, 5][g.lod]
    skin = []
    for start, w, f, b, front, behind in band:
        t = np.linspace(start, 2 * np.pi - start, n)
        s, c = np.sin(t), np.cos(t)
        k = np.clip(c, 0, 1) ** 1.3
        x = MID + np.sign(s) * abs(s) ** 0.8 * w
        skin.append(np.column_stack([x, front * k + behind * (1 - k), (f + b) / 2 + np.sign(c) * abs(c) ** 0.8 * (f - b) / 2]))
    g.pad()
    g.loft("collar", skin, (False, False), closed=False)
    for ring in range(len(band)):
        g.local += [[a, min(ring, len(band) - 1 - ring) / 2] for a in np.linspace(-1, 1, n)]


def torso(g):
    rows = pick(ff.TORSO, g, (1, 3, 5, 7, 9, 11, 12), (1, 6, 10))
    g.loft("jacket", column([(y, MID - w, MID + w, (f - b) / 2, (f + b) / 2) for y, w, f, b in rows], g.round, 2.5), (True, True))
    collar(g)


def ring_belt(g, top, bottom, grow=1.045):
    n = [28, 9, 6][g.lod]
    rows = []
    for y in (top, top + 2, bottom - 2, bottom):
        w = float(np.interp(y, *zip(*sorted((r[0], r[1]) for r in ff.TORSO[2:]))))
        front = ff.torso_at(0, y)[2]
        back = ff.torso_at(0, y, True)[2]
        rows.append((y, MID - w, MID + w, (front - back) / 2, (front + back) / 2))
    rings = np.array(column(rows, n, 2.5), float)
    centre = np.array([MID, 0, 0])
    for k, scale in enumerate((0.975, grow, grow, 0.975)):
        rings[k][:, [0, 2]] = centre[[0, 2]] + (rings[k][:, [0, 2]] - centre[[0, 2]]) * scale
    g.loft("belt", rings, (False, False))


def harness(g):
    """Parachute straps over the shoulders, chest strap, two belts and pouches."""
    if g.lod == 2:
        return
    at_ = ff.torso_at
    ring_belt(g, 708, 746, 1.07)
    g.core = lambda p: np.array([p[0], p[1], 0])
    for side in (-1, 1):
        across = 80 * side
        front = [at_(across * k, y, off=4) for y, k in ((726, 0.94), (660, 0.95), (590, 1.0), (520, 1.02), (464, 1.04), (428, 1.05), (402, 1.0))]
        back = [at_(across * 0.9, y, True, 4) for y in (402, 428, 470, 540, 620, 726)]
        top = [front[-1] * (1 - t) + back[0] * t + [0, -16, 0] for t in (0.25, 0.5, 0.75)]
        path = np.array(front + top + back)

        def at(u, v, path=path):
            q = np.clip(v, 0, len(path) - 1.001)
            i = int(q)
            p = path[i] * (1 - q + i) + path[i + 1] * (q - i)
            y = min(max(p[1], 404), 740)
            slope = at_(across + 10, y)[2] - at_(across - 10, y)[2]
            return p + np.array([u, 0, np.sign(p[2]) * slope / 20 * u * min(1, abs(p[2]) / 60)])

        g.relief("strap", at, (-28, 28), (0, len(path) - 1), 11 if g.lod == 0 else 9, (1, 20 if g.lod == 0 else 6), 1.0)
        if g.lod == 0:
            g.relief("buckle", lambda u, y: at_(u, y, off=14), (across - 34, across + 34), (492, 552), 11, (2, 2), 0.94, 3)
    g.relief("chest", lambda u, y: at_(u, y, off=8), (-112, 112), (590, 638), 7, (6 if g.lod == 0 else 2, 1), 1.0)
    g.relief("chest", lambda u, y: at_(u, y, True, 6), (-105, 105), (500, 540), 7, (4 if g.lod == 0 else 2, 1), 1.0)
    g.relief("buckle", lambda u, y: at_(u, y, off=18), (-30, 30), (578, 652), 11, (2, 2), 0.92, 4)
    g.relief("buckle", lambda u, y: at_(u, y, off=20), (-40, 40), (705, 751), 10, (2, 2), 0.92, 3)

    def box(across, y, w, h, deep):
        x, z = MID + across, at_(across, y)[2]
        e = oval([12, 4][g.lod], 6)
        rows = ((-8, 1.0), (deep - 7, 1.0), (deep, 0.82))
        g.loft("pouch", [np.column_stack([x + e[0] * w * k, y + e[1] * h * k, np.full(len(e[0]), z + d)]) for d, k in rows], (False, True))

    for side in (-1, 1):
        box(112 * side, 762, 38, 28, 34)


# Helmet shell: centre height and depth, radii.
HY, HD, RX, RY, RD = 232.0, -18.0, 174.0, 176.0, 166.0
# Degrees from the front against the height of the lower edge.
EDGE = ([0, 26, 42, 52, 64, 76, 100, 140, 180], [203, 204, 214, 270, 338, 352, 346, 334, 328])


def helmet_point(angle, k, grow=1.0):
    """k 0 is the lower edge, 1 the crown. angle 0 faces forward."""
    edge = np.interp(np.degrees(np.abs((angle + np.pi) % (2 * np.pi) - np.pi)), *EDGE)
    low = np.arcsin((HY - edge) / RY)
    phi = low + (np.pi / 2 - low) * k
    s, c = np.sin(angle), np.cos(angle)
    wide = np.abs(np.cos(phi)) ** 0.75
    tall = np.sign(np.sin(phi)) * np.abs(np.sin(phi)) ** 0.92
    x = MID + np.sign(s) * np.abs(s) ** 0.85 * RX * wide * grow
    d = HD + np.sign(c) * np.abs(c) ** 0.85 * RD * wide * grow
    return np.stack([x, HY - RY * tall * grow * np.ones_like(x), d], -1)


def tube(g, part, path, radius, sides, caps=(True, True)):
    path = np.asarray(path, float)
    r = np.broadcast_to(radius, len(path))
    g.loft(part, branch(np.column_stack([path, r, r]), sides), caps)


def helmet(g):
    n = [34, 8, 6][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    ks = pick([0, 0.07, 0.16, 0.3, 0.45, 0.6, 0.74, 0.86, 0.95, 1.0], g, (0, 3, 5, 7, 9), (0, 4, 7, 9))
    # Inside of the shell, then out over the edge and up to the crown.
    rings = [helmet_point(t, 0.04, 0.86)] + [helmet_point(t, k) for k in ks[:-1]]
    crown = helmet_point(t, 1.0)
    rings.append(helmet_point(t, 0.965))
    rings.append(crown)
    g.loft("dome", rings, (False, True))
    if g.lod == 0:
        # Lining from the edge in to the head, so the opening never shows the sky.
        g.loft("rim", [helmet_point(t, 0.16, 0.6), helmet_point(t, 0.02, 0.97)], (False, False))
    if g.lod < 2:
        # Dark leather edge round the face opening and the nape.
        m = [36, 8][g.lod]
        a = np.linspace(-np.pi, np.pi, m + 1)
        side = np.clip((np.abs(a) - 0.6) / 0.35, 0, 1) * np.clip((2.0 - np.abs(a)) / 0.35, 0, 1)
        tube(g, "rim", helmet_point(a, 0.018, 1.012), 14.5 + 7 * side, [6, 3][g.lod], (False, False))
    if g.lod == 0:
        # Raised centre strap from the brow over the crown.
        path = np.concatenate([helmet_point(np.zeros(7), np.linspace(0.04, 0.97, 7), 1.015),
                               helmet_point(np.full(6, np.pi), np.linspace(0.97, 0.1, 6), 1.015)])
        left = path + [-27, 0, 0]
        right = path + [27, 0, 0]
        out = path - [MID, HY, HD]
        out /= np.linalg.norm(out, axis=1, keepdims=True)
        g.pad()
        g.loft("comb", [np.array([a - o * 4, a + o * 6, b + o * 6, b - o * 4]) for a, b, o in zip(left, right, out)], (True, True), closed=True)


def cups(g):
    """One side; mirrored by the caller. Ear defender, its yellow studs and the strap below."""
    n, rows = [(14, 6), (6, 3), (5, 3)][g.lod]
    blob(g, "cup", (350, 284, -24), (52, 78, 74), n, rows)
    if g.lod:
        return
    if g.lod == 0:
        for centre, r in (((298, 262, -2), 20), ((304, 320, -16), 24)):
            blob(g, "collet", (centre[0] + 5, centre[1], centre[2]), (r * 0.8, r * 1.25, r * 1.25), 10, 4)
            blob(g, "knob", (centre[0] - 4, centre[1], centre[2]), (r * 0.85, r * 0.8, r * 0.8), 9, 4)
        p = helmet_point(np.array(-1.25), 0.42, 1.01)
        blob(g, "collet", p + [3, 0, 0], (10, 21, 21), 10, 4)
        blob(g, "knob", p + [-5, 0, 0], (11, 13, 13), 8, 4)
    tube(g, "tab", [(370, 334, -8), (382, 380, 2), (398, 414, 10)], [13.0, 10.0, 8.0], [5, 3][g.lod])


def goggle_depth(x):
    return 128 - 72 * (np.abs(x - MID) / 126) ** 2.4


# Outline of one lens in painting pixels, nose side first.
LENS = [(12, 240), (32, 220), (66, 213), (103, 220), (121, 244), (118, 280), (98, 302), (62, 309), (33, 298), (19, 272)]


def goggles(g):
    ring = np.array(LENS if g.lod == 0 else LENS[::2], float)
    if g.lod == 0:
        # Catmull-Rom midpoints round off the outline.
        p0, p1, p2, p3 = (np.roll(ring, k, 0) for k in (1, 0, -1, -2))
        mid = (9 * (p1 + p2) - p0 - p3) / 16
        ring = np.array([q for i in range(len(ring)) for q in ((ring[i], mid[i]) if i % 2 == 0 or i == 5 else (ring[i],))])
    centre = ring.mean(0)
    for side in (-1, 1):
        at = lambda pts, k: np.column_stack([MID + side * pts[:, 0], pts[:, 1], goggle_depth(MID + side * pts[:, 0]) + k])
        # A closed domed lens.
        rings = [at(centre + (ring - centre) * s, k) for s, k in pick([(1.0, -30), (1.0, -2), (0.7, 7), (0.35, 10)], g, (0, 1, 3), (0, 2))]
        if side < 0:
            rings = [r[::-1] for r in rings]
        g.loft("shield", rings, (False, True))
        if g.lod < 2:
            path = at(np.vstack([ring, ring[:1]]), 1)
            tube(g, "frame", path, 11.0 + 3 * g.lod, [6, 3][g.lod], (False, False))
    if g.lod < 2:
        tube(g, "frame", [(498, 243, 128), (512, 237, 130), (526, 243, 128)], 8.0, [5, 3][g.lod])
        for side in (-1, 1) if g.lod == 0 else ():
            tube(g, "frame", [(MID + side * 108, 250, 62), (MID + side * 130, 250, 36), (MID + side * 146, 252, -6)], 10.0, 4)


def mic(g):
    if g.lod == 2:
        return
    path = [(350, 318, 6), (380, 352, 62), (424, 370, 100), (478, 370, 118), (522, 360, 122)]
    tube(g, "mic", path, 9.0, [6, 3][g.lod])
    blob(g, "foam", (542, 353, 120), (28, 19, 19), [10, 5][g.lod], [5, 3][g.lod])


def hair(g):
    n = [10, 6, 5][g.lod]
    rings = []
    for y, w, h in pick([(150, 74, 70), (210, 110, 108), (262, 108, 100), (305, 90, 84), (340, 62, 60)], g, (0, 2, 4), (0, 2, 4))[::-1]:
        s, c = oval(n)
        x, d = MID + s * w, -22 + c * h
        if y > 160:
            d = np.where(c > -0.15, np.minimum(d, -18), d)
        rings.append(np.column_stack([x, np.full(n, float(y)), d]))
    g.loft("hair", rings, (True, True))
    if g.lod:
        return
    # Short locks showing at the nape under the shell.
    for row in ([(470, 300, -110, 24), (462, 344, -106, 15), (456, 368, -96, 2)], [(512, 300, -122, 26), (514, 352, -112, 16), (522, 376, -102, 2)],
                [(556, 300, -108, 24), (566, 340, -100, 14), (576, 362, -90, 2)]):
        rows = spline(np.array(row, float), [5, 3][g.lod])
        rows[:, 3] = np.maximum(rows[:, 3], 1.5)
        g.loft("hair", branch(np.column_stack([rows, rows[:, 3] * 0.7])[::-1], g.lock), (False, True))


def sculpt(lod):
    g = ff.Sculpt(lod)
    start = len(g.v), len(g.f)
    legs(g)
    boots(g)
    ff.arms(g)
    cups(g)
    g.mirror(*start)
    torso(g)
    harness(g)
    ff.head(g)
    hair(g)
    helmet(g)
    goggles(g)
    mic(g)
    g.pad()
    v, f = np.array(g.v), np.array(g.f)
    area = np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1)
    # The turnout glove's knuckle plate reads as a box on a flying glove.
    part = np.array(g.part)
    return v, f[(area > 1e-3) & (part[f[:, 0]] != "guard")], part, np.array(g.local)
