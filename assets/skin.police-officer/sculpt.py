"""Low-poly body of the police officer: the guardsman's legs, boots, arms, gloves and face with
a service cap, rolled cuffs, a padded vest with a name patch and three studded pouches.

Same pixel space as assets/skin.national-guard/sculpt.py: (x, y down, d towards the viewer).
"""

from pathlib import Path
import sys

import numpy as np
import trimesh

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "skin.national-guard"))
import sculpt as base  # noqa: E402  the guardsman's sculpt
from sculpt import MID, SOLE, TALL, Sculpt, block, branch, column, oval, pick, raised, space, turned  # noqa: E402

base.SIDES = [(18, 13, 5), *base.SIDES[1:]]
base.SHARED = base.SHARED | {"finger", "wrist", "lug", "welt", "sole"}
base.FACE = base.FACE * [1, 1, 1]
base.FACE[:, 1] *= np.interp(base.FACE[:, 0], [135, 190, 215, 238, 256, 272, 286, 303], [0.99, 0.98, 0.96, 0.92, 0.86, 0.79, 0.72, 0.6])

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
    (850, 464, 599, 74, 9), (790, 471, 613, 80, 12), (740, 482, 623, 82, 11), (704, 488, 626, 82, 9), (664, 497, 627, 80, 7), (636, 508, 627, 74, 5),
], float)


def trouser_legs(g):
    g.loft("leg", column(pick(base.LEG, g.lod, (0, 2, 6, 9, 11, 14), (0, 2, 9, 14)), g.limb, 2.2), (False, False))
    if g.lod == 0:
        raised(g, "cargo", base.leg_skin, [10, 40, 68, 96, 122], [758, 815, 884, 906], 8)
        raised(g, "flap", base.leg_skin, [6, 40, 68, 96, 126], [724, 750, 777], 12)
        stud_at = np.array(base.leg_skin(44, 757, 15))
        block(g, "stud2", stud_at, (9, 9, 5), turned(yaw=-40), ((1, 0.55), (0.45, 1), (-0.45, 1), (-1, 0.55)), 6, 2.0, (False, True), gain=2.0)


def surface(g, *parts):
    """The skin of the pieces built so far: `hit(point, towards)` gives where a ray lands on it."""
    faces = [f for f in g.f if g.part[f[0]] in parts]
    mesh = trimesh.Trimesh(np.array(g.v), np.array(faces), process=False)

    def hit(point, towards):
        point, towards = np.array(point, float), np.array(towards, float)
        towards /= np.linalg.norm(towards)
        spots, _, _ = mesh.ray.intersects_location([point - towards * 300], [towards], multiple_hits=True)
        if not len(spots):
            return point
        return spots[np.argmin((spots - point) @ towards)]

    return hit


def cuffs(g):
    """The thick turned-up cuff and the bare forearm running into it."""
    # One closed arm from inside the sleeve to inside the glove, so no seam can open below the cuff.
    arm = [(432, 496, -18, 37, 38), (414, 534, -18, 43, 44), (396, 572, -17, 42, 43), (379, 608, -14, 37, 37), (362, 644, -11, 32, 32)]
    g.loft("forearm", branch(pick(arm, g.lod, (1, 4), (1, 4)), g.limb), (False, False), gain=0.6)
    if g.lod == 2:
        return
    if g.lod:
        g.loft("cuff", branch([(410, 540, -17, 34, 35), (416, 527, -17, 60, 61), (440, 487, -18, 56, 57)], 5, 2.2), (False, False))
        return
    # A thick roll: from the arm out over the lip and back up onto the sleeve.
    cuff = [(420, 522, -18, 31, 32), (411, 539, -18, 34, 35), (406, 547, -18, 42, 43), (406, 547, -18, 51, 52), (411, 537, -18, 58, 59),
            (422, 517, -18, 60, 61), (435, 494, -18, 58, 59), (442, 483, -18, 53, 54), (443, 481, -18, 45, 46)]
    g.loft("cuff", branch(cuff, g.limb, 2.1), (False, False), gain=0.9)


