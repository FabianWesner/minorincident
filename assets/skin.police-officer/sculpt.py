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

base.SIDES = [(18, 11, 4), (7, 4, 3), (6, 4, 3)]
base.SHARED = base.SHARED | {"finger", "wrist", "lug", "welt", "sole"}
base.FACE = base.FACE * [1, 1, 1]
base.FACE[:, 1] *= np.interp(base.FACE[:, 0], [135, 190, 215, 238, 256, 272, 286, 303], [0.99, 0.98, 0.96, 0.92, 0.86, 0.79, 0.72, 0.6])

# Short sleeves: they end in the rolled cuff at the elbow.
base.SLEEVE = [  # hem to shoulder: x, y, d, half width, half depth
    (417, 524, -17, 37, 39), (420, 518, -17, 45, 46), (424, 510, -18, 46, 47), (431, 497, -18, 45, 46),
    (438, 482, -18, 48, 49), (451, 460, -18, 50, 51), (461, 440, -18, 51, 53), (474, 420, -17, 52, 55),
    (487, 401, -16, 54, 57), (505, 395, -13, 48, 54), (531, 393, -10, 36, 47), (562, 390, -8, 23, 34),
]

NEAR = [base.SLEEVE[i] for i in (0, 1, 3, 5, 7, 8, 10, 11)]
# Far away the sleeve ends in the cuff itself, which paint.py colours on it.
FAR = [(411, 538, -17, 50, 51), base.SLEEVE[1], (424, 510, -17, 50, 51), *base.SLEEVE[3:]]

base.LEG = np.array([  # bottom to top: y, left, right, half depth, centre depth
    (1074, 457, 551, 57, -8), (1056, 449, 563, 63, -8), (1036, 443, 571, 70, -8), (1018, 448, 567, 67, -7),
    (1000, 445, 573, 71, -6), (980, 451, 568, 67, -5), (952, 447, 574, 72, -3), (920, 460, 576, 66, 0), (876, 455, 594, 75, 5),
    (850, 464, 599, 74, 9), (790, 471, 613, 80, 12), (740, 482, 623, 82, 11), (704, 488, 626, 82, 9), (664, 497, 627, 80, 7), (636, 518, 627, 66, 5),
], float)


def dome(g, part, centre, radius, high, turn=None, sides=6, **more):
    """A brass button: a rim and a shallow dome facing the viewer, turned by `turn`."""
    s, c = oval(sides, 2.0)
    turn = np.eye(3) if turn is None else turn
    rings = [np.column_stack([s * radius * k, c * radius * k, np.full(sides, z)]) @ turn.T + centre for k, z in ((1.0, -high * 0.6), (0.72, high))]
    g.loft(part, rings, (False, True), **more)
    # A flat disc has no volume to judge its outside by.
    if len(g.f):
        a, b, c_ = (np.array(g.v[i]) for i in g.f[-1])
        if np.cross(b - a, c_ - a) @ (turn @ np.array([0, 0, 1.0])) > 0:
            for i in range(len(g.f) - 3 * sides, len(g.f)):
                g.f[i], g.uv[i] = g.f[i][::-1], g.uv[i][::-1]


