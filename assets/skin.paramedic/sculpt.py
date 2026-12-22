"""Low-poly body of the paramedic: the police officer's legs, boots, arms and gloves under an open
white shirt, a red medical pack on two harness straps, and a long wavy brown mop with a top knot.

Same pixel space as assets/skin.national-guard/sculpt.py: (x, y down, d towards the viewer).
"""

from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
import sys

import numpy as np

HERE = Path(__file__).resolve().parent


def load(name, path):
    spec = spec_from_file_location(name, path)
    module = module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


officer = load("paramedic_officer_sculpt", HERE.parent / "skin.police-officer/sculpt.py")
base = officer.base
from sculpt import MID, SOLE, TALL, Sculpt, block, branch, column, boots, oval, pick, raised, space, turned  # noqa: E402

base.SHARED.discard("strap")

LOCK_UP = 8


def strap_path(lod):
    """Over the shoulder: (x from the middle, y, d), front hip to pack."""
    path = [(80, 628, 80), (80, 560, 90), (78, 490, 94), (76, 430, 88), (76, 385, 74), (78, 352, 46), (82, 336, 14),
            (86, 332, -16), (84, 340, -48), (80, 364, -76), (78, 405, -92), (74, 500, -90)]
    return path if lod == 0 else [path[i] for i in ((0, 2, 4, 6, 10) if lod == 1 else (1, 5, 9))]


def straps(g):
    lod = g.lod
    path = [np.array((MID - x, y, d), float) for x, y, d in strap_path(lod)]
    rings = []
    s, c = oval(6 if lod == 0 else 4, 4.0, np.pi + (0 if lod == 0 else np.pi / 4))
    for i, p in enumerate(path):
        run = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
        run /= np.linalg.norm(run)
        wide = np.array([1.0, 0, 0]) - run[0] * run
        wide /= np.linalg.norm(wide)
        up = np.cross(run, wide)
        up = up if up @ (p - [p[0], 440, 0]) > 0 else -up
        rings.append(p + s[:, None] * wide * 21 + c[:, None] * up * 9)
    start = g.mark()
    g.loft("strap", rings, (lod == 0,) * 2, gain=1.2)
    g.mirror(start)


def trunk(g):
    lod = g.lod
    pelvis = [(752, 502, 750, 62, 8), (712, 486, 766, 86, 8), (664, 488, 764, 91, 6), (626, 498, 754, 91, 4), (592, 510, 742, 84, 3)]
    g.loft("pelvis", column(pick(pelvis, lod, (0, 4), (0, 4)), g.round, 2.4), (lod < 2, False), gain=0.6)
    n = g.round
    t = np.pi + np.arange(n) * 2 * np.pi / n
    turn = np.degrees(np.abs(np.arctan2(np.sin(t), np.cos(t))))
    shirt = [(640, 508, 744, 88, 3), (590, 514, 738, 82, 2), (520, 506, 746, 88, 3), (450, 494, 758, 90, 0),
             (400, 498, 754, 78, -4), (370, 506, 746, 72, -7), (342, 518, 734, 62, -8), (322, 564, 688, 46, -8)]
    shirt = np.array(column(pick(shirt, lod, (0, 3, 5, 7), (0, 3, 6, 7)), n, 2.5))
    dip = np.interp(turn, [0, 26, 60, 180], [54, 30, 0, 0])
    shirt[-1, :, 1] += dip
    shirt[-1, :, 2] += np.interp(turn, [0, 26, 60], [24, 13, 0])
    if lod == 0:
        shirt[-2, :, 1] += dip * 0.9
        shirt[-2, :, 2] += np.interp(turn, [0, 26, 60], [14, 6, 0])
        top = shirt[-1]
        middle = np.array([MID, top[:, 1].mean(), -8.0])
        inner = middle + (top - middle) * [0.52, 0, 0.52]
        inner[:, 1] = top[:, 1] + 9
        shirt = np.concatenate([shirt, inner[None]])
    g.loft("shirt", shirt, (False, False), gain=1.0, focus=0.6)
    belt = [(636, 494, 758, 92, 4), (630, 486, 766, 101, 4), (598, 488, 764, 101, 4), (590, 498, 754, 92, 4)]
    if lod == 0:
        g.loft("belt", column(belt, g.round, 2.6), (False, False), gain=0.9)
        block(g, "buckle", (MID, 615, 106), (27, 19, 7), None, ((1, 0.85), (0.6, 1), (-0.6, 1), (-1, 0.85)), 8, 6.0, gain=1.6)
    elif lod == 1:
        g.loft("belt", column([belt[1], belt[2]], g.round, 2.6), (False, False))
    if lod < 2:
        straps(g)
    if lod == 0:
        # The chest strap with its clip.
        g.loft("web", branch([(MID - 88, 452, 92, 9, 5), (MID - 40, 450, 103, 9, 5), (MID + 40, 450, 103, 9, 5), (MID + 88, 452, 92, 9, 5)], 6 if lod == 0 else 4), (lod == 0,) * 2)
    if lod == 0:
        block(g, "clip", (MID, 450, 108), (24, 15, 8), None, ((1, 0.8), (0.55, 1), (-0.55, 1), (-1, 0.8)), 8, 5.0, gain=1.5)
        start = g.mark()
        for y in (452,):
            block(g, "clip", (MID - 78, y, 100), (16, 20, 8), None, ((1, 0.8), (0.6, 1), (-0.6, 1), (-1, 0.8)), 8, 5.0, gain=1.3)
        g.mirror(start)
        start = len(g.v)
        base.collar(g)
        for row in g.v[start:]:
            row[0], row[1] = MID + (row[0] - MID) * 0.84, 318 + (row[1] - 318) * 0.82
            row[2] *= 0.92
    # The medical pack: a tall rounded case with a front pocket.
    rows = ((1, 0.55), (0.82, 0.88), (0.4, 1), (-0.6, 1), (-0.88, 0.92), (-1, 0.7))
    rows = pick(rows, lod, (0, 1, 3, 5), (0, 2, 5))
    block(g, "pack", (MID, 488, -138 - [0, 6, 30][lod]), (142, 160, 64), None, rows, [16, 5, 5][lod], 3.6, gain=0.9)
    if lod == 0:
        block(g, "pocket", (MID, 530, -198), (82, 72, 22), None, ((1, 0.8), (0.7, 1), (-0.75, 1), (-1, 0.85)), 10, 4.0, gain=0.6)
    neck = [(420, 592, 660, 30, 30), (376, 586, 666, 40, 8), (330, 588, 664, 38, -2), (262, 592, 660, 36, -6)]
    g.loft("neck", column(pick(neck, lod, (1, 3), (1, 3)), g.limb), (False, False), gain=0.8 if lod == 0 else 0.5)