def collar(g):
    """Two solid folded leaves from the nape to the throat over a buttoned placket."""
    # fold line and outer edge: x from the middle, y, d
    fold = [(0, 316, -56), (34, 318, -48), (52, 323, -16), (55, 332, 18), (42, 348, 52), (17, 370, 76)]
    edge = [(0, 346, -78), (48, 348, -68), (78, 356, -28), (90, 372, 28), (84, 398, 84), (45, 430, 118)]
    if g.lod:
        fold, edge = [fold[i] for i in (1, 5)], [edge[i] for i in (1, 5)]
    rings = []
    for f, e in zip(fold, edge):
        f, e = np.array(f, float) + [MID, 0, 0], np.array(e, float) + [MID, 0, 0]
        out = e - [MID, e[1], -8]
        out /= np.linalg.norm(out)
        thick = out * 8 + [0, -6, 0]
        ring = [f - thick * 0.5, f + thick * 0.8, (f + e) / 2 + thick * 1.6, e + thick * 0.5, e - thick * 0.6, (f + e) / 2 - thick * 0.6]
        rings.append(np.array(ring if not g.lod else [ring[0], ring[2], ring[3], ring[5]]))
    start = g.mark()
    g.loft("collar", rings, (True, True), gain=1.4)
    g.mirror(start)
    if g.lod:
        return
    on = surface(g, "shirt", "vest")
    rows = []
    for y in (374, 390, 408, 428):
        half = 17
        rows.append(np.array([on((MID + x, y, 60), (0, 0, -1)) + [0, 0, lift] for x, lift in ((-half, -3), (-half + 1, 5), (half - 1, 5), (half, -3))]))
    g.loft("placket", rows, (True, True), gain=1.4)
    for y in (388, 408):
        at = on((MID, y, 60), (0, 0, -1)) + [0, 0, 6]
        block(g, "button", at, (4.6, 4.6, 3), None, ((1, 0.55), (0.45, 1), (-0.45, 1), (-1, 0.55)), 6, 2.0, (False, True), gain=2.0)