def trouser_legs(g):
    rows = base.LEG[[0, 2, 3, 4, 5, 6, 7, 8, 10, 11, 14]]
    g.loft("leg", column(rows if g.lod == 0 else pick(base.LEG, g.lod, (0, 2, 6, 10, 14), (0, 9, 14)), 5 if g.lod == 1 else g.limb, 2.2), (False, False))
    if g.lod == 0:
        raised(g, "cargo", base.leg_skin, [10, 45, 87, 122], [758, 830, 906], 8)
        raised(g, "flap", base.leg_skin, [6, 45, 87, 126], [724, 777], 12)
        stud_at = np.array(base.leg_skin(44, 757, 15))
        dome(g, "stud2", stud_at, 10, 6, turned(yaw=-40), gain=2.0)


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
    arm = [(432, 496, -18, 40, 41), (396, 572, -17, 42, 43), (379, 608, -14, 37, 37), (362, 644, -11, 32, 32)]
    g.loft("forearm", branch(pick(arm, g.lod, (0, 3), (0, 3)), 3 if g.lod == 2 else g.limb), (False, False), gain=0.6)
    if g.lod == 2:
        return
    if g.lod:
        g.loft("cuff", branch([(409, 541, -17, 66, 67), (438, 489, -18, 66, 67)], 4, 2.2), (False, False))
        return
    # A thick roll: from the arm out over the lip and back up onto the sleeve.
    cuff = [(418, 526, -18, 33, 34), (406, 547, -18, 44, 45), (409, 541, -18, 57, 58), (426, 511, -18, 63, 64), (446, 473, -18, 60, 61), (452, 462, -18, 46, 47)]
    g.loft("cuff", branch(cuff, g.limb, 2.1), (False, False), gain=0.9)


def collar(g):
    """Two solid folded leaves from the nape to the throat; the buttoned placket between them is painted."""
    # fold line and outer edge: x from the middle, y, d
    fold = [(0, 314, -56), (34, 316, -48), (51, 321, -16), (53, 330, 18), (41, 346, 52), (16, 370, 78)]
    edge = [(0, 344, -78), (42, 345, -68), (64, 351, -28), (69, 364, 22), (66, 390, 72), (40, 424, 106)]
    if g.lod:
        rows = np.array([[fold[i] for i in (0, 2, 3, 5)], [edge[i] for i in (0, 2, 3, 5)]], float) + [MID, 0, 0]
        start = g.mark()
        g.sheet("collar", rows, (1, -0.5, 0), gain=1.4)
        g.mirror(start)
        return
    rings = []
    for f, e in zip(fold, edge):
        f, e = np.array(f, float) + [MID, 0, 0], np.array(e, float) + [MID, 0, 0]
        out = e - [MID, e[1], -8]
        out /= np.linalg.norm(out)
        thick = out * 8 + [0, -6, 0]
        ring = [f - thick * 0.5, f + thick * 0.8, (f + e) / 2 + thick * 1.6, e + thick * 0.5, e - thick * 0.6, (f + e) / 2 - thick * 0.6]
        rings.append(np.array(ring))
    start = g.mark()
    g.loft("collar", rings, (True, True), gain=1.4)
    g.mirror(start)


