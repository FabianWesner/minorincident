"""Marcus, lead of the metro shelter: blue polo with a saffron arm band and a crest, olive chinos, a mop of dark curls.

    zsh tools/blender/figures/reuse/stage-man.sh marcus.aftermath

He stands on the resident in the olive polo (skin.civilian-man-a), whose trunk, arms, hands, shoes, raw ends, unwrapping
and tiers are used as they are. Modelled or painted anew: the hair, read off his own target picture, rounder eyes and
cheeks, bare throat, crest, arm band, long trousers that rest on the shoes, their pull loops, watch, nails and the wounds.
"""

from pathlib import Path
import sys

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [str(ROOT / "assets/skin.civilian-man-a")]
import figure as twin  # noqa: E402
from figure import body, paint  # noqa: E402
from paint import line, mix, noise, seam, stitches, stroke  # noqa: E402
from sculpt import J, between, from_head, on_hair, on_shirt, rigid, side_of, step, trunk_at, tube, unit  # noqa: E402

twin.NAME = "marcus.aftermath"

# ---------------------------------------------------------------- shape: tables
body.EYE_RW = paint.EYE_RW = 0.0298
body.EYE_RV = paint.EYE_RV = 0.0362
body.FACE = [(v, w * (1 + 0.035 * np.exp(-(((v - 0.050) / 0.040) ** 2))), f, b) for v, w, f, b in body.FACE]
body.TRUNK = [(y, w * k, f * k, b * k) for (y, w, f, b), k in zip(body.TRUNK, (0.99, 0.99, 0.99, 1.0, 1.0, 1.02, 1.02, 0.99, 0.965, 0.95, 0.95, 0.97, 1.0))]
body.LEG = [
    # y, x, z, half across, half deep
    (0.630, 0.004, 0.080, 0.074, 0.100), (0.585, 0.007, 0.085, 0.081, 0.105), (0.530, 0.009, 0.087, 0.0800, 0.098), (0.475, 0.008, 0.088, 0.0775, 0.092), (0.420, 0.003, 0.090, 0.0760, 0.088),
    (0.365, -0.004, 0.093, 0.0770, 0.088), (0.315, -0.012, 0.097, 0.0815, 0.092), (0.268, -0.018, 0.101, 0.0850, 0.096), (0.232, -0.021, 0.104, 0.0830, 0.0945),
]
HEM = [(0.232, -0.021, 0.104, 0.0830, 0.0945), (0.200, -0.020, 0.108, 0.0845, 0.0960), (0.168, -0.018, 0.111, 0.0800, 0.0920), (0.192, -0.018, 0.110, 0.0620, 0.0700)]


def face_camera():
    """The target picture's rays in his head frame, from the places of eyes, nose, mouth and ear in it."""
    d = np.load(Path(body.HERE) / "paint/pose.npz")
    focal = d["proj"][1, 1] * 1049 / 2 * body.PICTURE[0]
    lens = np.array([[focal, 0, W / 2], [0, focal, H / 2], [0, 0, 1]])
    at = lambda w, v: body.face_at(body.turn_of(np.array(w), np.array(v)), np.array(v))
    eye, ear = body.EYE_W, body.EAR + [0.010, 0, 0.030]
    solid = np.array([at(eye, body.EYE_V), at(-eye, body.EYE_V), at(0.0, 0.088), at(0.0, body.MOUTH_V - 0.008), at(body.MOUTH_W, body.MOUTH_V), at(-body.MOUTH_W, body.MOUTH_V), ear])
    flat = np.array([(467, 383), (550, 357), (542, 405), (530, 448), (505, 441), (554, 423), (337, 435)], float)
    _, turn, move = cv2.solvePnP(solid, flat, lens, None, flags=cv2.SOLVEPNP_SQPNP)
    r = cv2.Rodrigues(turn)[0]
    back = cv2.projectPoints(solid, turn, move, lens, None)[0][:, 0]
    print("picture fit, pixels off:", np.linalg.norm(back - flat, axis=1).round(0))
    return {"eye": (-r.T @ move)[:, 0], "fit": r.T @ np.linalg.inv(lens)}


W, H = 927, 1697
body._camera = face_camera()
# A flatter, narrower crown than the other man's.
body.UP, body.WIDE = 0.118, 0.141