def trunk(g):
    lod = g.lod
    pelvis = [(752, 560, 692, 30, 8), (716, 520, 732, 66, 8), (670, 500, 752, 84, 6), (626, 500, 752, 88, 4), (592, 510, 742, 84, 3)]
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
        block(g, "patch", (MID, 514, -103), (92, 40, 9), turned(yaw=180), ((1, 0.95), (0.82, 1), (-0.82, 1), (-1, 0.95)), 10, 9.0, (True, True), focus=1.5, gain=1.1)
    else:
        rows = np.array(column([(676, 498, 754, 106, 3), (566, 508, 744, 102, 3)], g.round, 2.8))
        ahead = np.clip((rows[:, :, 2] - 30) / 70, 0, 1)
        rows[:, :, 2] += 22 * ahead
        g.loft("pouch", rows, (True, lod == 1), focus=0.8)
    if lod < 2:
        # Wide flat padded straps over the shoulder, ending in a stitched box above the patch.
        path = [(424, 111), (408, 108), (378, 82), (356, 54), (342, 22), (338, -12), (346, -46), (368, -74), (402, -96), (442, -106), (464, -100)]
        lean = np.interp([p[0] for p in path], [330, 400, 470], [94, 82, 74])
        path = [(MID - x, y, d) for x, (y, d) in zip(lean, path)]
        if lod:
            path = [path[i] for i in (0, 4, 9)]
        rings = []
        s, c = oval(10 if lod == 0 else 4, 6.0, np.pi + (0 if lod == 0 else np.pi / 4))
        on = surface(g, "vest", "shirt")
        spine = np.array([(p[0], 440.0, 0.0) for p in path])
        spots = np.array([on(p, q - p) for p, q in zip(np.array(path, float), spine)])
        if lod == 0:
            # Smoothed along its run: it bridges the step from the shirt to the carrier.
            for _ in range(2):
                spots[1:-1] = (spots[:-2] + 2 * spots[1:-1] + spots[2:]) / 4
        for i, p in enumerate(spots):
            run = spots[min(i + 1, len(spots) - 1)] - spots[max(i - 1, 0)]
            run /= np.linalg.norm(run)
            wide = np.array([1.0, 0, 0]) - run[0] * run
            wide /= np.linalg.norm(wide)
            up = np.cross(run, wide)
            up = up if up @ (p - spine[i]) > 0 else -up
            rings.append(p + up * 3 + s[:, None] * wide * 29 + c[:, None] * up * 9)
        start = g.mark()
        g.loft("strap", rings, (True, True), gain=1.3)
        if lod == 0:
            top, low = (on((MID - 80, y, 100), (0, 0, -1)) for y in (400, 430))
            tip = np.degrees(np.arctan2(low[2] - top[2], low[1] - top[1]))
            block(g, "strapbox", (top + low) / 2 + [0, 0, 11], (33, 24, 6), turned(yaw=-7, pitch=-tip), ((1, 0.9), (0.8, 1), (-0.8, 1), (-1, 0.9)), 8, 7.0, gain=1.5)
        g.mirror(start)
    if lod == 0:
        # Webbing wrapped flat round the flanks of the carrier.
        start = g.mark()
        for y in (566, 602):
            left, right, half, mid = (np.interp(y, [540, 590, 628], v) for v in ([499, 506, 501], [753, 746, 751], [101, 96, 100], [4, 3, 3]))
            rings = []
            for turn in np.radians([38, 52, 66, 80, 96]):
                out = np.array([-np.sin(turn) ** (2 / 3.0), 0, np.sign(np.cos(turn)) * abs(np.cos(turn)) ** (2 / 3.0)])
                skin_ = np.array([MID + out[0] * (right - left) / 2, y, mid + out[2] * half])
                lift = np.array([-np.sin(turn), 0, np.cos(turn)])
                rings.append(np.array([skin_ - lift * 3 - [0, 12, 0], skin_ + lift * 6 - [0, 10, 0], skin_ + lift * 6 + [0, 10, 0], skin_ - lift * 3 + [0, 12, 0]]))
            g.loft("web", rings, (True, True), gain=1.2)
        g.mirror(start)
    if lod < 2:
        collar(g)
    if lod == 0:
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
    on = surface(g, "cap", "capband")

    def star(k, lift):
        x, y = np.sin(a) * 37 * k * tip, 72 - CAP_LIFT - np.cos(a) * 40 * k * tip
        return np.array([on((MID + u, v, 120), (0, 0, -1)) + [0, 0, lift] for u, v in zip(x, y)])

    g.loft("badge", [star(1.03, -3), star(1.0, 6), star(0.64, 11), star(0.5, 9)], (False, True), gain=1.8)
    # Under side of the cap, so no daylight shows above the hair.
    under = ring(t, 146, 101, 102, -112)
    top = under.mean(0) + (under - under.mean(0)) * 0.3 - [0, 40, 0]
    g.grid("liner", [under, top], True, (False, True), flip=False, gain=0.12)
    for angle in (-58, 58):
        r = np.radians(np.array([float(angle)]))
        centre = ring(r, 128, 112, 116, -120)[0]
        block(g, "capstud", centre, (13, 13, 7), turned(yaw=angle * 0.75), ((1, 0.55), (0.4, 1), (-0.4, 1), (-1, 0.55)), 6, 2.0, gain=1.5)


MOP = np.array([  # y, half width, half depth, centre depth
    (84, 70, 48, -30), (120, 108, 86, -23), (162, 122, 112, -30), (206, 120, 106, -37), (244, 102, 84, -42), (268, 74, 58, -44),
], float)


def skull(turn, y, lift):
    """A point over the hair mass: `turn` degrees from the face round the head."""
    w, h, mid = (np.interp(y, MOP[:, 0], MOP[:, k]) for k in (1, 2, 3))
    t = np.radians(turn)
    return np.array([MID + np.sin(t) * (w + lift), y, mid + np.cos(t) * (h + lift)])


def lock(g, path, width, thick=0.5):
    """A slim tapering tuft lying on the head: a ridged blade that narrows to a point."""
    p = np.array(path, float)
    rings = []
    for i, k in enumerate((0.7, 1.0, 0.86, 0.5, 0.05)):
        run = p[min(i + 1, len(p) - 1)] - p[max(i - 1, 0)]
        run /= np.linalg.norm(run)
        out = p[i] - [MID, min(p[i][1], 200.0), -30]
        out -= (out @ run) * run
        out /= np.linalg.norm(out)
        side = np.cross(run, out)
        w = width * k
        rings.append(np.array([p[i] - out * w * thick, p[i] - side * w, p[i] + out * w * thick, p[i] + side * w]))
    g.loft("curl", rings, (False, False), gain=1.0)