def trunk(g):
    lod = g.lod
    pelvis = [(752, 560, 692, 30, 8), (670, 500, 752, 84, 6), (626, 500, 752, 88, 4), (592, 510, 742, 84, 3)]
    if lod < 2:
        g.loft("pelvis", column(pick(pelvis, lod, (0, 3), (0, 3)), g.round, 2.4), (lod == 0, False), gain=0.6)
    # Shirt: the front dips to the open throat.
    n = g.round
    t = np.pi + np.arange(n) * 2 * np.pi / n
    turn = np.degrees(np.abs(np.arctan2(np.sin(t), np.cos(t))))
    shirt = [(440, 500, 752, 72, -4), (372, 496, 756, 70, -7), (354, 512, 740, 62, -8), (338, 568, 684, 44, -8)]
    shirt = np.array(column(pick(shirt, lod, (0, 3), (0, 3)), n, 2.4))
    dip = np.interp(turn, [0, 26, 60, 180], [54, 30, 0, 0])
    shirt[-1, :, 1] += dip
    shirt[-1, :, 2] += np.interp(turn, [0, 26, 60], [26, 14, 0])
    if lod == 0:
        shirt[-2, :, 1] += dip * 0.95
        shirt[-2, :, 2] += np.interp(turn, [0, 26, 60], [14, 6, 0])
    if lod == 0:
        # The chest reaches the vest, so no gap opens between them at the throat.
        forward = np.interp(turn, [0, 30, 60], [21, 14, 0])
        shirt[0, :, 2] += forward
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
        (640, 502, 750, 98, 3), (590, 506, 746, 96, 3), (540, 499, 753, 101, 4), (486, 488, 764, 108, 5),
        (446, 490, 762, 108, 4), (424, 506, 746, 103, 2), (408, 522, 730, 90, 0),
    ]
    vest = np.array(column(pick(vest, lod, (0, 3, 6), (0, 6)), g.round, 3.0))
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
    g.loft("vest", vest, (lod == 0, False), focus=0.7)
    # The leather belt stands out below the vest.
    belt = [(678, 498, 754, 98, 3), (662, 486, 766, 110, 3), (636, 500, 752, 101, 3)]
    if lod == 0:
        g.loft("belt", column(belt, g.round, 2.8), (False, False), gain=0.8)
    if lod == 0:
        for x, yaw, d in ((0, 0, 108), (-69, -13, 101), (69, 13, 101)):
            facing = turned(yaw=yaw)
            centre = np.array([MID + x, 608.0, d + 3])
            block(g, "pouch", centre, (33, 43, 21), facing, ((1, 0.88), (0.8, 1), (-0.75, 0.97)), 8, 6.0, (True, False))
            lid = centre + facing @ np.array([0, -22, 4.0])
            block(g, "lid", lid, (34.5, 21, 22), facing, ((1, 0.97), (-0.65, 1.02), (-1, 0.88)), 8, 6.0, (True, True), gain=1.1)
            stud = centre + facing @ np.array([0, -7, 27.0])
            dome(g, "stud", stud, 11, 6, facing, 8, gain=1.6)
        # Name patch, proud of the chest.
        block(g, "patch", (MID, 488, 109), (94, 49, 10), None, ((1, 0.95), (0.82, 1), (-0.82, 1), (-1, 0.95)), 8, 9.0, (True, True), focus=1.5, gain=1.5)
        block(g, "patch", (MID, 514, -103), (92, 40, 9), turned(yaw=180), ((1, 0.95), (0.82, 1), (-0.82, 1), (-1, 0.95)), 8, 9.0, (True, True), focus=1.5, gain=1.1)
    else:
        rows = np.array(column([(676, 498, 754, 106, 3), (566, 508, 744, 102, 3)], g.round, 2.8))
        ahead = np.clip((rows[:, :, 2] - 30) / 70, 0, 1)
        rows[:, :, 2] += 22 * ahead
        g.loft("pouch", rows, (lod == 1, False), focus=0.8)
    if lod < 2:
        # Wide flat padded straps over the shoulder, ending in a stitched box above the patch.
        path = [(436, 112), (406, 107), (374, 80), (348, 36), (338, -12), (350, -52), (396, -94), (464, -100)]
        lean = np.interp([p[0] for p in path], [330, 400, 470], [94, 82, 74])
        path = [(MID - x, y, d) for x, (y, d) in zip(lean, path)]
        if lod:
            path = [path[i] for i in (0, 4, 7)]
        rings = []
        s, c = oval(6 if lod == 0 else 3, 5.0 if lod == 0 else 2.0)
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
            rings.append(p + up * 10 + s[:, None] * wide * 29 + c[:, None] * up * 11)
        start = g.mark()
        g.loft("strap", rings, (lod == 0, lod == 0), gain=1.3)
        if lod == 0:
            lying = surface(g, "strap")
            top, low = (lying((MID - 79, y, 100), (0, 0, -1)) for y in (402, 432))
            tip = np.degrees(np.arctan2(low[2] - top[2], low[1] - top[1]))
            block(g, "strapbox", (top + low) / 2 + [0, 0, 1], (33, 21, 7), turned(yaw=-5, pitch=tip), ((1, 0.92), (0.7, 1), (-1, 0.96)), 8, 7.0, gain=1.5)
        g.mirror(start)
    if lod == 0:
        # Webbing wrapped flat round the flanks of the carrier.
        start = g.mark()
        for y in (566, 602):
            left, right, half, mid = (np.interp(y, [540, 590, 628], v) for v in ([499, 506, 501], [753, 746, 751], [101, 96, 100], [4, 3, 3]))
            rings = []
            for turn in np.radians([38, 56, 76, 96]):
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
        dome(g, "epaulet", (MID - 134, 364, 44), 14, 8, turned(yaw=-22, pitch=30), 8, gain=1.4)
        g.mirror(start)
    neck = [(420, 588, 664, 34, 32), (376, 580, 672, 46, 8), (262, 586, 666, 40, -6)]
    g.loft("neck", column(neck if lod == 0 else neck[1:], g.limb), (False, False), gain=0.8 if lod == 0 else 0.5)


