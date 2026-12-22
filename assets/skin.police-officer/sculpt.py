"""Low-poly body of the police officer: the guardsman's legs, boots, arms, gloves and face with
a service cap, rolled cuffs, a padded vest with a name patch and three studded pouches.

Same pixel space as assets/skin.national-guard/sculpt.py: (x, y down, d towards the viewer).
"""

from pathlib import Path
import sys

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "skin.national-guard"))
import sculpt as base  # noqa: E402  the guardsman's sculpt
from sculpt import MID, SOLE, TALL, Sculpt, block, branch, column, boots, oval, pick, raised, space, turned  # noqa: E402

base.SIDES = [(18, 13, 5), *base.SIDES[1:]]

# Short sleeves: they end in the rolled cuff at the elbow.
base.SLEEVE = [  # hem to shoulder: x, y, d, half width, half depth
    (417, 524, -17, 37, 39), (420, 518, -17, 45, 46), (424, 510, -18, 46, 47), (431, 497, -18, 45, 46),
    (438, 482, -18, 48, 49), (451, 460, -18, 50, 51), (461, 440, -18, 51, 53), (474, 420, -17, 52, 55),
    (487, 401, -16, 54, 57), (505, 395, -13, 48, 54), (531, 393, -10, 36, 47), (562, 390, -8, 23, 34),
]

NEAR = base.SLEEVE
# Far away the sleeve itself runs on over the elbow; paint.py draws the cuff and the arm on it.
FAR = [(401, 562, -17, 30, 30), NEAR[1], (424, 510, -17, 50, 51), *NEAR[3:]]

base.LEG = np.array([  # bottom to top: y, left, right, half depth, centre depth
    (1074, 457, 551, 57, -8), (1056, 449, 563, 63, -8), (1036, 443, 571, 70, -8), (1018, 448, 567, 67, -7),
    (1000, 445, 573, 71, -6), (980, 451, 568, 67, -5), (952, 447, 574, 72, -3), (920, 460, 576, 66, 0), (876, 455, 594, 75, 5),
    (850, 464, 599, 74, 9), (790, 471, 613, 80, 12), (740, 480, 622, 81, 12), (704, 497, 626, 76, 9), (668, 524, 622, 58, 6),
], float)


def trouser_legs(g):
    g.loft("leg", column(pick(base.LEG, g.lod, (0, 2, 6, 9, 11, 13), (0, 2, 9, 13)), g.limb, 2.2), (False, False))
    if g.lod == 0:
        raised(g, "cargo", base.leg_skin, [10, 40, 68, 96, 122], [758, 815, 884, 906], 8)
        raised(g, "flap", base.leg_skin, [6, 40, 68, 96, 126], [724, 750, 777], 12)
    elif g.lod == 1:
        raised(g, "cargo", base.leg_skin, [14, 122], [735, 906], 9)


def cuffs(g):
    """The thick turned-up cuff and the bare forearm running into it."""
    if g.lod:
        return
    cuff = [(410, 539, -17, 39, 40), (409, 538, -17, 54, 55), (416, 527, -17, 60, 61), (430, 504, -18, 61, 62), (437, 492, -18, 57, 58), (440, 487, -18, 47, 48)]
    g.loft("cuff", branch(cuff, g.limb, 2.2), (False, False), gain=0.9)
    g.loft("forearm", branch([(432, 496, -18, 30, 31), (401, 564, -17, 29, 30), (398, 570, -17, 27, 28)], g.limb), (False, False), gain=0.6)