def strand(g, turn, y, length, width, sweep, flick, lift=5):
    """A lock from `turn`, `y`: it sweeps round by `sweep` degrees and flicks its tip away from the head."""
    # No two alike, or the rows read as stacked plates.
    a, b, c = np.random.default_rng(abs(int(turn * 977 + y * 31))).uniform(-1, 1, 3)
    length, width, sweep = length * (1.15 + 0.25 * a), width * (1 + 0.2 * b), sweep + 9 * c
    lock(g, [
        skull(turn - sweep * 0.25, y, lift - 12),
        skull(turn, y + length * 0.26, lift),
        skull(turn + sweep * 0.4, y + length * 0.54, lift + 2),
        skull(turn + sweep * 0.9, y + length * 0.8, lift + flick * 0.35),
        skull(turn + sweep * 1.6, y + length * (0.96 + 0.08 * b), lift + flick),
    ], width)


# A short ragged fringe under the peak (x from the middle, y, d), ending above both brows.
FRINGE = [  # root x, tip x, tip y, half width
    (-74, -96, 178, 11), (-54, -76, 160, 10), (-34, -58, 158, 9.5), (-14, -36, 156, 9), (6, -14, 160, 9), (22, 8, 155, 8),
    (40, 58, 158, 9.5), (58, 80, 162, 10), (76, 97, 176, 11),
]


def hair(g):
    for root, tip, low, width in FRINGE:
        path = []
        for u, v in ((0, 0), (0.2, 0.3), (0.5, 0.6), (0.8, 0.86), (1, 1)):
            x, y = root + (tip - root) * u, 132 + (low - 132) * v
            path.append((MID + x, y, base.face_front(np.array([MID + x]), np.array([min(y, 164.0)]))[0] + (2 if u == 0 else 5)))
        lock(g, path, width, 0.4)
    for side in (-1, 1):
        # Temples and the fall in front of and behind the ears.
        for turn, y, length, width, sweep, flick in ((62, 138, 50, 9, 10, 6), (74, 136, 74, 10, -8, 7), (86, 132, 58, 11, 14, 12), (99, 132, 52, 11, 16, 14), (110, 138, 72, 12, 14, 16), (122, 160, 66, 11, 16, 18)):
            strand(g, side * turn, y, length, width, side * sweep, flick, 4)
    # Staggered rows round the back; each lets its tips flick over the next.
    for y, step, start, length, width, flick in ((122, 15, 112, 56, 13, 12), (158, 14.5, 119, 54, 12.5, 14), (194, 15, 113, 50, 12, 16), (226, 17, 124, 44, 10.5, 17)):
        for i, turn in enumerate(np.arange(start, 361 - start, step)):
            strand(g, turn, y + 9 * ((i * 7) % 3 - 1), length, width, (15 if (i * 5) % 7 < 4 else -13), flick, 4)


def ears(g):
    """The raised rim and the little flap in front of the ear."""
    start = g.mark()
    rim = [(-112, 236, -8), (-119, 222, -27), (-121, 204, -28), (-117, 196, -12), (-114, 204, 0)]
    g.loft("ear", branch([(MID + x + 2, y, d, 3.5, 4) for x, y, d in rim], 5), (True, True), gain=1.6)
    g.mirror(start)


def boots(g):
    """A bulbous toe cap, folds at the ankle, a thin welt all round and a lugged sole."""
    if g.lod:
        base.boots(g)
        return
    n = 16
    upper = [  # centre x, half width, back, front, y
        (503, 63, -57, 136, 1194), (503, 67, -58, 146, 1180), (503, 69, -58, 149, 1162), (503, 67, -57, 143, 1144), (503, 62, -57, 128, 1129), (502, 55, -56, 100, 1118),
        (502, 53, -55, 78, 1110), (502, 58, -58, 77, 1101), (501, 51, -53, 60, 1091), (501, 56, -57, 61, 1081), (501, 50, -52, 51, 1070), (501, 49, -51, 49, 1050),
    ]
    g.loft("boot", [foot(n, *row) for row in upper], (False, False), focus=0.6, gain=1.25)
    g.loft("welt", [foot(n, 503, 64, -58, 140, 1186), foot(n, 503, 72, -64, 152, 1188), foot(n, 503, 72, -64, 152, 1195), foot(n, 503, 66, -60, 146, 1198)], (False, False), gain=1.0)
    g.loft("sole", [foot(n, 503, 64, -58, 143, 1221), foot(n, 503, 66, -60, 146, 1212), foot(n, 503, 71, -63, 151, 1209), foot(n, 503, 71, -63, 151, 1196)], (True, False), gain=0.8)
    # Lugs: the outer edge of the tread steps up between them.
    m = 45
    tread = np.where(np.arange(m) % 5 < 3, 1228.0, 1217.0)
    rows = [foot(m, 503, 58, -52, 137, 1214), foot(m, 503, 71, -63, 151, 1214), foot(m, 503, 71.5, -63.5, 151.5, 1206)]
    rows[0][:, 1] = rows[1][:, 1] = tread
    g.loft("lug", rows, (False, False), gain=0.7)