# Curls of the picture: pixels along the curl and how far they stand off the head; half width.
body.LOCKS = [
    # the big roll that drops from the crown over the brow, and the one behind it
    ([(540, 166, 0.000), (560, 204, 0.040), (540, 252, 0.058), (494, 274, 0.060), (450, 268, 0.054), (430, 236, 0.078)], 0.053),
    ([(530, 170, 0.000), (480, 176, 0.036), (440, 206, 0.052), (412, 232, 0.056), (386, 228, 0.056), (372, 196, 0.082)], 0.046),
    # the tall curl on top that hooks over, and its small neighbour
    ([(536, 196, -0.010), (546, 150, 0.030), (536, 112, 0.050), (510, 90, 0.062), (482, 92, 0.070), (466, 106, 0.074)], 0.036),
    ([(546, 190, -0.006), (568, 164, 0.030), (582, 140, 0.054), (570, 118, 0.070)], 0.027),
    # tops of the rolls behind
    ([(480, 190, -0.006), (450, 150, 0.026), (412, 142, 0.040), (386, 160, 0.044), (384, 180, 0.050)], 0.043),
    ([(524, 178, 0.000), (506, 206, 0.034), (478, 236, 0.040), (462, 262, 0.034)], 0.040),
    ([(420, 196, -0.004), (374, 208, 0.034), (342, 196, 0.048), (334, 164, 0.060)], 0.041),
    # fringe swept over the brow
    ([(554, 240, 0.008), (548, 276, 0.034), (522, 302, 0.036), (488, 320, 0.036)], 0.033),
    ([(516, 262, 0.006), (478, 292, 0.032), (446, 320, 0.034), (420, 342, 0.026)], 0.038),
    ([(446, 248, 0.008), (420, 284, 0.036), (404, 322, 0.034), (398, 356, 0.018)], 0.036),
    # the round curl over the temple and the hook under it
    ([(420, 214, 0.006), (366, 236, 0.040), (346, 280, 0.048), (366, 316, 0.048), (396, 312, 0.056)], 0.046),
    ([(398, 294, 0.006), (366, 326, 0.034), (330, 344, 0.040), (304, 330, 0.054)], 0.035),
    # in front of the ear
    ([(396, 312, 0.004), (378, 352, 0.024), (378, 392, 0.016), (388, 430, 0.002)], 0.031),
    # back of the head, tips flicked up
    ([(340, 186, -0.002), (296, 204, 0.032), (266, 230, 0.044), (252, 206, 0.060)], 0.038),
    ([(352, 232, 0.000), (308, 242, 0.034), (282, 272, 0.044), (286, 250, 0.060)], 0.038),
    ([(322, 250, -0.002), (276, 280, 0.032), (244, 324, 0.046), (210, 304, 0.066)], 0.044),
    ([(334, 316, 0.000), (286, 336, 0.030), (252, 374, 0.040), (228, 352, 0.058)], 0.038),
    # the loop over his left temple
    ([(548, 208, 0.006), (590, 196, 0.038), (622, 226, 0.050), (622, 276, 0.046), (598, 300, 0.044), (588, 284, 0.054)], 0.052),
    ([(556, 226, 0.002), (578, 252, 0.030), (584, 292, 0.028), (578, 318, 0.022)], 0.031),
]


def crown(v):
    """Heights of the other man's hair on this one."""
    return body.HAIR_V + (v - body.HAIR_V) * (body.UP / 0.142 if v > body.HAIR_V else 1)


def rows_behind():
    """What the picture hides: loose hooked curls in rows from the crown round to the nape, no two alike."""
    out, dice = [], np.random.default_rng(41)
    for first, last, count, heights, offs, sweep, width, shade in (
        (-112, -222, 4, (0.112, 0.060, 0.010, 0.004), (-0.014, 0.012, 0.018, 0.040), 13, 0.043, 1),
        (-94, -232, 5, (0.190, 0.136, 0.088, 0.098), (-0.014, 0.024, 0.036, 0.070), 19, 0.050, 0),
        (-84, -238, 5, (0.272, 0.216, 0.160, 0.178), (-0.014, 0.028, 0.044, 0.082), 21, 0.052, 0),
        (-62, -248, 5, (0.326, 0.290, 0.240, 0.266), (-0.016, 0.028, 0.050, 0.094), 23, 0.057, 0),
    ):
        for i, turn in enumerate(np.linspace(first, last, count)):
            lean = (1.0, 1.25, 0.75)[i % 3]
            turn, lift, k = turn + dice.uniform(-6, 6), dice.uniform(-0.014, 0.014), dice.uniform(0.9, 1.14)
            out.append(([(turn - sweep * lean * q, crown(v) + lift, o * k) for q, v, o in zip((0, 0.45, 1.05, 1.80), heights, offs)], width * k, shade))
    # in front of his left ear
    out += [([(-60, 0.225, -0.012), (-68, 0.180, 0.024), (-69, 0.132, 0.022), (-60, 0.088, 0.008)], 0.038, 0), ([(-76, 0.200, -0.012), (-84, 0.160, 0.020), (-86, 0.126, 0.022), (-96, 0.116, 0.044)], 0.036, 0)]
    # the whorl round the crown
    for a, size in ((10, 0.052), (-64, 0.056), (-138, 0.056), (150, 0.056), (82, 0.052)):
        out.append(([(a, crown(0.331), -0.020), (a - 34, crown(0.330), 0.008), (a - 62, crown(0.314), 0.028), (a - 92, crown(0.306), 0.052)], size * 0.94, 0))
    return out