CAP_LIFT = 19


def ring(t, y, half, front, back, rise=0.0, power=2.25):
    """A level of the cap: `t` round the head (0 faces the viewer). `rise` lifts its front."""
    s, c = np.sin(t), np.cos(t)
    k = 2 / power
    mid = -10.0
    d = mid + np.sign(c) * abs(c) ** k * np.where(c >= 0, front - mid, mid - back)
    return np.stack([MID + np.sign(s) * abs(s) ** k * half, y - CAP_LIFT - rise * np.clip(c, 0, 1) ** 2 + 0 * t, d], -1)


def cap(g):
    lod = g.lod
    n = [18, 7, 6][lod]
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
    m = [10, 4, 3][lod]
    a = np.radians(np.linspace(-74, 74, m))
    reach = np.cos(a / 74 * 90) ** 0.7
    inner = ring(a, 141, 104, 106, -118)
    outer = ring(a, 141, 116, 108, -118)
    outer[:, 2] += 50 * reach
    outer[:, 1] += 4 + 6 * reach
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

    g.loft("badge", [star(1.03, -4), star(1.0, 4), star(0.6, 9)], (False, True), gain=1.8)
    # Under side of the cap, so no daylight shows above the hair.
    under = ring(t, 146, 101, 102, -112)
    top = under.mean(0) + (under - under.mean(0)) * 0.3 - [0, 40, 0]
    g.grid("liner", [under, top], True, flip=False, gain=0.12)
    for angle in (-58, 58):
        r = np.radians(np.array([float(angle)]))
        centre = ring(r, 128, 112, 116, -120)[0]
        dome(g, "capstud", centre, 13, 7, turned(yaw=angle * 0.75), 8, gain=1.5)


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
    for i, k in enumerate((0.85, 1.0, 0.62)):
        run = p[min(i + 1, len(p) - 1)] - p[max(i - 1, 0)]
        run /= np.linalg.norm(run)
        out = p[i] - [MID, min(p[i][1], 200.0), -30]
        out -= (out @ run) * run
        out /= np.linalg.norm(out)
        side = np.cross(run, out)
        w = width * k
        rings.append(np.array([p[i] - side * w - out * w * 0.25, p[i] + out * w * thick, p[i] + side * w - out * w * 0.25]))
    rings.append(np.repeat(p[-1:], 3, 0))  # the welding step drops the collapsed half of the tip
    g.loft("curl", rings, (False, False), gain=1.0)


def strand(g, turn, y, length, width, sweep, flick, lift=5):
    """A lock from `turn`, `y`: it sweeps round by `sweep` degrees and flicks its tip away from the head."""
    # No two alike, or the rows read as stacked plates.
    a, b, c = np.random.default_rng(abs(int(turn * 977 + y * 31))).uniform(-1, 1, 3)
    length, width, sweep = length * (1.05 + 0.2 * a), width * (1 + 0.18 * b), sweep * (1 + 0.5 * c)
    lock(g, [
        skull(turn - sweep * 0.2, y, lift - 7),
        skull(turn + sweep * 0.15, y + length * 0.36, lift + 3),
        skull(turn + sweep * 0.65, y + length * 0.74, lift + 4 + flick * 0.2),
        skull(turn + sweep * 1.5, y + length, lift + flick),
    ], width)