def foot(n, cx, half, back, front, y):
    """A level of the shoe with a round toe."""
    s, c = oval(n, 2.35)
    d = (front + back) / 2 + c * (front - back) / 2
    along = np.clip((d + 50) / 170, 0, 1)
    return np.column_stack([cx - 10 * along + s * half * (0.88 + 0.12 * along), np.full(n, float(y)), d])


def sculpt(lod):
    g = Sculpt(lod)
    start = g.mark()
    trouser_legs(g)
    boots(g)
    base.SLEEVE = FAR if lod else NEAR
    plain = g.loft

    def curled(part, rings, *a, **more):
        # Fingers bend in towards the thigh: a relaxed half fist that also reads as a grip.
        if part in ("pad", "forearm"):
            return
        if part == "glove" and len(rings) == 5 and lod == 0:
            bend = [(0, 0), (0, 0), (5, -1), (14, -7), (18, -16)]
            if np.mean(rings[1], 0)[0] > 362 and np.mean(rings[1], 0)[1] < 690:
                bend = [(0, 0), (0, 0), (-4, 1), (-11, 4), (-17, 8)]  # the thumb lies across the curled fingers
            rings = [r + [x, y, 0] for r, (x, y) in zip(rings, bend)]
            # Blunt round fingertips: a narrow end reads as a claw once it bends.
            tip, ahead = rings[-1].mean(0), rings[-1].mean(0) - rings[-2].mean(0)
            ahead *= 7 / np.linalg.norm(ahead)
            rings[-1:] = [tip + (rings[-1] - tip) * 1.75, tip + ahead + (rings[-1] - tip) * 0.95]
            part = "finger"
        elif part == "glove" and len(rings) == 2 and lod == 1:
            rings = [rings[0], rings[0].mean(0) + (rings[1].mean(0) - rings[0].mean(0)) * 0.8 + (rings[1] - rings[1].mean(0)) * 1.35]
        plain(part, rings, *a, **more)

    g.loft = curled
    base.arms(g)
    g.loft = plain
    if lod == 0:
        g.loft("wrist", branch([(369, 626, -13, 28, 27), (376, 611, -13, 31, 30), (377, 608, -13, 35, 34), (374, 614, -13, 38, 36), (366, 632, -12, 40, 34), (362, 640, -12, 34, 30)], g.limb, 2.3), (False, False), gain=1.0)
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
        hair(g)
        ears(g)
    enlarge(g, {"face": 1.8, "badge": 1.6, "patch": 1.35, "boot": 1.25, "glove": 1.1, "finger": 1.1, "strapbox": 1.2})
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
    known = {"cuff": "sleeve", "patch": "vest", "stud": "pouch", "epaulet": "strap", "strapbox": "strap", "web": "vest",
             "collar": "collar", "placket": "shirt", "button": "shirt", "stud2": "flap", "welt": "sole", "lug": "sole", "wrist": "glove", "finger": "glove"}
    alias = np.array([known.get(p, p) for p in part])
    out = base.proportion(points, alias)
    side = np.where(points[:, 0] < MID, 1, -1)
    lower = np.isin(part, ["leg", "cargo", "flap", "stud2", "boot", "sole", "welt", "lug"])
    shift = 8 * np.clip((points[:, 1] - 700) / 120, 0, 1) * lower
    inner = MID - (MID - out[:, 0]) * side + shift
    inner = np.where(lower, np.minimum(inner, MID - 5 * np.clip((points[:, 1] - 720) / 60, 0, 1)), inner)
    out[:, 0] = MID - (MID - inner) * side
    # The forearm keeps the length and girth it was drawn with, only as far apart as the sleeves.
    arm = part == "forearm"
    out[arm, 0] = MID + (points[arm, 0] - MID) * np.interp(points[arm, 1], [300, 370, 620], [1.0, 1.18, 1.16])
    out[arm, 2] = points[arm, 2] * 1.1
    return out
