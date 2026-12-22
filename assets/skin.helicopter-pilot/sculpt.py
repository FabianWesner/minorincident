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

# A short, stout flight suit: sloping shoulders, a bulge over the belts, hips narrower than the blouse.
# y, half width, front depth, back depth.
ff.TORSO = [
    (892, 148, 82, -86), (868, 180, 100, -104), (830, 182, 112, -114), (795, 176, 112, -112), (745, 194, 128, -122),
    (690, 196, 126, -122), (620, 196, 122, -118), (550, 208, 122, -116), (500, 210, 116, -112),
    (462, 190, 106, -108), (434, 150, 86, -96), (410, 112, 68, -78), (392, 82, 52, -62),
]
# x, y, d, half width, half depth: shoulder down to the cuff roll.
ff.SLEEVE = [
    (444, 494, -8, 20, 28), (394, 482, -8, 48, 56), (354, 502, -8, 66, 70), (322, 546, -8, 70, 68), (298, 592, -8, 65, 64),
    (280, 630, -8, 71, 70), (262, 662, -6, 59, 60), (240, 694, -4, 67, 67), (227, 726, -2, 71, 70), (217, 750, -1, 66, 66),
    (210, 766, 0, 42, 42),
]
TRUNK = ("jacket", "strap", "chest", "belt", "buckle", "pouch", "collar", "knit", "pack")
ff.TRUNK = TRUNK

# Trousers bloused over the boot tops in two soft rolls.
LEG = [
    (1320, 294, 422, 60, -8), (1302, 270, 446, 82, -8), (1278, 256, 462, 96, -8), (1254, 266, 452, 90, -8), (1232, 290, 432, 72, -8),
    (1202, 270, 452, 88, -7), (1168, 290, 440, 74, -6), (1095, 298, 462, 76, -3), (1040, 306, 476, 80, -2), (960, 308, 498, 88, 0),
    (880, 322, 512, 94, -2), (812, 356, 512, 86, -2),
]


def legs(g):
    g.loft("leg", column(pick(LEG, g, (0, 2, 4, 5, 7, 9, 11), (0, 2, 7, 11)), g.limb + 2 * (g.lod == 0), 2.3), (False, False))
    if g.lod:
        return
    rows = LEG[2:]
    at = shell(column(rows, 64, 2.3))
    ys = [r[0] for r in rows][::-1]
    down = lambda u, y: at(u, float(np.interp(y, ys, range(len(rows))[::-1])))
    g.core = lambda p: np.array([390, p[1], 0])
    # Big cargo pocket on the outer thigh with its buttoned flap.
    g.relief("pocket", down, (-0.36, -0.08), (984, 1122), 20, (3, 3), 0.9, 12)
    g.relief("flap", down, (-0.38, -0.06), (956, 1012), 33, (3, 1), 0.94)


def boots(g):
    n = [14, 6, 5][g.lod]
    # Chunky toe caps on a thick lug sole. The short shaft stays inside the trouser blousing.
    sole = [(86, -112, 190, 1495), (100, -126, 208, 1485), (101, -127, 210, 1464), (95, -121, 203, 1450), (80, -106, 182, 1446)]
    upper = [
        (86, -112, 192, 1462), (92, -116, 198, 1446), (91, -114, 192, 1424), (87, -108, 170, 1404), (80, -100, 128, 1388),
        (70, -90, 84, 1372), (60, -76, 58, 1348), (54, -70, 46, 1292),
    ]
    g.loft("sole", [ff.foot(n, *r) for r in pick(sole, g, (0, 2, 3), (0, 3))], (True, False))
    g.loft("boot", [ff.foot(n, *r) for r in pick(upper, g, (0, 3, 5, 7), (0, 4, 7))], (False, True))