def pockets(g):
    """Big flapped cargo pockets high on the outer thigh."""
    if g.lod == 0:
        raised(g, "cargo", base.leg_skin, [40, 60, 84, 110, 132], [634, 690, 775, 815], 14)
        raised(g, "flap", base.leg_skin, [36, 60, 84, 110, 136], [608, 634, 664], 20)


def legs(g):
    g.loft("leg", column(pick(base.LEG, g.lod, (0, 2, 6, 9, 11, 13), (0, 2, 9, 13)), g.limb, 2.2), (False, False))
    pockets(g)


# Hair: a shell from a high hairline to the nape, chunky S-shaped locks over it and a top knot.
def shell(t, level, grow=1.0):
    t = np.asarray(t, float)
    turn = np.abs(np.degrees(np.arctan2(np.sin(t), np.cos(t))))
    rim = np.interp(turn, [0, 30, 55, 78, 100, 130, 180], [118, 126, 156, 206, 288, 312, 318])
    s, c = np.sin(t), np.cos(t)
    k = 2 / 2.2
    y = 52 + (rim - 52) * level
    w = np.interp(y, [52, 70, 100, 150, 220, 300], [50, 100, 130, 142, 142, 122]) * grow
    front = np.interp(y, [52, 70, 100, 140, 300], [42, 92, 120, 128, 122]) * grow
    back = np.interp(y, [52, 70, 100, 150, 220, 300], [-66, -110, -142, -158, -150, -114]) * grow
    mid = -10.0
    d = mid + np.sign(c) * abs(c) ** k * np.where(c >= 0, front - mid, mid - back)
    return np.stack([MID + np.sign(s) * abs(s) ** k * w, y + 0 * t, d], -1)


def lock(g, path, width, thick=0.8):
    """A chunky tapering strand through (x from the middle, y, d) points."""
    p = np.array(path, float)
    ends = np.array([2 * p[0] - p[1], *p, 2 * p[-1] - p[-2]])
    curve = []
    for i in range(len(p) - 1):
        a, b, c, d = ends[i : i + 4]
        for t in (0.0, 0.5) if len(p) > 3 else (0.0, 0.34, 0.67):
            curve.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3))
    curve.append(p[-1])
    u = np.linspace(0, 1, len(curve))
    girth = np.interp(u, [0, 0.2, 0.5, 0.8, 1], [0.65, 1.1, 1.12, 0.85, 0.16])
    rows = [(MID + x, y, d, width * 1.18 * k, width * k * thick) for (x, y, d), k in zip(curve, girth)]
    g.loft("curl", branch(rows, 6, 2.0), (True, False), gain=0.7)