# A short ragged fringe under the peak (x from the middle), ending above both brows.
FRINGE = [  # root x, tip x, tip y, half width
    (-78, -98, 188, 13), (-58, -84, 166, 14), (-34, -62, 155, 13), (-10, -36, 153, 13), (12, -7, 163, 12), (32, 22, 156, 11), (52, 74, 157, 14), (76, 97, 184, 13),
]


def hair(g):
    for root, tip, low, width in FRINGE:
        path = []
        for u, v in ((0, 0), (0.3, 0.42), (0.68, 0.76), (1, 1)):
            x, y = root + (tip - root) * u, 122 + (low - 122) * v
            path.append((MID + x, y, base.face_front(np.array([MID + x]), np.array([min(y, 164.0)]))[0] + (3 if u == 0 else 6)))
        lock(g, path, width, 0.45)
    for side in (-1, 1):
        # Temples and the fall in front of and behind the ears, all combed towards the back.
        for turn, y, length, width, sweep, flick in ((64, 128, 62, 12, 6, 5), (77, 126, 84, 12, -5, 5), (92, 124, 66, 14, 13, 24), (106, 124, 78, 14, 13, 30)):
            strand(g, side * turn, y, length, width, side * sweep, flick, 4)
    # Rows round the back, from the nape up so each falls over the next; both sides comb towards the middle.
    for y, step, start, length, width, flick in ((222, 21, 117, 56, 14, 22), (182, 21, 122, 64, 16, 22), (126, 21, 117, 82, 18, 14)):
        for i, turn in enumerate(np.arange(start, 361 - start, step)):
            strand(g, turn, y + 8 * ((i * 7) % 3 - 1), length, width, 12 if turn < 186 else -12, flick, 4)


def ears(g):
    """The raised rim and the little flap in front of the ear."""
    start = g.mark()
    rim = [(-112, 236, -8), (-119, 222, -27), (-121, 204, -28), (-117, 196, -12), (-114, 204, 0)]
    g.loft("ear", branch([(MID + x + 2, y, d, 3.5, 4) for x, y, d in rim], 3), (True, True), gain=1.6)
    g.mirror(start)


def boots(g):
    """A bulbous toe cap, folds at the ankle, a thin welt all round and a lugged sole."""
    if g.lod:
        rows = [(503, 65, -60, 140, 1228), (503, 69, -62, 147, 1196), (503, 60, -57, 112, 1128), (501, 50, -51, 50, 1050)]
        # Four sides stand square to the road, not on a corner.
        around, k = (5, 1.0) if g.lod == 1 else (np.pi * (1.25 + np.arange(4) / 2), 1.08)
        g.loft("boot", [foot(around, x, half * k, back * k, front * k, y) for x, half, back, front, y in pick(rows, g.lod, (0, 1, 2, 3), (0, 1, 3))], (True, False))
        return
    n = 12
    upper = [  # centre x, half width, back, front, y
        (503, 65, -57, 139, 1194), (503, 69, -58, 149, 1166), (503, 67, -57, 143, 1144), (503, 62, -57, 126, 1127),
        (502, 53, -55, 82, 1111), (502, 57, -58, 78, 1101), (501, 51, -53, 60, 1090), (501, 55, -57, 60, 1079), (501, 49, -51, 49, 1050),
    ]
    g.loft("boot", [foot(n, *row) for row in upper], (False, False), focus=0.6, gain=1.25)
    g.loft("welt", [foot(n, 503, 64, -58, 140, 1187), foot(n, 503, 71, -63, 151, 1189), foot(n, 503, 71, -63, 151, 1198)], (False, False), gain=1.0)
    g.loft("sole", [foot(n, 503, 68, -61, 148, 1220), foot(n, 503, 69, -62, 149, 1197)], (True, False), gain=0.8)
    # Lugs: square blocks of tread with narrow gaps between them.
    at = np.arange(11)[:, None] + np.array([0.0, 0.7, 0.76, 0.94])
    turn = np.pi + at.ravel() * 2 * np.pi / 11
    tread = np.tile([1228.0, 1228.0, 1219.0, 1219.0], 11)
    rows = [foot(turn, 503, 71, -63, 151, 1214), foot(turn, 503, 71.5, -63.5, 151.5, 1205)]
    rows[0][:, 1] = tread
    g.loft("lug", rows, (False, False), gain=0.7)