body.BEHIND = rows_behind()


def spike(g, row, place, base=body.spike):
    if g.lod == 1 or row is not body.LOCKS[6]:
        base(g, row, place)


def lock(g, path, width, shade, n=5, steps=8, base=body.lock):
    base(g, path, width, shade, n, 7)


body.lock, body.spike = lock, spike


# ---------------------------------------------------------------- shape: sheets
def swapped(g, change):
    """Runs a build of the other man with some of its sheets replaced: `change` maps a part to a function called instead."""
    grid = g.grid

    def one(part, rings, weights, **more):
        if part in change:
            if change[part]:
                change[part](grid, part, rings, weights, more)
        else:
            grid(part, rings, weights, **more)

    g.grid = one
    return lambda: setattr(g, "grid", grid)


def shirt(g, base=body.shirt):
    done = swapped(g, {"tee": None, "pocket": None, "button": None})
    base(g)
    done()
    if g.lod:
        if g.lod == 1:
            q = np.array([-1.0, 1.0])
            g.grid("crest", [on_shirt(-0.074 + q * 0.032, y, 0.010) for y in (0.876, 0.960)], rigid("torso"), closed=False, out=[0, 0.9, -0.05])
        return
    # The hem turns in to the trousers.
    a = np.arange(14) * 2 * np.pi / 14
    g.grid("lining", [trunk_at(a, np.full(14, y), off) for y, off in ((0.641, -0.001), (0.650, -0.022))], body.trunk_weights, out=np.tile([[0.01, 1.4, 0]], (28, 1)))
    # A stitched shield, its border standing off the cloth.
    q = np.array([-1.0, -0.94, 0, 0.94, 1.0])
    rows = [(0.872, 0.10, -0.001), (0.874, 0.12, 0.0075), (0.890, 0.78, 0.0095), (0.915, 1.0, 0.0095), (0.957, 1.03, 0.0095), (0.959, 1.03, -0.001)]
    points = [[on_shirt(-0.074 + k * 0.033 * w, y + 0.004 * abs(k) * (j > 3), off if abs(k) < 0.99 else -0.001) for k in q] for j, (y, w, off) in enumerate(rows)]
    local = [((k * w), y) for y, w, _ in rows for k in q]
    g.grid("crest", points, rigid("torso"), closed=False, out=[0.0, 0.9, -0.074], local=np.array(local))
    a = np.arange(8) * 2 * np.pi / 8
    for y, r, off in ((0.934, 0.0155, 0.0120), (0.998, 0.0105, 0.0090)):
        ring = lambda k, o: on_shirt(0.001 + np.cos(a) * r * k, y + np.sin(a) * r * k, o)
        mid = on_shirt(0.001, y, -0.01)
        local = np.column_stack([np.tile(np.cos(a), 2) * np.repeat([1, 0.93], 8), np.tile(np.sin(a), 2) * np.repeat([1, 0.93], 8)])
        g.grid("button", [ring(1, 0.004), ring(0.93, off)], rigid("torso"), caps=(False, True), out=mid, local=local)


def along(rings, s):
    """The sheet through these rings, at a ring number per column."""
    s = np.broadcast_to(np.asarray(s, float), len(rings[0]))
    i, k = np.minimum(s.astype(int), len(rings) - 2), np.arange(len(rings[0]))
    return rings[i, k] + (rings[i + 1, k] - rings[i, k]) * (s - i)[:, None]