def arms(g):
    """Thick sleeve and a padded flying glove: palm to the thigh, thumb forward, fingers a little curled."""
    g.loft("sleeve", branch(pick(ff.SLEEVE, g, (0, 2, 4, 6, 8, 10), (0, 5, 8, 10))[::-1], g.limb + (g.lod == 0)), (True, True))
    # Down the hand, and towards the thigh across it.
    wrist = np.array([214.0, 754, 0])
    along = np.array([-0.3, 1.0, 0])
    along /= np.linalg.norm(along)
    inward = np.array([along[1], -along[0], 0])
    at = lambda t, i=0.0, d=0.0: wrist + along * t + inward * i + [0, 0, d]
    row = lambda rows: [(*at(t, i, d), w, h) for t, i, d, w, h in rows]
    # Gauntlet cuff over the sleeve end.
    g.loft("glove", branch(row([(-22, 0, 0, 53, 55), (8, 0, 0, 42, 45), (30, 0, 0, 33, 36)])[::-1], [10, 5, 3][g.lod]), (True, False))
    # Half width is across the hand (palm thickness), half depth front to back.
    palm = row([(22, 0, 0, 32, 38), (52, 0, 2, 37, 56), (92, 0, 2, 36, 60), (122, 4, 0, 28, 54), (134, 8, -2, 14, 40)])
    if g.lod:
        mitten = palm[:1] + palm[2:4] + row([(176, 30, -6, 17, 36)])
        g.loft("glove", branch(mitten[::-1], [0, 4, 3][g.lod]), (True, True))
        return
    g.loft("glove", branch(palm[::-1], 12), (True, True))
    fingers = [(36, 40), (10, 52), (-17, 50), (-42, 40)]
    for d, length in fingers:
        r = 15.5
        finger = [(108, 2, d, r, r), (108 + length * 0.55, 8, d * 1.04, r, r), (108 + length, 24, d * 1.04, r - 2, r - 2),
                  (108 + length + 9, 40, d, r - 5.5, r - 5.5)]
        g.loft("glove", branch(row(finger)[::-1], [5, 4, 3][g.lod]), (True, True))
    thumb = [(30, 6, 24, 23, 22), (62, 18, 50, 20, 19), (90, 24, 58, 17, 16.5), (112, 30, 56, 12, 12)]
    g.loft("glove", branch(row(thumb)[::-1], [8, 4, 3][g.lod]), (True, True))