def foot(n, cx, half, back, front, y):
    """A level of the shoe with a round toe."""
    s, c = oval(n, 2.35) if np.isscalar(n) else [np.sign(v) * abs(v) ** (2 / 2.35) for v in (np.sin(n), np.cos(n))]
    d = (front + back) / 2 + c * (front - back) / 2
    along = np.clip((d + 50) / 170, 0, 1)
    return np.column_stack([cx - 10 * along + s * half * (0.88 + 0.12 * along), np.full(len(d), float(y)), d])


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
        if part == "sleeve" and lod:
            rings, a = [rings[i] for i in ((0, 1, 3, 6) if lod == 1 else (0, 2, 4))], ((False, True),)
        elif part == "glove" and lod == 2:
            a = ((False, True),)
        elif part == "glove" and lod == 1 and len(rings) == 4:
            rings, a = [rings[i] for i in (0, 2, 3)], ((False, False),)
        if part == "glove" and len(rings) == 5 and lod == 0:
            bend = [(0, 0), (0, 0), (5, -1), (14, -7), (18, -16)]
            if np.mean(rings[1], 0)[0] > 362 and np.mean(rings[1], 0)[1] < 690:
                bend = [(0, 0), (0, 0), (-4, 1), (-11, 4), (-17, 8)]  # the thumb lies across the curled fingers
            rings = [r + [x, y, 0] for r, (x, y) in zip(rings, bend)]
            # Blunt round fingertips: a narrow end reads as a claw once it bends.
            tip, ahead = rings[-1].mean(0), rings[-1].mean(0) - rings[-2].mean(0)
            ahead *= 7 / np.linalg.norm(ahead)
            rings[-1:] = [tip + (rings[-1] - tip) * 1.75, tip + ahead + (rings[-1] - tip) * 0.95]
            del rings[1]
            part = "finger"
        elif part == "glove" and len(rings) == 7:
            rings = [rings[i] for i in (0, 1, 3, 4, 6)]
        elif part == "glove" and len(rings) == 2 and lod == 1:
            root = [-16, 2, -4] if rings[0].mean(0)[0] > 355 else [0, -14, 0]
            rings = [rings[0] + root, rings[0].mean(0) + (rings[1].mean(0) - rings[0].mean(0)) * 0.8 + (rings[1] - rings[1].mean(0)) * 1.35]
        plain(part, rings, *a, **more)

    g.loft = curled
    base.arms(g)
    g.loft = plain
    if lod == 0:
        g.loft("wrist", branch([(369, 626, -13, 28, 27), (377, 608, -13, 36, 35), (367, 630, -12, 41, 36), (361, 643, -12, 35, 31)], g.limb, 2.3), (False, False), gain=1.0)
    cuffs(g)
    g.mirror(start)
    trunk(g)
    plain = g.loft
    # The guardsman's curls are beads meant to peek from a helmet; keep only the mop under them.

    def mop(part, rings, *a, **more):
        if part == "curl" and more.get("gain") == 0.4:
            return
        plain(part, rings, *(((True, False),) if part == "curl" and lod else a), **more)

    g.loft = mop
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
             "collar": "collar", "stud2": "flap", "welt": "sole", "lug": "sole", "wrist": "glove", "finger": "glove"}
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