def sleeve(g, base=body.sleeve):
    """The right one is the other man's. The left one gives way to the arm band along a slanting edge, high on the outside."""
    later = []  # Sheets with paint of their own, outside the pair of sleeves that share theirs.

    def cloth(grid, part, rings, weights, more):
        n, mids = len(rings[0]), rings.mean(1, keepdims=True)
        left = rings[0][0][2] < 0
        if not left:
            grid(part, rings, weights, **more)
        else:
            outside = unit(rings[1] - mids[1]) @ unit(np.array([0.10, 0.62, -0.78]))
            first, last, levels = [(1.9, 3.7, (3, 4, 6, 7)), (0.62, 1.5, (1, 2)), (0.35, 0.7, (1,))][g.lod]
            start = first + (last - first) * step(0.85, -0.65, outside)
            upper = {0: (0, 1, (1 + start) / 2, start), 1: (0, start), 2: (0, 1)}[g.lod]
            grid(part, [along(rings, s) for s in upper], weights, **{**more, "local": more["local"][: len(upper) * n + (g.lod == 2)], "caps": (False, g.lod == 2)})
            wide = rings + unit(rings - mids) * [0.0030, 0.006, 0.012][g.lod]
            rows, places, core = [along(rings if g.lod < 2 else wide, start)], [np.column_stack([0 * start, start])], [mids[2 if g.lod == 0 else 0, 0]]
            for level in levels:
                s = np.maximum(level, start + 0.1)
                rows.append(along(wide, np.minimum(s, len(rings) - 1)))
                places.append(np.column_stack([s - start, s]))
                core.append(mids[min(level, 4), 0] if g.lod == 0 else mids[level, 0])
            rows, places, core = np.array(rows), np.array(places), np.repeat(core, n, 0)
            if g.lod == 2:
                pick = np.argsort(-outside)[:3]
                pick = np.array(sorted(pick, key=lambda i: (i - pick[0] + 2) % n))
                rows, core, places = rows[:, pick], np.repeat(core[::n], 3, 0), places[:, pick]
            places = places.reshape(-1, 2)
            if g.lod == 1:
                core, places = np.vstack([core, core[-1:]]), np.vstack([places, places[-1:]])
            later.append(lambda: grid("band", rows, weights, out=core, closed=g.lod < 2, caps=(False, g.lod == 1), local=places))
        if g.lod == 0:
            # Looking up the sleeve one sees its lining, not through it.
            hem, up = rings[-1], mids[4, 0] - mids[-1, 0]
            later.append(lambda: grid("tee", [hem, mids[-1] + (hem - mids[-1]) * 0.50 + up * 1.3], weights, out=np.repeat([mids[-1, 0] + up * 8], 2 * n, 0)))

    done = swapped(g, {"tee": None, "sleeve": cloth})
    base(g)
    done()
    for sheet in later:
        sheet()


def arms(g, base=body.arms):
    """Fingers carry the cosine round them, so their nails find the back."""

    def finger(grid, part, rings, weights, more):
        n = len(rings[0])
        u, v = np.meshgrid(np.cos(np.arange(n) * 2 * np.pi / n), np.linspace(0, 1, len(rings)))
        grid(part, rings, weights, **more, local=np.column_stack([u.ravel(), v.ravel()]))

    done = swapped(g, {"finger": finger})
    base(g)
    done()


def shin_weights(p, k):
    """As the trouser leg above it where they meet, then more and more with the shoe."""
    return between("shin" + k, "foot" + k, 0.35 * step(0.27, 0.20, p[1]) + 0.27 * step(0.230, 0.180, p[1]))


def legs(g, base=twin.legs.__defaults__[0]):
    """Long trousers: the last rows sag onto the shoe and turn in; a full sock fills the ankle in every pose."""
    rows, body.LEG = body.LEG, body.LEG if g.lod == 0 else [*body.LEG[:8], (0.190, -0.022, 0.107, 0.082, 0.093), (0.190, -0.022, 0.107, 0.082, 0.093)]
    done = swapped(g, {"cuff": None, "sock": None})
    base(g)
    done()
    body.LEG = rows
    if g.lod:
        return
    n = 12
    t = np.arange(n) * 2 * np.pi / n
    ring = lambda y, x, z, w, d: np.column_stack([x + body.spow(np.cos(t), 0.92) * d, np.full(n, y), z + body.spow(np.sin(t), 0.92) * w])

    def one(side):
        k, mirror = side_of(side), [1, 1, side]
        rings = [ring(*r) for r in HEM]
        for q, row in zip(rings[:1], HEM):
            q[:, [0, 2]] += body.crease(t, row[0])[:, None] * np.column_stack([np.cos(t), np.sin(t)])
        for q in rings[1:]:
            # Longer behind than over the instep.
            q[:, 1] += 0.008 * np.cos(t)
        core = np.repeat([[r[1], 0.21 if i < 3 else 0.12, r[2]] for i, r in enumerate(HEM)], n, 0) * mirror
        u, v = np.meshgrid(t, [r[0] for r in HEM])
        v[-1] = 0.0
        g.grid("hem", np.array(rings) * mirror, lambda points: [shin_weights(p, k) for p in points], out=core, local=np.column_stack([u.ravel(), v.ravel()]))
        sock = [(-0.018, 0.232, 0.105, 0.062, 0.070), (-0.012, 0.196, 0.112, 0.066, 0.076), (-0.004, 0.150, 0.130, 0.058, 0.070)]
        g.grid("sock", tube(sock, 6) * mirror, lambda points: [between("shin" + k, "foot" + k, step(0.250, 0.165, p[1])) for p in points])

    g.both(one)