# Negative x is her right side (viewer's left). The fringe parts above her left eye and sweeps right.
LOCKS = [
    # fringe
    ([(46, 66, 70), (8, 82, 122), (-48, 114, 126), (-92, 150, 100), (-118, 196, 78)], 30),
    ([(40, 70, 66), (-2, 110, 122), (-24, 146, 124), (-62, 168, 112), (-72, 196, 108)], 19),
    ([(48, 66, 72), (60, 96, 114), (86, 130, 100), (108, 160, 84), (104, 202, 76), (122, 232, 62)], 24),
    # side waves down to the shoulders
    ([(-66, 66, 30), (-126, 112, 40), (-138, 170, 28), (-118, 220, 46), (-134, 266, 40), (-118, 300, 52)], 26),
    ([(-76, 70, -14), (-140, 130, -24), (-128, 196, -44), (-150, 244, -36), (-132, 292, -40), (-152, 322, -26)], 31),
    ([(66, 66, 30), (126, 108, 36), (134, 166, 20), (116, 218, 26), (134, 264, 10), (116, 306, 24)], 27),
    ([(76, 70, -20), (140, 134, -30), (130, 200, -50), (148, 248, -44), (128, 300, -52), (150, 326, -34)], 30),
    # back
    ([(-50, 60, -60), (-108, 120, -112), (-96, 196, -124), (-116, 252, -110), (-90, 308, -106), (-108, 336, -84)], 36),
    ([(50, 60, -60), (108, 122, -112), (94, 198, -124), (114, 254, -110), (88, 306, -108), (106, 338, -86)], 36),
    ([(-8, 58, -76), (-34, 130, -146), (-6, 200, -150), (-40, 262, -136), (-16, 322, -124), (-34, 346, -104)], 40),
    ([(20, 64, -70), (46, 140, -142), (24, 214, -146), (50, 272, -130), (26, 318, -122)], 34),
    # over the crown
    ([(28, 52, 30), (-34, 50, 68), (-86, 82, 68), (-126, 124, 42), (-150, 140, 18)], 29),
    ([(26, 52, 20), (78, 62, 60), (116, 98, 56), (132, 138, 36), (154, 146, 20)], 27),
    ([(10, 46, -20), (-52, 40, -30), (-108, 74, -40), (-140, 122, -54), (-164, 128, -60)], 30),
    ([(18, 46, -30), (76, 46, -46), (124, 88, -60), (138, 140, -66), (162, 154, -62)], 30),
    # top knot: a gathered tail that rises and falls back in curls
    ([(-10, 65, -60), (-26, 39, -48), (18, 29, -26), (60, 35, -6), (74, 50, 10)], 36),
    ([(-18, 64, -76), (-62, 43, -90), (-92, 48, -74), (-112, 62, -62), (-108, 80, -50)], 30),
    ([(2, 62, -82), (30, 35, -100), (72, 40, -98), (100, 56, -92), (96, 76, -86)], 32),
    ([(-6, 60, -92), (-18, 40, -134), (8, 50, -168), (-10, 80, -180), (6, 108, -170)], 34),
    ([(-12, 55, -44), (-40, 34, -22), (-66, 33, 6), (-64, 43, 30)], 20),
]