def trunk(g):
    lod = g.lod
    pelvis = [(752, 502, 750, 62, 8), (712, 486, 766, 86, 8), (664, 488, 764, 91, 6), (626, 498, 754, 91, 4), (592, 510, 742, 84, 3)]
    g.loft("pelvis", column(pick(pelvis, lod, (0, 4), (0, 4)), g.round, 2.4), (lod < 2, False), gain=0.6)
    # Shirt: the front dips to the open throat.
    n = g.round
    t = np.pi + np.arange(n) * 2 * np.pi / n
    turn = np.degrees(np.abs(np.arctan2(np.sin(t), np.cos(t))))
    shirt = [(470, 508, 744, 70, -2), (410, 498, 754, 72, -4), (372, 496, 756, 70, -7), (342, 512, 740, 62, -8), (322, 562, 690, 46, -8)]
    shirt = np.array(column(pick(shirt, lod, (0, 2, 4), (0, 2, 4)), n, 2.4))
    dip = np.interp(turn, [0, 26, 60, 180], [54, 30, 0, 0])
    shirt[-1, :, 1] += dip
    shirt[-1, :, 2] += np.interp(turn, [0, 26, 60], [26, 14, 0])
    if lod == 0:
        shirt[-2, :, 1] += dip * 0.95
        shirt[-2, :, 2] += np.interp(turn, [0, 26, 60], [14, 6, 0])
    if lod == 0:
        # The chest reaches the vest, so no gap opens between them at the throat.
        forward = np.interp(turn, [0, 30, 60], [21, 14, 0])
        shirt[1, :, 2] += forward
        shirt[-2, :, 2] += forward * 0.6
        # The neckline turns in round the throat; a flat lid would fold into a ridge there.
        top = shirt[-1]
        middle = np.array([MID, top[:, 1].mean(), -8.0])
        inner = middle + (top - middle) * [0.52, 0, 0.52]
        inner[:, 1] = top[:, 1] + 9
        shirt = np.concatenate([shirt, inner[None]])
    g.loft("shirt", shirt, (False, False), gain=0.7)
    # Padded vest: full chest, drawn in at the waist, closed all round.
    vest = [
        (640, 510, 742, 94, 3), (628, 501, 751, 100, 3), (590, 506, 746, 96, 3), (540, 499, 753, 101, 4), (486, 488, 764, 108, 5),
        (446, 490, 762, 108, 4), (422, 508, 744, 102, 2), (408, 522, 730, 90, 0),
    ]
    vest = np.array(column(pick(vest, lod, (0, 2, 4, 7), (0, 7)), g.round, 3.0))
    out = np.abs(np.sin(t)) ** 3
    vest[-1, :, 1] += out * 30
    if lod == 0:
        vest[-2, :, 1] += out * 26
        vest[-3, :, 1] += out * 10
    if lod == 0:
        # A rolled-in neckline in place of a flat lid, which showed as a ridge at the throat.
        top = vest[-1]
        middle = np.array([MID, 0, 0.0])
        inner = middle + (top - middle) * [0.55, 1, 0.55]
        inner[:, 1] += 16
        vest = np.concatenate([vest, inner[None]])
    g.loft("vest", vest, (lod < 2, lod > 0), focus=0.7)
    # The leather belt stands out below the vest.
    belt = [(678, 500, 752, 96, 3), (672, 488, 764, 108, 3), (646, 494, 758, 109, 3), (636, 506, 746, 98, 3)]
    if lod == 0:
        g.loft("belt", column(belt, g.round, 2.8), (False, False), gain=0.8)
    if lod == 0:
        for x, yaw, d in ((0, 0, 108), (-69, -13, 101), (69, 13, 101)):
            facing = turned(yaw=yaw)
            centre = np.array([MID + x, 608.0, d + 3])
            block(g, "pouch", centre, (33, 43, 21), facing, ((1, 0.86), (0.82, 1), (-0.82, 1), (-1, 0.86)), 8, 6.0, (True, True))
            lid = centre + facing @ np.array([0, -22, 4.0])
            block(g, "lid", lid, (34.5, 21, 22), facing, ((1, 0.9), (0.6, 1.02), (-0.7, 1.0), (-1, 0.86)), 8, 6.0, (True, True), gain=1.1)
            stud = centre + facing @ np.array([0, -7, 27.0])
            block(g, "stud", stud, (10.5, 10.5, 5), facing, ((1, 0.55), (0.45, 1), (-0.45, 1), (-1, 0.55)), 6, 2.0, (False, True), gain=1.6)
        # Name patch, proud of the chest.
        block(g, "patch", (MID, 488, 109), (94, 49, 10), None, ((1, 0.95), (0.82, 1), (-0.82, 1), (-1, 0.95)), 10, 9.0, (True, True), focus=1.5, gain=1.5)
    else:
        rows = np.array(column([(676, 498, 754, 106, 3), (566, 508, 744, 102, 3)], g.round, 2.8))
        ahead = np.clip((rows[:, :, 2] - 30) / 70, 0, 1)
        rows[:, :, 2] += 22 * ahead
        g.loft("pouch", rows, (True, lod == 1), focus=0.8)
    if lod < 2:
        # Padded straps lie on the shoulder and run into the vest front and back.
        path = [(468, 104), (446, 110), (408, 102), (378, 76), (358, 50), (342, 20), (338, -12), (346, -46), (368, -74), (402, -96), (442, -106), (464, -100)]
        lean = np.interp([p[0] for p in path], [330, 400, 470], [96, 86, 76])
        path = [(MID - x, y, d) for x, (y, d) in zip(lean, path)]
        if lod:
            path = [path[i] for i in (0, 2, 6, 10)] if lod == 1 else path
            path = [path[i] for i in (0, 1, 3)] if len(path) == 4 else path
        rings = []
        s, c = oval(6 if lod == 0 else 4, 4.0, np.pi + (0 if lod == 0 else np.pi / 4))
        for i, p in enumerate(path):
            p = np.array(p, float)
            run = np.array(path[min(i + 1, len(path) - 1)], float) - np.array(path[max(i - 1, 0)], float)
            run /= np.linalg.norm(run)
            wide = np.array([1.0, 0, 0]) - run[0] * run
            wide /= np.linalg.norm(wide)
            up = np.cross(run, wide)
            up = up if up @ (p - [p[0], 440, 0]) > 0 else -up
            rings.append(p + s[:, None] * wide * 27 + c[:, None] * up * 14)
        start = g.mark()
        g.loft("strap", rings, (lod == 0,) * 2)
        g.mirror(start)
    if lod == 0:
        base.collar(g)
        # Brass buttons at the shoulder seams.
        start = g.mark()
        block(g, "epaulet", (MID - 134, 366, 42), (14, 14, 8), turned(yaw=-22, pitch=30), ((1, 0.55), (0.4, 1), (-0.4, 1), (-1, 0.55)), 6, 2.0, gain=1.4)
        g.mirror(start)
    neck = [(420, 588, 664, 34, 32), (376, 580, 672, 46, 8), (330, 582, 670, 44, -2), (262, 586, 666, 40, -6)]
    g.loft("neck", column(pick(neck, lod, (1, 3), (1, 3)), g.limb), (False, False), gain=0.8 if lod == 0 else 0.5)