def shoes(g, base=body.shoes):
    base(g)
    if g.lod:
        return

    def one(side):
        # The pull loop stands up from the tongue in front of the trousers.
        at = lambda a, h, w: body.shoe_point(np.array(float(a)), float(h), np.array(float(w)), side)
        spots = [(-0.030, 0.0), (-0.034, 0.026), (-0.022, 0.044), (0.022, 0.044), (0.034, 0.026), (0.030, 0.0)]
        path = np.array([(*at(0.106 - 0.20 * h, 0.204 + h, w), 0.0100, 0.0090) for w, h in spots])
        g.grid("loop", tube(path, 3, up=unit(at(1, 0.2, 0) - at(0, 0, 0))), rigid("foot" + side_of(side)), out=np.repeat(path[:, :3], 3, 0))
        g.grid("loop", tube([path[0], path[-1]], 3, up=(0, 1, 0)), rigid("foot" + side_of(side)), out=np.repeat(path[[0, -1], :3], 3, 0))

    g.both(one)


def hair(g, base=body.hair):
    """The far tiers have no curls to fill the mop, so their cap is as wide as the curls stand."""
    size, rim = (body.FRONT, body.BACK, body.UP, body.WIDE), body.rim_v
    if g.lod:
        # It also covers the ears, which are not modelled there.
        body.rim_v = lambda turn: np.interp(np.degrees(np.abs((turn + np.pi) % (2 * np.pi) - np.pi)), [0, 45, 62, 80, 110, 135, 180], [0.190, 0.172, 0.128, 0.078, 0.052, 0.010, 0.000])
        body.FRONT, body.BACK, body.UP, body.WIDE = 0.176, 0.182, 0.138, 0.160
    base(g)
    (body.FRONT, body.BACK, body.UP, body.WIDE), body.rim_v = size, rim


body.hair, body.shirt, body.sleeve, body.arms, body.legs, body.shoes = hair, shirt, sleeve, arms, legs, shoes


# ---------------------------------------------------------------- paint
paint.GAIN.update(crest=2.3, band=1.1, lining=0.4, hem=1.05, loop=0.9, tee=0.3)
paint.FAMILY.update(crest="crest", band="band", lining="none", hem="leg", loop="none")
paint.CLOTH = ()  # He alone wears this shirt: it keeps the colour painted here.
paint.THREAD = np.array([0.560, 0.640, 0.620])
paint.FLESH = np.array([0.905, 0.640, 0.480])
BLUE, SAFFRON, OLIVE, GOLD = np.array([0.122, 0.390, 0.500]), np.array([0.880, 0.590, 0.080]), np.array([0.285, 0.275, 0.165]), np.array([0.720, 0.590, 0.300])


def knit(p, seed=0):
    """Pique: a small slanting check with a little grain, darker where it sags."""
    slant = p[:, 2] + 0.6 * p[:, 0]
    a, b = np.sin((p[:, 1] + 0.8 * slant) * 2 * np.pi / 0.0100 + 0.5 * noise(p, 40, 42)), np.sin((p[:, 1] - 0.8 * slant) * 2 * np.pi / 0.0100)
    tone = 1 + 0.05 * noise(p, 9, 43 + seed) + 0.09 * noise(p, 170, 45 + seed) + 0.075 * a + 0.050 * b
    return BLUE * tone[:, None] ** np.array([1.5, 1.05, 0.9])


def hair_paint(h, local, kind, normal, base=paint.hair_paint):
    """Dark chocolate, redder in the light."""
    c = base(h, local, kind, normal)
    fine = 1 + 0.16 * np.sin((local[:, 0] % 1 + 0.03 * np.sin(local[:, 1] * 3)) * 2 * np.pi * 21 + 5 * noise(h, 22, 81)) * (kind == "lock")
    # Dark where a curl turns under, so each roll reads on its own.
    ridge = np.where(kind == "lock", 0.5 + 0.5 * np.cos(local[:, 0] % 1 * 2 * np.pi), 0.5)
    fine *= 0.68 + 0.38 * step(0.10, 0.72, ridge)
    return np.clip(c * [0.760, 0.655, 0.610] * fine[:, None], 0, 1)