def hair(g):
    lod = g.lod
    n = [22, 7, 5][lod]
    t = np.pi + np.arange(n) * 2 * np.pi / n
    levels = [[0, 0.1, 0.26, 0.46, 0.68, 0.86, 1.0], [0, 0.3, 1.0], [0, 0.35, 1.0]][lod]
    rows = [shell(t, v) for v in levels[::-1]]
    if lod == 0:
        rows = [shell(t, 0.98, 0.86)] + rows
    g.loft("mop", rows, (False, True), focus=0.3, gain=0.5)
    if lod == 0:
        # The gathered knot itself, so the tail reads as one mass.
        block(g, "mop", (MID, 44, -74), (78, 46, 74), turned(pitch=20), ((1, 0.45), (0.7, 0.9), (0, 1), (-0.7, 0.9), (-1, 0.5)), 10, 2.4, gain=0.5)
        for i, (path, width) in enumerate(LOCKS):
            # The side waves are broad from the side as well, so they do not read as ropes.
            lock(g, path, width, 1.3 if 3 <= i <= 6 else 0.8)
        return
    # Far away: a few broad clumps keep the wavy outline and the top knot.
    keep = (0, 4, 6, 18) if lod == 1 else (0, 18)
    for i in keep:
        path, width = LOCKS[i]
        path = [path[0], path[len(path) // 2], path[-1]]
        p = np.array(path, float)
        rows = [(MID + x, y, d, width * k, width * k * 0.7) for (x, y, d), k in zip(p, (0.9, 1.35, 0.15))]
        g.loft("curl", branch(rows, 4, 2.0), (lod == 1, False), gain=0.5)


def cuffs(g):
    """The wide turned-up sleeve cuff above the elbow and the bare arm running into it."""
    if g.lod:
        return
    cuff = [(410, 539, -17, 39, 40), (409, 538, -17, 52, 53), (417, 525, -17, 58, 59), (432, 500, -18, 59, 60), (441, 486, -18, 55, 56), (444, 481, -18, 47, 48)]
    g.loft("cuff", branch(cuff, g.limb, 2.2), (False, False), gain=0.9)
    g.loft("forearm", branch([(432, 496, -18, 30, 31), (401, 564, -17, 29, 30), (398, 570, -17, 27, 28)], g.limb), (False, False), gain=0.6)


def sculpt(lod):
    g = Sculpt(lod)
    start = g.mark()
    legs(g)
    boots(g)
    base.SLEEVE = officer.FAR if lod else officer.NEAR
    plain = g.loft

    def seated(part, rings, *a, **more):
        # The knuckle pad sits down into the glove instead of standing off it.
        if part == "pad":
            rings = [r - (r - [321, 689, 7]) * 0.08 - [-2.5, 0, 4.0] for r in rings]
        plain(part, rings, *a, **more)

    g.loft = seated
    base.arms(g)
    g.loft = plain
    cuffs(g)
    g.mirror(start)
    trunk(g)
    plain = g.loft
    # The guardsman's skull, face and ears without his curls.
    g.loft = lambda part, *a, **more: None if part == "curl" else plain(part, *a, **more)
    base.head(g)
    g.loft = plain
    hair(g)
    officer.enlarge(g, {"face": 2.0, "clip": 1.3, "buckle": 1.3, "pocket": 0.8})
    return g


def proportion(points, part):
    """A slight build: narrow shoulders and arms, small gloves, trim baggy trousers, sturdy boots."""
    known = {"cuff": "sleeve", "web": "strap", "clip": "strap", "buckle": "belt", "pack": "vest", "pocket": "vest", "mop": "curl"}
    alias = np.array([known.get(p, p) for p in part])
    out = points.copy()
    side = np.where(points[:, 0] < MID, 1, -1)
    x = MID - (MID - points[:, 0]) * side
    p = np.column_stack([x, points[:, 1], points[:, 2]])
    arm = np.isin(alias, ["sleeve", "forearm"])
    glove = np.isin(alias, ["glove", "pad"])
    axis = np.array([(520, 362, -14), (430, 500, -18), (362, 645, -11)], float)
    best = np.full(len(p), np.inf)
    spot = np.zeros_like(p)
    for i in range(2):
        step = axis[i + 1] - axis[i]
        t = np.clip((p - axis[i]) @ step / (step @ step), 0, 1)
        at = axis[i] + t[:, None] * step
        far = np.linalg.norm(p - at, axis=1)
        take = far < best
        best[take], spot[take] = far[take], at[take]
    moved = spot + (p - spot) * np.where(alias == "forearm", 1.14, 1.06)[:, None]
    moved[glove] = axis[2] + (p[glove] - axis[2]) * 1.0
    limb = arm | glove
    out[limb] = moved[limb]
    # The whole arm hangs closer to the body.
    hang = 24 * np.clip((out[:, 1] - 360) / 120, 0, 1) * limb
    out[limb, 0] = (MID - (MID - moved[limb, 0]) * side[limb]) + hang[limb] * side[limb]
    boot = np.isin(part, ["boot", "sole"])
    out[boot, 0] = MID - (MID - (500 + (x[boot] - 496) * 1.04)) * side[boot]
    upper = np.isin(alias, ["shirt", "vest", "strap", "collar", "sleeve", "forearm", "glove", "pad", "belt"])
    wide = np.interp(points[:, 1], [300, 370, 470, 600], [0.96, 0.95, 0.99, 1.02])
    out[upper, 0] = MID + (out[upper, 0] - MID) * wide[upper]
    legs_ = np.isin(part, ["leg", "cargo", "flap"])
    gap = 6 * np.clip((points[legs_, 1] - 720) / 60, 0, 1)
    wide_leg = 530 + (x[legs_] - 540) * 1.14
    out[legs_, 0] = MID - (MID - np.minimum(wide_leg, MID - gap)) * side[legs_]
    out[legs_, 2] *= 1.08
    return out