CAP_LIFT = 9


def ring(t, y, half, front, back, rise=0.0, power=2.25):
    """A level of the cap: `t` round the head (0 faces the viewer). `rise` lifts its front."""
    s, c = np.sin(t), np.cos(t)
    k = 2 / power
    mid = -10.0
    d = mid + np.sign(c) * abs(c) ** k * np.where(c >= 0, front - mid, mid - back)
    return np.stack([MID + np.sign(s) * abs(s) ** k * half, y - CAP_LIFT - rise * np.clip(c, 0, 1) ** 2 + 0 * t, d], -1)


def cap(g):
    lod = g.lod
    n = [20, 8, 6][lod]
    t = np.pi + np.arange(n) * 2 * np.pi / n
    # Band, then the crown flaring over it: higher at the front, closed on top.
    band = [ring(t, 148, 106, 108, -118), ring(t, 112, 111, 116, -120, 4)]
    crown = [
        ring(t, 102, 108, 112, -116, 6), ring(t, 90, 129, 130, -142, 10), ring(t, 66, 140, 139, -152, 22),
        ring(t, 50, 132, 130, -146, 30), ring(t, 40, 104, 104, -122, 30), ring(t, 36, 52, 50, -72, 22),
    ]
    if lod:
        crown = [crown[i] for i in ((2, 5) if lod == 1 else (2,))]
    g.loft("capband", band, (False, False), focus=0.3)
    g.loft("cap", [band[-1]] + crown, (False, True), focus=0.3)
    # Visor: a curved peak with a thin edge.
    m = [11, 4, 3][lod]
    a = np.radians(np.linspace(-74, 74, m))
    reach = np.cos(a / 74 * 90) ** 0.7
    inner = ring(a, 141, 104, 106, -118)
    outer = ring(a, 141, 116, 108, -118)
    outer[:, 2] += 50 * reach
    outer[:, 1] += 6 + 9 * reach
    g.sheet("visor", [inner, outer], (0, -1, 0.2), gain=1.2)
    if lod == 0:
        g.sheet("visor", [inner + [0, 7, 0], outer + [0, 5, 0]], (0, 1, 0), gain=0.6)
        g.sheet("visor", [outer, outer + [0, 5, 0]], (0, 0, 1), gain=0.6)
    if lod:
        return
    # Eight-pointed badge on the front of the crown.
    a = np.arange(16) * np.pi / 8
    tip = np.where(np.arange(16) % 2 == 0, 1.0, 0.8)
    star = lambda k, d: np.column_stack([MID + np.sin(a) * 37 * k * tip, 72 - CAP_LIFT - np.cos(a) * 40 * k * tip, np.full(16, d) + np.cos(a) * 5 * k])
    g.loft("badge", [star(1.05, 130), star(1.0, 148), star(0.62, 153)], (False, True), gain=1.8)
    # Under side of the cap, so no daylight shows above the hair.
    under = ring(t, 146, 101, 102, -112)
    top = under.mean(0) + (under - under.mean(0)) * 0.3 - [0, 40, 0]
    g.grid("liner", [under, top], True, (False, True), flip=False, gain=0.12)
    for angle in (-58, 58):
        r = np.radians(np.array([float(angle)]))
        centre = ring(r, 128, 112, 116, -120)[0]
        block(g, "capstud", centre, (13, 13, 7), turned(yaw=angle * 0.75), ((1, 0.55), (0.4, 1), (-0.4, 1), (-1, 0.55)), 6, 2.0, gain=1.5)