def dress_paint(where, normal, kind, local, base=paint.dress_paint):
    part = kind.copy()
    out = base(where, normal, kind, local)
    # Bare throat between the points of the collar; near_tier paints it as skin.
    kind[(part == "shirt") & (kind == "tee")] = "neck"
    rows = np.flatnonzero((kind == "lining") | (part == "lining"))
    out[rows] = BLUE * 0.55 * (1 + 0.2 * noise(where[rows], 60, 46))[:, None]
    rows = np.flatnonzero(part == "tee")
    out[rows] = BLUE * 0.45
    # ---- crest
    rows = np.flatnonzero(part == "crest")
    if len(rows):
        x, y, p = local[rows, 0] * 0.033, local[rows, 1], where[rows]
        half = 0.033 * np.interp(y, [0.872, 0.874, 0.890, 0.915, 0.957], [0.10, 0.12, 0.78, 1.0, 1.03])
        edge = np.minimum(np.minimum(half - np.abs(x), 0.959 - y), (y - 0.872) * 0.9)
        c = np.array([0.830, 0.790, 0.690]) * (1 + 0.10 * noise(p, 150, 90) + 0.05 * np.sin(y * 2 * np.pi / 0.0030))[:, None]
        gold = np.array([0.800, 0.540, 0.090]) * (1 + 0.16 * np.sin((x + y) * 2 * np.pi / 0.0034))[:, None]
        # Three leaves over a boat-shaped bowl.
        leaf = np.minimum.reduce([np.hypot(((x - cx) * np.cos(a) + (y - 0.929) * np.sin(a)) / 0.0045, ((y - cy) * np.cos(a) - (x - cx) * np.sin(a)) / r) for cx, cy, a, r in ((0.0, 0.930, 0.0, 0.0140), (0.0115, 0.925, -0.45, 0.0110), (-0.0115, 0.925, 0.45, 0.0110))])
        bowl = np.maximum(np.hypot(x / 0.0160, (y - 0.9100) / 0.0130), (y - 0.9085 - 6.0 * x**2) / 0.0014)
        mark = np.maximum(step(1.12, 0.92, leaf), step(1.10, 0.90, bowl))
        c += (gold - c) * mark[:, None]
        c += (gold * 1.05 - c) * step(0.0062, 0.0050, edge)[:, None]
        c *= (1 - 0.45 * line(edge, 0.0072, 0.0010) - 0.5 * step(0.0012, 0.0, edge))[:, None]
        out[rows] = c
    # ---- buttons
    rows = np.flatnonzero(part == "button")
    x, y = local[rows, 0], local[rows, 1]
    r, snap = np.hypot(x, y), where[rows, 1] > 0.968
    c = np.tile([0.800, 0.770, 0.715], (len(rows), 1))
    c *= (1 - 0.35 * line(r, 0.62, 0.10) - 0.45 * step(0.88, 1.0, r))[:, None]
    for i, j in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
        mix(c, [0.16, 0.14, 0.13], step(0.17, 0.11, np.hypot(x - 0.22 * i, y - 0.22 * j)))
    c[snap] = np.array([0.560, 0.540, 0.480]) * (1 - 0.5 * line(r[snap], 0.55, 0.12) - 0.4 * step(0.8, 1, r[snap]))[:, None]
    out[rows] = c
    # ---- arm band
    rows = np.flatnonzero(part == "band")
    p, around, t = where[rows], local[rows, 0], local[rows, 1]
    c = knit(p, 5) / BLUE
    c = SAFFRON * c.mean(1)[:, None] ** np.array([0.8, 1.1, 1.6]) * (1 + 0.10 * np.sin(np.arctan2(p[:, 0] + 0.045, p[:, 2] + 0.22) * 3 + t * 5) * step(5.2, 4.0, t))[:, None]
    c *= (1 - 0.40 * step(0.10, 0.0, around))[:, None]
    seam(c, (t - 5.0) * 0.014, 0.0022, 0.50)
    stitches(c, (t - 5.65) * 0.014, (p[:, 0] + p[:, 1]), [0.960, 0.800, 0.380], 0.0016)
    c[t > 6.25] *= 0.55
    out[rows] = c
    # ---- chinos: the other man's jeans, their light on olive herringbone and mustard thread
    rows = np.flatnonzero(np.isin(part, ("leg", "seat")))
    p, turn = where[rows], (local[rows, 0] + np.pi) % (2 * np.pi) - np.pi
    tone = out[rows].mean(1) / 0.215
    y = p[:, 1]
    leg = part[rows] == "leg"
    # His own folds: loose, slanting, gathered over the shoe and behind the knee instead of even rings.
    tone /= np.where(leg, np.clip(1 + 40 * body.crease(turn, y), 0.5, 1.6), 1)
    bend = np.sin(y * 105 + 2.6 * np.sin(turn + 0.5) + 5.0 * noise(p, 9, 71)) * step(0.34, 0.27, y) + 0.7 * np.sin(y * 62 + 3.0 * np.sin(turn - 0.8) + 5.0 * noise(p, 8, 72)) * step(0.33, 0.37, y) * step(0.50, 0.42, y)
    tone *= 1 + 0.20 * bend * leg
    zig = np.abs(((turn * 0.080 / 0.011) % 2) - 1)
    bone = 1 + 0.17 * np.sin((p[:, 1] / 0.0072 + zig * 1.5) * 2 * np.pi)
    c = OLIVE * (0.40 + 0.60 * np.clip(tone, 0.2, 1.6))[:, None] * (bone + 0.10 * noise(p, 120, 91))[:, None]
    mix(c, GOLD * 0.90, step(1.75, 2.35, tone))
    out[rows] = c
    rows = np.flatnonzero(part == "hem")
    p, turn, y = where[rows], local[rows, 0], local[rows, 1]
    zig = np.abs(((turn * 0.080 / 0.011) % 2) - 1)
    c = OLIVE * (0.94 + 0.17 * np.sin((p[:, 1] / 0.0072 + zig * 1.5) * 2 * np.pi) + 0.12 * noise(p, 120, 91) + 0.22 * noise(p, 16, 52))[:, None]
    c *= (1 + 0.14 * np.sin(y * 105 + 2.6 * np.sin(turn + 0.5) + 5.0 * noise(p, 9, 71)))[:, None]
    stitches(c, np.where(y > 0.15, y - 0.1900, 1), turn * 0.09, GOLD * 0.9, 0.0018)
    away = (turn + np.pi) % (2 * np.pi) - np.pi
    seam(c, np.where(y > 0.19, (away - np.radians(92)) * 0.08, 1), 0.0024, 0.5)
    c[y < 0.180] *= 0.45
    out[rows] = c
    rows = np.flatnonzero(part == "sock")
    out[rows] = OLIVE * 0.62 * (1 + 0.25 * np.sin(np.arctan2(where[rows, 0], np.abs(where[rows, 2]) - 0.11) * 22))[:, None]
    rows = np.flatnonzero(part == "loop")
    p = where[rows]
    out[rows] = np.array([0.330, 0.385, 0.130]) * (1 + 0.18 * np.sin((p[:, 1] + p[:, 2]) * 2 * np.pi / 0.0050) + 0.15 * noise(p, 90, 92))[:, None]
    # ---- watch: black strap, steel case
    rows = np.flatnonzero(part == "strap")
    out[rows] = np.array([0.115, 0.118, 0.125]) * (1 + 0.3 * noise(where[rows], 110, 58) - 0.3 * line(local[rows, 1], 0.5, 0.05))[:, None]
    rows = np.flatnonzero(part == "watch")
    p, v = where[rows], local[rows, 1]
    if len(rows):
        mid = p[v > 0.98].mean(0) if (v > 0.98).any() else p.mean(0)
        far = np.linalg.norm(p - mid, axis=1)
        c = np.tile([0.560, 0.565, 0.580], (len(p), 1))
        mix(c, [0.860, 0.850, 0.820], step(0.0205, 0.0190, far) * (v > 0.6))
        c *= (1 - 0.55 * line(far, 0.0205, 0.0014) * (v > 0.6))[:, None]
        mix(c, [0.10, 0.10, 0.11], (v > 0.6) * step(0.0017, 0.0009, np.abs(p[:, 1] - mid[1])) * step(0.0140, 0.0125, far))
        out[rows] = c
    return out