def badge(g):
    """Round sewn patch lying on the upper sleeve."""
    if g.lod == 2:
        return
    centre = np.array([318.0, 556, -8])
    axis = np.array([-0.55, 0.83, 0])
    axis /= np.linalg.norm(axis)
    outer = np.array([-axis[1], axis[0], 0])
    normal = outer * 0.72 + np.array([0, 0, 0.69])
    normal /= np.linalg.norm(normal)
    across = np.cross(axis, normal)
    n = [14, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    rings = []
    shape = ((1.06, -10), (1.0, 8), (0.55, 11), (0.05, 12)) if g.lod == 0 else ((1.06, -8), (0.9, 9), (0.05, 11))
    for r, lift in shape:
        u, v = np.cos(t) * r, np.sin(t) * r
        sag = (u * 46) ** 2 / 150
        rings.append(centre + axis * (v * 46)[:, None] + across * (u * 46)[:, None] + normal * (70 + lift - sag)[:, None])
    q = rings[1]
    if np.cross(q[1] - q[0], q[n // 3] - q[0]) @ normal > 0:
        rings = [ring[::-1] for ring in rings]
        t = t[::-1]
    g.pad()
    g.loft("patch", rings, (False, True))
    for r, _ in shape:
        g.local += [[np.cos(a) * r, np.sin(a) * r] for a in t]
    if len(g.local) < len(g.v):
        g.local += [[0.0, 0.0]] * (len(g.v) - len(g.local))


def collar(g):
    """Folded open collar: a low stand behind the neck and two flat points on the chest."""
    n = [22, 10, 6][g.lod]
    band = [
        # start angle, half width, front, back, height in front, height behind
        (0.55, 74, 66, -70, 440, 392), (0.62, 116, 90, -96, 448, 396), (0.62, 106, 84, -90, 420, 366), (0.6, 66, 60, -68, 402, 368),
    ]
    skin = []
    for start, w, f, b, front, behind in pick(band, g, (0, 1, 2, 3), (1, 2, 3)):
        t = np.linspace(start, 2 * np.pi - start, n)
        s, c = np.sin(t), np.cos(t)
        k = np.clip(c, 0, 1) ** 1.3
        x = MID + np.sign(s) * abs(s) ** 0.8 * w
        skin.append(np.column_stack([x, front * k + behind * (1 - k), (f + b) / 2 + np.sign(c) * abs(c) ** 0.8 * (f - b) / 2]))
    g.pad()
    g.loft("collar", skin, (False, False), closed=False)
    for ring in range(len(skin)):
        g.local += [[a, min(ring, len(skin) - 1 - ring) / 2] for a in np.linspace(-1, 1, n)]
    if g.lod:
        return
    g.core = lambda p: np.array([p[0], p[1], 0])
    for side in (-1, 1):
        # Top edge along the throat, bottom edge running out to the point.
        corners = np.array([(30, 420), (88, 436), (46, 530), (112, 500)], float)

        def at(u, v, side=side):
            top = corners[0] * (1 - u) + corners[1] * u
            low = corners[2] * (1 - u) + corners[3] * u
            px, py = top * (1 - v) + low * v
            p = ff.torso_at(side * px, py, off=10 + 5 * u)
            return p

        g.relief("lapel", at, (0, 1), (0, 1), 9, (2, 3) if g.lod == 0 else (1, 1), 1.0)


def torso(g):
    rows = pick(ff.TORSO, g, (0, 2, 4, 7, 9, 12), (0, 4, 8, 12)) if g.lod else [ff.TORSO[i] for i in (0, 1, 3, 4, 5, 6, 7, 8, 10, 12)]
    g.loft("jacket", column([(y, MID - w, MID + w, (f - b) / 2, (f + b) / 2) for y, w, f, b in rows], g.round, 2.5), (True, True))
    if g.lod < 2:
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


def frame_buckle(g, centre, w, h, at_y, radius=8.0):
    """A metal frame standing on the webbing: the strap shows through it."""
    cx, cy = centre
    a = np.linspace(0, 2 * np.pi, 13)
    s, c = np.sin(a), np.cos(a)
    x = cx + np.sign(s) * np.abs(s) ** 0.45 * w
    y = cy + np.sign(c) * np.abs(c) ** 0.45 * h
    path = np.array([at_y(px, py) for px, py in zip(x, y)])
    if g.lod:
        # Far away a plain metal plate.
        g.relief("buckle", lambda u, y: at_y(u, y), (cx - w, cx + w), (cy - h, cy + h), 6, (1, 1), 0.9)
        return
    r = radius
    g.loft("buckle", branch(np.column_stack([path, np.full((len(path), 2), r)]), 4), (False, False))
    if g.lod == 0:
        bar = np.array([at_y(cx, cy - h * 0.8), at_y(cx, cy + h * 0.8)])
        g.loft("buckle", branch(np.column_stack([bar, np.full((2, 2), r * 0.7)]), 4), (True, True))


def harness(g):
    """Parachute straps over the shoulders, chest strap, two belts, pouches and the back pack."""
    if g.lod == 2:
        return
    at_ = ff.torso_at
    ring_belt(g, 794, 828, 1.06)
    g.core = lambda p: np.array([p[0], p[1], 0])
    for side in (-1, 1):
        across = 88 * side
        front = [at_(across * k, y, off=5) for y, k in ((850, 0.93), (790, 0.93), (720, 0.95), (620, 0.98), (530, 1.02), (470, 1.03), (432, 0.98), (412, 0.82))]
        back = [at_(across * 0.9 * k, y, True, 5) for y, k in ((412, 0.85), (432, 1.0), (480, 1.0), (560, 1.0), (680, 1.0), (810, 1.0))]
        top = [front[-1] * (1 - t) + back[0] * t + [0, -16, 0] for t in (0.25, 0.5, 0.75)]
        path = np.array(front + top + back)

        def at(u, v, path=path):
            q = np.clip(v, 0, len(path) - 1.001)
            i = int(q)
            p = path[i] * (1 - q + i) + path[i + 1] * (q - i)
            y = min(max(p[1], 416), 840)
            slope = at_(across + 10, y)[2] - at_(across - 10, y)[2]
            return p + np.array([u, 0, np.sign(p[2]) * slope / 20 * u * min(1, abs(p[2]) / 60)])

        if g.lod == 0:
            g.relief("strap", at, (-29, 29), (0, len(path) - 1), 10, (1, 18), 1.0)
        frame_buckle(g, (across, 566), 36, 40, lambda u, y: at_(u, y, off=23))
    if g.lod == 0:
        g.relief("chest", lambda u, y: at_(u, y, off=7), (-150, 150), (660, 722), 8, (8, 1), 1.0)
        g.relief("chest", lambda u, y: at_(u, y, True, 6), (-150, 150), (640, 700), 8, (6, 1), 1.0)
    frame_buckle(g, (MID, 691), 30, 52, lambda u, y: at_(u - MID, y, off=24), 9.5)
    frame_buckle(g, (MID, 854), 32, 22, lambda u, y: np.array([u, y, at_(u - MID, 854)[2] + 32]), 7)

    def box(part, across, y, w, h, deep, back=False):
        x, z = MID + across, at_(across, y, back)[2]
        e = oval([14, 4][g.lod], 5)
        out = -1 if back else 1
        rows = ((-14, 1.0), (deep - 10, 1.0), (deep, 0.84))
        rings = [np.column_stack([x + e[0] * w * k, y + e[1] * h * k, np.full(len(e[0]), z + out * d)]) for d, k in rows]
        g.loft(part, [r[::-1] for r in rings] if back else rings, (False, True))

    for side in (-1, 1):
        box("pouch", 124 * side, 866, 42, 42, 36)
    if g.lod == 0:
        box("pack", 0, 612, 118, 140, 66, True)
    # The hip belt that carries the pouches.
    if g.lod:
        return
    n = 22
    a = np.arange(n + 1) * 2 * np.pi / n
    s, c = np.sin(a), np.cos(a)
    path = np.column_stack([MID + np.sign(s) * np.abs(s) ** 0.8 * 196, np.full(n + 1, 854.0), np.sign(c) * np.abs(c) ** 0.8 * 124 - 4])
    g.loft("belt", branch(np.column_stack([path, np.full(n + 1, 13.0), np.full(n + 1, 19.0)]), [5, 3][g.lod]), (False, False))


# Helmet shell: centre height and depth, radii.
HY, HD, RX, RY, RD = 242.0, -18.0, 188.0, 196.0, 176.0
# Degrees from the front against the height of the lower edge.
EDGE = ([0, 26, 40, 48, 58, 76, 100, 140, 180], [204, 204, 212, 262, 350, 372, 370, 354, 346])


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
    t = np.arange(34) * 2 * np.pi / 34
    if g.lod:
        half = [[0, 40, 58, 100, 145], [0, 40, 100, 180]][g.lod - 1]
        t = np.radians(half + [-a for a in half[::-1] if 0 < a < 180])
    ks = pick([0, 0.06, 0.13, 0.22, 0.32, 0.44, 0.57, 0.71, 0.84, 0.94, 1.0], g, (0, 3, 5, 7, 8, 10), (0, 4, 7, 10))
    # Inside of the shell, then out over the edge and up to the crown.
    rings = ([helmet_point(t, 0.04, 0.86)] if g.lod < 2 else []) + [helmet_point(t, k) for k in ks[:-1]]
    crown = helmet_point(t, 1.0)
    rings.append(helmet_point(t, 0.965))
    rings.append(crown)
    g.loft("dome", rings, (False, True))
    if g.lod == 0:
        # Lining from the edge in to the head, so the opening never shows the sky.
        g.loft("rim", [helmet_point(t, 0.16, 0.6), helmet_point(t, 0.02, 0.97)], (False, False))
    if g.lod < 2:
        # Snug padded leather edge round the face opening and the nape, flush with the shell.
        m = [34, 8][g.lod]
        a = np.linspace(-np.pi, np.pi, m + 1)
        side = np.clip((np.abs(a) - 0.7) / 0.35, 0, 1) * np.clip((2.0 - np.abs(a)) / 0.35, 0, 1)
        tube(g, "rim", helmet_point(a, 0.022, 0.965), 9.5 + 5 * side, [5, 3][g.lod], (False, False))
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
    """One side; mirrored by the caller. Large white ear dome, rounded amber lamps and the strap below."""
    if g.lod == 2:
        # A stubby octahedron is all the far tier can spend on an ear dome.
        square = lambda x, k: np.array([[x, 300 - 92 * k, -22], [x, 300, -22 + 86 * k], [x, 300 + 92 * k, -22], [x, 300, -22 - 86 * k]], float)
        g.loft("cup", [square(352, 1.0), square(288, 0.7)], (False, True))
        return
    n, rows = [(16, 6), (5, 3)][g.lod]
    blob(g, "cup", (340, 300, -22), (58, 92, 86), n, rows)
    lamps = [((286, 272, 2), 23), ((296, 346, -8), 27)]
    p = helmet_point(np.array(-1.2), 0.42, 1.0)
    lamps.append(((p[0] + 4, p[1], p[2] + 6), 22))
    for centre, r in lamps:
        x, y, d = centre
        n = [12, 5][g.lod]
        a = np.arange(n) * 2 * np.pi / n
        ring = lambda out, k: np.column_stack([np.full(n, x - out), y + np.cos(a) * r * k, d + np.sin(a) * r * k])
        if g.lod == 0:
            g.loft("collet", [ring(-12, 1.15), ring(4, 1.15), ring(6, 0.8)], (False, False))
            g.loft("knob", [ring(4, 0.82), ring(12, 0.68), ring(17, 0.3)], (False, True))
        else:
            g.loft("knob", [ring(-6, 1.0), ring(12, 0.6)], (False, True))
    if g.lod:
        return
    tube(g, "tab", [(372, 360, -8), (384, 396, 2), (398, 426, 10)], [13.0, 10.0, 8.0], [5, 3][g.lod])


def goggle_depth(x):
    return 128 - 72 * (np.abs(x - MID) / 126) ** 2.4


# One wide visor: its outline on one side from the brow centre to the nose notch.
LENS = [(0, 222), (42, 213), (96, 212), (126, 226), (135, 254), (124, 286), (100, 307), (64, 314), (34, 303), (18, 281), (0, 272)]


def goggles(g):
    half = np.array(LENS if g.lod == 0 else [LENS[i] for i in (0, 2, 4, 6, 8, 10)], float)
    if g.lod == 0:
        ext = np.vstack([half[1] * [-1, 1], half, half[-2] * [-1, 1]])
        mid = (9 * (ext[1:-2] + ext[2:-1]) - ext[:-3] - ext[3:]) / 16
        half = np.array([q for i in range(len(half) - 1) for q in (half[i], mid[i])] + [half[-1]])
    # Around the whole visor: right side down, left side back up.
    ring = np.vstack([half, half[-2:0:-1] * [-1, 1]])
    centre = np.array([0.0, 256])
    at = lambda pts, k: np.column_stack([MID + pts[:, 0], pts[:, 1], goggle_depth(MID + pts[:, 0]) + k])
    steps = [(1.0, -34), (1.0, -2), (0.82, 7), (0.55, 11), (0.2, 13)]
    rings = [at(centre + (ring - centre) * s, k) for s, k in pick(steps, g, (0, 1, 3), (0, 2))]
    g.loft("shield", rings, (False, True))
    if g.lod < 2:
        tube(g, "frame", at(np.vstack([ring, ring[:2]]), 1), 14.0 - g.lod, [4, 3][g.lod], (False, False))
        for side in (-1, 1):
            tube(g, "frame", [(MID + side * 126, 248, 60), (MID + side * 148, 250, 32), (MID + side * 166, 254, -6)], 12.0, [4, 3][g.lod])


def mic(g):
    if g.lod:
        return
    path = [(350, 318, 6), (380, 352, 62), (424, 370, 100), (478, 370, 118), (522, 360, 122)]
    tube(g, "mic", path, 9.0, [6, 3][g.lod])
    blob(g, "foam", (542, 353, 120), (28, 19, 19), [10, 5][g.lod], [5, 3][g.lod])


def hair(g):
    if g.lod:
        return
    n = [8, 5, 4][g.lod]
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
    arms(g)
    badge(g)
    cups(g)
    g.mirror(*start)
    torso(g)
    harness(g)
    ff.head(g)
    if g.lod:
        # A wide plug from inside the chest to inside the skull, so the far tiers never open at the neck.
        g.loft("knit", column([(480, 420, 604, 80, -8), (320, 452, 572, 60, -10)], [0, 6, 5][g.lod]), (False, True))
    hair(g)
    helmet(g)
    goggles(g)
    mic(g)
    g.pad()
    v, f = np.array(g.v), np.array(g.f)
    area = np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1)
    return v, f[area > 1e-3], np.array(g.part), np.array(g.local)