def lock(g, path, width):
    """A flat tapering strand from its root to a flicked tip: (x from the middle, y, d) points."""
    p = np.array(path, float)
    ends = np.array([2 * p[0] - p[1], *p, 2 * p[-1] - p[-2]])
    curve = []
    for i, t in ((0, 0.0), (0, 0.55), (1, 0.1), (1, 0.65), (2, 0.3), (2, 1.0)):
        a, b, c, d = ends[i : i + 4]
        curve.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3))
    rows = [(MID + x, y, d, width * k, width * k * 0.8) for (x, y, d), k in zip(curve, (0.8, 1.02, 1.04, 0.85, 0.55, 0.08))]
    g.loft("curl", branch(rows, 6, 2.0), (False, False), gain=0.6)


LOCKS = [  # fringe swept to his left under the peak, then tufts over the ears and the nape
    ([(-28, 134, 70), (-62, 152, 98), (-90, 174, 88), (-110, 196, 74)], 23),
    ([(8, 132, 76), (-20, 150, 108), (-52, 160, 110), (-86, 174, 96)], 19),
    ([(34, 134, 74), (26, 148, 108), (6, 155, 114), (-20, 166, 110)], 14),
    ([(40, 134, 66), (68, 146, 88), (86, 160, 84), (100, 168, 84)], 17),
    ([(66, 134, 40), (98, 154, 52), (108, 180, 52), (132, 182, 36)], 22),
    ([(-78, 134, 36), (-112, 156, 38), (-120, 192, 28), (-108, 224, 34)], 24),
    ([(78, 134, 8), (116, 160, 4), (122, 196, 0), (108, 232, 12)], 24),
    ([(-86, 136, -14), (-122, 172, -22), (-122, 210, -30), (-142, 230, -28)], 24),
    ([(86, 136, -26), (118, 174, -36), (116, 216, -42), (136, 236, -42)], 24),
    ([(-60, 140, -68), (-92, 188, -82), (-84, 232, -76), (-102, 254, -62)], 28),
    ([(60, 140, -68), (92, 190, -82), (82, 234, -76), (98, 256, -62)], 28),
    ([(-20, 150, -88), (-38, 200, -106), (-28, 244, -96), (-44, 272, -82)], 30),
    ([(20, 150, -88), (38, 200, -106), (24, 246, -96), (36, 274, -82)], 30),
]


def sculpt(lod):
    g = Sculpt(lod)
    start = g.mark()
    trouser_legs(g)
    boots(g)
    base.SLEEVE = FAR if lod else NEAR
    plain = g.loft

    def seated(part, rings, *a, **more):
        # The knuckle pad sits down into the glove instead of standing off it.
        if part == "pad":
            rings = [r - (r - [321, 689, 7]) * 0.08 - [-0.5, 0, 1.5] for r in rings]
        plain(part, rings, *a, **more)

    g.loft = seated
    base.arms(g)
    g.loft = plain
    cuffs(g)
    g.mirror(start)
    trunk(g)
    plain = g.loft
    # The guardsman's curls are beads meant to peek from a helmet; keep only the mop under them.
    g.loft = lambda part, rings, *a, **more: None if part == "curl" and more.get("gain") == 0.4 else plain(part, rings, *a, **more)
    base.head(g)
    g.loft = plain
    cap(g)
    if lod == 0:
        for path, width in LOCKS:
            lock(g, path, width)
    enlarge(g, {"face": 1.8, "badge": 1.6, "patch": 1.25})
    return g


def enlarge(g, gains):
    """Give small pieces that are read up close a larger share of the map."""
    for i, (w, h, part) in enumerate(g.charts):
        k = gains.get(part)
        if k:
            g.charts[i] = (w * k, h * k, part)
            for j, chart in enumerate(g.chart):
                if chart == i:
                    g.uv[j] = (np.asarray(g.uv[j]) * k).tolist()


def proportion(points, part):
    """The guardsman's chunky build, with the legs a little closer together."""
    known = {"cuff": "sleeve", "patch": "vest", "stud": "pouch", "epaulet": "strap"}
    alias = np.array([known.get(p, p) for p in part])
    out = base.proportion(points, alias)
    side = np.where(points[:, 0] < MID, 1, -1)
    lower = np.isin(part, ["leg", "cargo", "flap", "boot", "sole"])
    shift = 8 * np.clip((points[:, 1] - 700) / 120, 0, 1) * lower
    inner = MID - (MID - out[:, 0]) * side + shift
    inner = np.where(lower, np.minimum(inner, MID - 5 * np.clip((points[:, 1] - 720) / 60, 0, 1)), inner)
    out[:, 0] = MID - (MID - inner) * side
    return out