def face_paint(h, fear, lod, base=paint.face_paint):
    """The other man's living face under lighter brows and with redder cheeks."""
    c = base(h, fear, lod)
    v, a, front = h[:, 1], np.abs(h[:, 2]), step(0.03, 0.08, h[:, 0])
    mix(c, [0.900, 0.400, 0.270], front * 0.26 * np.exp(-(((a - 0.074) / 0.024) ** 2) - ((v - 0.068) / 0.018) ** 2))
    return c


def near_tier(b, uv, base=paint.near_tier):
    done = list(base(b, uv))
    used, where, normal, kind = done[:4]
    # The sock lies in the dark of the trouser leg, but is no black hole.
    rows = np.flatnonzero(kind == "sock")
    for m in (4, 5):
        done[m][rows] = paint.grade(OLIVE * 0.66)
    # Nails on every finger.
    face, bary = paint.texels(b, uv, paint.SIZE[0])[1:]
    local = (b.local[b.f[face]] * bary[:, :, None]).sum(1)
    rows = np.flatnonzero(kind == "finger")
    c, t = local[rows, 0], local[rows, 1]
    tip = np.hypot((t - 0.845) / 0.150, (1 - c) / 0.50)
    for m in (4, 5):
        q = done[m][rows]
        mix(q, paint.grade(np.array([0.56, 0.30, 0.22])), 0.60 * line(tip, 1.10, 0.13) * (t > 0.6))
        mix(q, paint.grade(np.array([0.95, 0.735, 0.620])), step(0.98, 0.86, tip))
        done[m][rows] = q
    return tuple(done)


def apart(p, kind):
    limb = np.isin(kind, ("sleeve", "arm", "finger", "strap", "watch", "band"))
    return p + np.column_stack([0 * limb, 0 * limb, np.sign(p[:, 2]) * limb * 0.12])


def far_tier(b, uv, near, base=paint.far_tier):
    done = base(b, uv, near)
    where, kind = done[1], done[3]
    low = (kind == "leg") & (where[:, 1] < 0.250)
    hem = kind == "tee"
    white = (kind == "arm") & (where[:, 1] > 0.846)
    for c in (done[4], done[5]):
        c[hem] = paint.grade(BLUE)
        c[white] = paint.grade(paint.FLESH * 0.95)
        c[np.isin(kind, paint.HAIR)] *= 0.80
        c[kind == "collar"] = paint.grade(BLUE * 1.05)
        if b.lod == 2:
            c[low] = paint.grade(OLIVE)
    return done


def turned(colour, where, kind, base=paint.turned):
    """Grime and dried blood soaked into his clothes, a bloody chin."""
    sick, eyes = base(colour, where, kind)
    rows = np.flatnonzero(np.isin(kind, ("shirt", "sleeve", "collar", "placket", "crest", "band", "leg", "seat", "hem", "button")))
    p = where[rows]
    trousers = np.isin(kind[rows], ("leg", "seat", "hem"))
    c = colour[rows] * [0.90, 0.84, 0.74]
    mix(c, [0.330, 0.255, 0.180], 0.42 * step(0.00, 0.36, noise(p, 13, 96) + 0.5 * noise(p, 55, 97)))
    blot = noise(p, 13, 93) + 0.55 * noise(p, 36, 94) + 0.30 * noise(p, 95, 95)
    slash = np.exp(-(((p[:, 2] + 0.55 * (p[:, 1] - 0.93) + 0.010) / 0.050) ** 2)) * step(0.68, 0.78, p[:, 1]) * (p[:, 0] > 0.0)
    thigh = np.exp(-(((p[:, 1] - 0.545) / 0.055) ** 2) - ((np.abs(p[:, 2]) - 0.095) / 0.040) ** 2) * (p[:, 0] > 0.0)
    near = np.where(trousers, thigh, slash)
    blot += 0.13 * np.sin((p[:, 2] * 0.88 - p[:, 1] * 0.48) * 120 + 9 * noise(p, 14, 98)) + 0.45 * noise(p, 48, 99) + 0.9 * noise(p, 17, 100)
    # Broken streaks and spatter, not one stripe; the collar stays clear of it.
    wet = np.maximum(step(0.60, 0.74, blot + 0.80 * near) * step(0.05, 0.25, near), 0.85 * step(0.62, 0.70, noise(p, 60, 101) + 0.9 * noise(p, 23, 102) + 0.20 * near)) * (kind[rows] != "collar")
    mix(c, [0.360, 0.034, 0.036], 0.90 * wet)
    mix(c, [0.170, 0.012, 0.020], 0.70 * wet * step(0.85, 1.15, blot + 0.80 * near))
    sick[rows] = c
    return sick, eyes


paint.knit, paint.hair_paint, paint.dress_paint, paint.face_paint, paint.near_tier, paint.far_tier, paint.apart, paint.turned = knit, hair_paint, dress_paint, face_paint, near_tier, far_tier, apart, turned

if __name__ == "__main__":
    twin.main()
