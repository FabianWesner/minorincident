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
from sculpt import J, between, from_head, on_hair, on_shirt, rigid, side_of, step, to_head, trunk_at, tube, unit  # noqa: E402

twin.NAME = "marcus.aftermath"

# ---------------------------------------------------------------- shape: tables
body.EYE_RW = paint.EYE_RW = 0.0298
body.EYE_RV = paint.EYE_RV = 0.0362
body.FACE = [(v, w * (1 + 0.035 * np.exp(-(((v - 0.050) / 0.040) ** 2))), f, b) for v, w, f, b in body.FACE]
body.TRUNK = [(y, w * k, f * k, b * k) for (y, w, f, b), k in zip(body.TRUNK, (1.0, 1.0, 1.0, 1.0, 0.975, 0.965, 0.975, 0.985, 0.975, 0.955, 0.95, 0.97, 1.0))]
body.LEG = [
    # y, x, z, half across, half deep; the lower rows bulge and pinch: the cloth gathers in slanting folds over the shoe.
    (0.630, 0.004, 0.080, 0.074, 0.100), (0.585, 0.007, 0.085, 0.081, 0.105), (0.510, 0.009, 0.087, 0.0785, 0.096), (0.425, 0.004, 0.090, 0.0740, 0.086), (0.375, -0.002, 0.092, 0.0800, 0.091),
    (0.338, -0.008, 0.095, 0.0735, 0.0840), (0.305, -0.013, 0.098, 0.0875, 0.0985), (0.272, -0.018, 0.101, 0.0770, 0.0880), (0.240, -0.020, 0.104, 0.0910, 0.1030),
]
HEM = [(0.240, -0.020, 0.104, 0.0910, 0.1030), (0.206, -0.020, 0.108, 0.0800, 0.0915), (0.172, -0.018, 0.111, 0.0860, 0.0975), (0.194, -0.018, 0.110, 0.0620, 0.0700)]


def crease(t, y):
    """The folds lean: each ring stands out on another side."""
    return 0.0080 * np.sin(np.asarray(t) + 1.9 * np.floor((0.40 - np.asarray(y)) / 0.033)) * step(0.40, 0.36, y)


body.crease = crease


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
body.UP, body.WIDE, body.FRONT, body.BACK = 0.110, 0.131, 0.157, 0.154

# Curls of the picture: pixels along the curl and how far they stand off the head; half width.
body.LOCKS = [
    # the roll that drops from the crown over the brow, two strands of it, and the one behind it
    ([(546, 172, -0.004), (572, 206, 0.034), (556, 248, 0.046), (512, 268, 0.050), (470, 262, 0.046), (450, 232, 0.066)], 0.036),
    ([(520, 176, 0.002), (532, 214, 0.040), (508, 238, 0.052), (470, 244, 0.054), (436, 226, 0.056), (428, 196, 0.080)], 0.035),
    ([(500, 172, 0.000), (452, 184, 0.034), (424, 214, 0.048), (400, 226, 0.052), (374, 214, 0.058), (366, 184, 0.082)], 0.037),
    # the tall curl on top that hooks over, and its small neighbour
    ([(530, 196, -0.012), (546, 150, 0.026), (536, 112, 0.044), (510, 90, 0.056), (482, 92, 0.066), (462, 112, 0.072)], 0.0375),
    ([(546, 190, -0.008), (566, 164, 0.028), (582, 142, 0.048), (570, 114, 0.066)], 0.025),
    # tops of the rolls behind
    ([(480, 190, -0.008), (450, 150, 0.024), (412, 142, 0.036), (384, 160, 0.042), (366, 182, 0.044)], 0.036),
    ([(424, 190, -0.006), (380, 192, 0.032), (346, 186, 0.044), (338, 164, 0.048)], 0.035),
    # fringe swept over the brow, tip after tip
    ([(560, 238, 0.006), (560, 272, 0.028), (544, 284, 0.034), (520, 278, 0.054)], 0.024),
    ([(528, 256, 0.006), (506, 288, 0.030), (484, 298, 0.036), (460, 288, 0.058)], 0.026),
    ([(486, 258, 0.006), (456, 292, 0.030), (432, 318, 0.032), (406, 326, 0.044)], 0.028),
    ([(446, 248, 0.006), (420, 284, 0.032), (402, 322, 0.030), (394, 358, 0.018)], 0.029),
    # the round curl over the temple and the hook under it
    ([(420, 214, 0.004), (368, 236, 0.036), (346, 276, 0.044), (362, 312, 0.046), (394, 310, 0.058)], 0.037),
    ([(398, 294, 0.004), (366, 326, 0.030), (330, 342, 0.038), (300, 324, 0.058)], 0.030),
    # in front of the ear
    ([(396, 312, 0.002), (380, 352, 0.022), (378, 390, 0.014), (388, 430, 0.002)], 0.026),
    # back of the head, tips flicked up
    ([(340, 186, -0.004), (296, 204, 0.030), (264, 228, 0.044), (252, 206, 0.054)], 0.034),
    ([(322, 250, -0.004), (276, 280, 0.030), (242, 322, 0.046), (214, 304, 0.056)], 0.037),
    ([(334, 316, -0.002), (286, 336, 0.028), (252, 374, 0.038), (230, 354, 0.050)], 0.033),
    # the loops over his left temple
    ([(548, 204, 0.004), (586, 190, 0.034), (616, 216, 0.046), (620, 262, 0.044), (600, 296, 0.044), (584, 284, 0.056)], 0.0365),
]


def crown(v):
    """Heights of the other man's hair on this one."""
    return body.HAIR_V + (v - body.HAIR_V) * (body.UP / 0.142 if v > body.HAIR_V else 1)


def rows_behind():
    """What the picture hides: few, full curls like commas, rolled up at the tip, no two alike."""
    out, dice = [], np.random.default_rng(41)
    for first, last, count, heights, offs, sweep, width, shade in (
        (-116, -218, 3, (0.112, 0.060, 0.022, 0.030), (-0.016, 0.004, 0.012, 0.034), 14, 0.050, 1),
        (-98, -232, 4, (0.196, 0.136, 0.086, 0.104), (-0.016, 0.014, 0.026, 0.060), 25, 0.052, 0),
        (-82, -236, 5, (0.276, 0.214, 0.160, 0.182), (-0.016, 0.018, 0.034, 0.070), 28, 0.055, 0),
        (-62, -250, 4, (0.326, 0.292, 0.240, 0.262), (-0.018, 0.018, 0.036, 0.064), 30, 0.058, 0),
    ):
        for i, turn in enumerate(np.linspace(first, last, count)):
            lean = -0.70 if i == count - 1 else (1.0, 1.30, -0.70)[i % 3]  # The last one leaves his right ear free.
            turn, lift, k = turn + dice.uniform(-5, 5), dice.uniform(-0.012, 0.012), dice.uniform(0.94, 1.08)
            out.append(([(turn - sweep * lean * q, crown(v) + lift, o * k) for q, v, o in zip((0, 0.55, 1.20, 1.70), heights, offs)], width * k, shade))
    # over his right temple, where the picture only shows shade
    out.append(([(38, 0.282, 0.004), (60, 0.252, 0.036), (84, 0.204, 0.044), (106, 0.196, 0.064)], 0.064, 0))
    # in front of his left ear
    out += [([(-60, 0.225, -0.012), (-68, 0.180, 0.024), (-69, 0.132, 0.022), (-60, 0.088, 0.008)], 0.033, 0), ([(-76, 0.200, -0.012), (-84, 0.160, 0.020), (-86, 0.126, 0.022), (-96, 0.116, 0.044)], 0.033, 0)]
    # the whorl round the crown
    for a, size in ((10, 0.058), (-110, 0.060), (130, 0.060)):
        out.append(([(a, crown(0.331), -0.020), (a - 38, crown(0.330), 0.006), (a - 74, crown(0.314), 0.022), (a - 108, crown(0.306), 0.042)], size, 0))
    return out


body.BEHIND = rows_behind()


def spike(g, row, place, base=body.spike):
    if g.lod == 1 or row is not body.LOCKS[4]:
        base(g, row, place)


def lock(g, path, width, shade, n=5, steps=8, base=body.lock):
    """Curls behind are as round as those of the picture; only the nape under them is plainer."""
    free = max(q[1] for q in path) > body.HAIR_V + body.UP + 0.075  # The tall one stands against the sky.
    base(g, path, width, shade, *((5, 9) if free else (5, 7) if width > 0.0335 and not shade else (4, 6)))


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
    a = np.arange(10) * 2 * np.pi / 10
    g.grid("lining", [trunk_at(a, np.full(10, y), off) for y, off in ((0.641, -0.001), (0.650, -0.022))], body.trunk_weights, out=np.tile([[0.01, 1.4, 0]], (20, 1)))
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

    first = len(g.v)
    done = swapped(g, {"finger": finger})
    base(g)
    done()
    if g.lod == 0:
        for i in range(first, len(g.v)):
            p = np.array(g.v[i])
            wrist = np.array([0.0145, 0.655, 0.297 * np.sign(p[2])])
            if g.part[i] in ("arm", "finger") and p[1] < 0.650:
                g.v[i] = (wrist + (p - wrist) * (1 + 0.08 * float(step(0.650, 0.600, p[1])))).tolist()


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
            q[:, 1] += 0.012 * np.cos(t)
            q[:, 0] -= 0.016 * step(0.25, -0.60, np.cos(t))
        core = np.repeat([[r[1], 0.21 if i < 3 else 0.12, r[2]] for i, r in enumerate(HEM)], n, 0) * mirror
        u, v = np.meshgrid(t, [r[0] for r in HEM])
        v[-1] = 0.0
        g.grid("hem", np.array(rings) * mirror, lambda points: [shin_weights(p, k) for p in points], out=core, local=np.column_stack([u.ravel(), v.ravel()]))
        sock = [(-0.018, 0.232, 0.105, 0.062, 0.070), (-0.012, 0.196, 0.112, 0.066, 0.076), (-0.004, 0.150, 0.130, 0.058, 0.070)]
        g.grid("sock", tube(sock, 5) * mirror, lambda points: [between("shin" + k, "foot" + k, step(0.250, 0.165, p[1])) for p in points])

    g.both(one)


def shoes(g, base=body.shoes):
    first = len(g.v)

    def lace(grid, part, rings, weights, more):
        mids = rings.mean(1, keepdims=True)
        grid(part, mids + (rings - mids) * 0.74, weights, **more)

    done = swapped(g, {"lace": lace})
    base(g)
    done()
    if g.lod:
        return
    for i in range(first, len(g.v)):
        # The heel counter leans in under the trousers.
        if g.part[i] == "upper" and g.v[i][1] > 0.130:
            g.v[i][0] += 0.020 * float(step(J["footR"][0] - 0.050, J["footR"][0] - 0.105, g.v[i][0]) * step(0.130, 0.165, g.v[i][1]))
    # The laces lie on the shoe.
    for i in range(first, len(g.v)):
        if g.part[i] == "lace":
            g.v[i] = (np.array(g.v[i]) - [0.0055, 0.0095, 0]).tolist()

    def one(side):
        # The pull loop stands up from the tongue in front of the trousers.
        at = lambda a, h, w: body.shoe_point(np.array(float(a)), float(h), np.array(float(w)), side)
        spots = [(-0.028, -0.004), (-0.031, 0.018), (-0.021, 0.031), (0.021, 0.031), (0.031, 0.018), (0.028, -0.004)]
        path = np.array([(*at(0.098 - 0.20 * h, 0.204 + h, w), 0.0085, 0.0080) for w, h in spots])
        g.grid("loop", tube(path, 3, up=unit(at(1, 0.2, 0) - at(0, 0, 0))), rigid("foot" + side_of(side)), out=np.repeat(path[:, :3], 3, 0))

    g.both(one)


def hair(g, base=body.hair):
    """The far tiers have no curls to fill the mop, so their cap is as wide as the curls stand."""
    shell = body.shell_at
    # The scalp under the curls clears the temples.
    body.shell_at = lambda turn, k, off=0.0: shell(turn, k, off + (0.006 + 0.004 * step(0.55, 0.85, np.abs(np.sin(turn)))) * (g.lod == 0))
    size, rim = (body.FRONT, body.BACK, body.UP, body.WIDE), body.rim_v
    if g.lod:
        # It also covers the ears, which are not modelled there.
        body.rim_v = lambda turn: np.interp(np.degrees(np.abs((turn + np.pi) % (2 * np.pi) - np.pi)), [0, 45, 62, 80, 110, 135, 180], [0.200, 0.184, 0.140, 0.084, 0.054, 0.012, 0.002])
        body.FRONT, body.BACK, body.UP, body.WIDE = 0.168, 0.170, 0.128, 0.148
    base(g)
    (body.FRONT, body.BACK, body.UP, body.WIDE), body.rim_v = size, rim
    body.shell_at = shell


body.hair, body.shirt, body.sleeve, body.arms, body.legs, body.shoes = hair, shirt, sleeve, arms, legs, shoes


def normals(g, base=body.normals):
    """Only the top of the shoulder shares its light with the sleeve: down in the armpit the two face each other, and a
    raised arm would show a warm smear on the flank."""
    n, f = base(g), g.f
    face = np.cross(g.v[f[:, 1]] - g.v[f[:, 0]], g.v[f[:, 2]] - g.v[f[:, 0]])
    own = np.zeros_like(n)
    for k in range(3):
        np.add.at(own, f[:, k], face)
    # Lifted tips catch the light like the mop under them, not as black thorns.
    lock = g.part == "lock"
    away = unit(to_head(g.v[lock]) - [body.HAIR_U, body.HAIR_V - 0.05, 0])
    n[lock] = unit(n[lock] + 1.0 * (from_head(away) - from_head(np.zeros(3))))
    if g.lod == 0:
        # The inside of the collar takes the sky's light, or it would be a black hole.
        inner = (g.part == "collar") & (g.local[:, 1] < 0.30)
        n[inner] = unit(0.35 * n[inner] + [0.45, 0.85, 0])
    rows = np.isin(g.part, ("shirt", "sleeve"))
    keep = step(0.985, 1.035, g.v[rows, 1])[:, None]
    n[rows] = unit(unit(own[rows]) * (1 - keep) + n[rows] * keep)
    return n


body.normals = normals
twin.ENDS = [7, 5, 3]


def stumps(lod, flesh, base=twin.stumps):
    """Rounder raw ends: the shoulder's lies in the armhole, the elbow's closes the whole sleeve."""
    v, f, rgb, role, n, joint, uv = base(lod, flesh)
    for code, size, out in ((11, 0.86, -0.004), (12, 0.86, -0.004), (13, 1.14, 0.017), (14, 1.14, 0.017)):
        rows = np.flatnonzero(role == -100 - code)
        way = unit(n[rows[-1]])
        mid = v[rows[-1]]
        flat = (v[rows] - mid) - np.outer((v[rows] - mid) @ way, way)
        v[rows] += flat * (size - 1) + way * out
    return v, f, rgb, role, n, joint, uv


twin.stumps = stumps


# ---------------------------------------------------------------- paint
paint.GAIN.update(crest=2.3, band=1.1, lining=0.4, hem=1.05, loop=0.9, tee=0.3)
paint.FAMILY.update(crest="crest", band="band", lining="none", hem="leg", loop="none")
paint.CLOTH = ()  # He alone wears this shirt: it keeps the colour painted here.
paint.THREAD = np.array([0.560, 0.640, 0.620])
paint.FLESH = np.array([0.905, 0.640, 0.480])
ROOTS = [0.190, 0.105, 0.070]
EYE = (body.EYE_V, body.EYE_W)
BLUE, SAFFRON, OLIVE, GOLD = np.array([0.122, 0.390, 0.500]), np.array([0.880, 0.590, 0.080]), np.array([0.285, 0.275, 0.165]), np.array([0.720, 0.590, 0.300])


def knit(p, seed=0):
    """Pique: a small slanting check with a little grain, darker where it sags."""
    slant = p[:, 2] + 0.6 * p[:, 0]
    a, b = np.sin((p[:, 1] + 0.8 * slant) * 2 * np.pi / 0.0100 + 0.5 * noise(p, 40, 42)), np.sin((p[:, 1] - 0.8 * slant) * 2 * np.pi / 0.0100)
    tone = 1 + 0.05 * noise(p, 9, 43 + seed) + 0.09 * noise(p, 170, 45 + seed) + 0.115 * a + 0.085 * b
    return BLUE * tone[:, None] ** np.array([1.5, 1.05, 0.9])


def hair_paint(h, local, kind, normal):
    """Glossy chocolate rolls: one broad light over the belly of each curl, fine even strands, dark where it dives under."""
    c = np.tile([0.235, 0.142, 0.100], (len(h), 1))
    rows = np.flatnonzero(kind == "lock")
    around, t, under = local[rows, 0] % 1, local[rows, 1], local[rows, 0] >= 2
    bend = (around + 0.05 * np.sin(t * 3.0 + 0.6)) * 2 * np.pi
    lane = np.column_stack([np.cos(bend), np.sin(bend), t * 0.10])
    ridge = 0.5 + 0.5 * np.cos(around * 2 * np.pi)
    strand = 0.28 * np.sin(bend * 15 + 2.5 * noise(lane, 2, 14)) + 0.7 * noise(lane, 7, 12)
    tone = 0.66 + 0.36 * step(-0.10, 0.95, ridge) - 0.38 * step(0.22, 0.0, t) - 0.16 * under
    gloss = ridge**1.4 * (np.exp(-(((t - 0.42) / 0.17) ** 2)) + 0.40 * np.exp(-(((t - 0.80) / 0.09) ** 2))) * (1 - 0.5 * under)
    q = np.array([0.222, 0.134, 0.094]) * (tone * (1 + 0.07 * strand))[:, None]
    q += np.array([0.290, 0.205, 0.150]) * (gloss * np.clip(0.62 + 0.30 * strand, 0, 1.2))[:, None]
    c[rows] = q
    # The mop under the curls: tufts of the same light, so that no gap reads as a hole.
    rows = np.flatnonzero(kind != "lock")
    p = h[rows]
    turn = np.arctan2(p[:, 2], p[:, 0] - body.HAIR_U)
    sweep = turn * 3.4 + (p[:, 1] - body.HAIR_V) * 16 + 0.8 * noise(p, 7, 23)
    tuft = 0.5 + 0.5 * np.cos(sweep * 2)
    q = c[rows] * (0.85 + 0.55 * tuft + 0.07 * np.sin(sweep * 26 + 2 * noise(p, 12, 24)))[:, None]
    c[rows] = q + np.array([0.130, 0.080, 0.052]) * (tuft**4)[:, None]
    return np.clip(c, 0, 1)


def dress_paint(where, normal, kind, local, base=paint.dress_paint):
    part = kind.copy()
    out = base(where, normal, kind, local)
    # Bare throat between the points of the collar; near_tier paints it as skin.
    kind[(part == "shirt") & (kind == "tee")] = "neck"
    rows = np.flatnonzero((kind == "lining") | (part == "lining"))
    out[rows] = BLUE * 0.80 * (1 + 0.2 * noise(where[rows], 60, 46))[:, None]
    rows = np.flatnonzero(part == "tee")
    out[rows] = BLUE * 0.95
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
    bone = 1 + 0.25 * np.sin((p[:, 1] / 0.0072 + zig * 1.5) * 2 * np.pi)
    c = OLIVE * (0.40 + 0.60 * np.clip(tone, 0.2, 1.6))[:, None] * (bone + 0.10 * noise(p, 120, 91))[:, None]
    mix(c, GOLD * 0.90, step(1.75, 2.35, tone))
    out[rows] = c
    rows = np.flatnonzero(part == "hem")
    p, turn, y = where[rows], local[rows, 0], local[rows, 1]
    zig = np.abs(((turn * 0.080 / 0.011) % 2) - 1)
    c = OLIVE * (0.94 + 0.25 * np.sin((p[:, 1] / 0.0072 + zig * 1.5) * 2 * np.pi) + 0.12 * noise(p, 120, 91) + 0.22 * noise(p, 16, 52))[:, None]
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
    # No shadow round the eye: it would stay when the lid comes down.
    e = np.hypot((a - EYE[1]) / (body.EYE_RW * 0.95), (v - EYE[0]) / (body.EYE_RV * 1.03))
    if lod == 0:
        # Under the fringe, so that no bright skin shines between two curls.
        mix(c, ROOTS, under_hair(h))
        mix(c, paint.FLESH, front * step(1.09, 1.13, e) * step(1.42, 1.30, e) * step(0.02, -0.004, v - EYE[0]))
    mix(c, [0.900, 0.400, 0.270], front * 0.26 * np.exp(-(((a - 0.074) / 0.024) ** 2) - ((v - 0.068) / 0.018) ** 2))
    return c


LID = np.array([0.880, 0.641, 0.512])  # facialMotion.ts, `own`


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
    SPOT["local"] = local
    # The game closes his eyes and opens his mouth in this skin; his own must be the same or both would sit in discs.
    face = np.flatnonzero((kind == "face") & (np.abs(to_head(where)[:, 2]) < 0.09) & (where[:, 0] > 0.05))
    now = np.median(done[4][face], 0)
    skin = np.isin(kind, paint.SKIN)
    print("  skin", now.round(3))
    for m in (4, 5):
        done[m][skin] = np.clip(done[m][skin] * (LID / now), 0, 1)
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


CLOTHES = ("shirt", "sleeve", "collar", "placket", "crest", "band", "leg", "seat", "hem", "button")
def under_hair(h):
    """Forehead that only shows between two curls; the fringe hangs lower over his left eye."""
    return step(0.192, 0.199, h[:, 1] + 0.024 * step(-0.054, -0.066, h[:, 2]))


SICK = np.array([0.485, 0.600, 0.480])
SPOT = {}  # sheet coordinates of the near tier's texels, for the frayed edges


def howl(h, c):
    """The turned face of his picture: a howling mouth below the nose, blood up to the cheeks, raw sockets under a frown.
    Returns where it keeps its paint."""
    v, w = h[:, 1], h[:, 2]
    a, front = np.abs(w), step(0.03, 0.08, h[:, 0])
    rag = 0.5 * noise(h, 38, 98) + 0.35 * noise(h, 105, 99)
    # Blue-green skin, darker veins from the temples and the jaw.
    vein = np.exp(-((noise(h, 17, 102) / 0.013) ** 2)) * step(0.045, 0.085, a) + 0.7 * np.exp(-((noise(h, 34, 103) / 0.016) ** 2)) * step(0.060, 0.100, a)
    c *= (1 - 0.34 * np.clip(vein, 0, 1) - 0.16 * step(0.10, 0.45, noise(h, 21, 104)))[:, None]
    frown = np.maximum(stroke(a, v, [(0.006, 0.142, 0.0012), (0.010, 0.160, 0.0030), (0.007, 0.178, 0.0010)]), stroke(a, v, [(0.020, 0.176, 0.0010), (0.040, 0.186, 0.0022), (0.062, 0.184, 0.0008)]))
    c *= (1 - 0.45 * front * frown)[:, None]
    # Folds from the nose round the mouth, hollow cheeks, a shaded jaw and lit cheekbones, nose and brow.
    fold = stroke(a, v, [(0.018, 0.092, 0.0016), (0.040, 0.072, 0.0036), (0.052, 0.042, 0.0016)])
    hollow = np.exp(-(((a - 0.082) / 0.020) ** 2) - ((v - 0.048) / 0.024) ** 2)
    c *= (1 - 0.40 * front * fold - 0.34 * hollow - 0.50 * step(0.024, 0.002, v))[:, None]
    lit = np.exp(-(((a - 0.072) / 0.020) ** 2) - ((v - 0.088) / 0.010) ** 2) + np.exp(-((a / 0.010) ** 2) - ((v - 0.104) / 0.018) ** 2)
    c *= (1 + 0.20 * front * np.clip(lit, 0, 1))[:, None]
    mix(c, [0.330, 0.250, 0.330], 0.50 * step(0.30, 0.55, noise(h, 13, 123) + 0.3 * noise(h, 40, 124)) * step(0.045, 0.075, a))
    # Sockets
    e = np.hypot((a - EYE[1]) / 0.037, (v - EYE[0] + 0.003) / 0.037) + 0.35 * rag
    socket = front * step(1.28, 0.86, e)
    mix(c, [0.300, 0.110, 0.140], 0.88 * socket)
    mix(c, [0.130, 0.030, 0.050], 0.90 * front * step(1.0, 0.70, e))
    brow = stroke(a, v, [(0.012, 0.146, 0.0030), (0.030, 0.161, 0.0062), (0.052, 0.171, 0.0058), (0.078, 0.166, 0.0020)])
    mix(c, [0.110, 0.055, 0.045], 0.90 * front * brow)
    # Blood round the mouth, wiped up to the cheeks and run down the chin.
    m = np.hypot(w / 0.060, (v - 0.050) / np.where(v > 0.050, 0.046, 0.050)) + 0.9 * rag
    smear = np.exp(-(((v - 0.074 - 0.35 * (a - 0.05)) / 0.013) ** 2)) * step(0.095, 0.070, a) * step(-0.05, 0.25, rag + 0.15)
    gore = front * np.maximum(step(1.18, 0.86, m), 0.85 * smear)
    mix(c, [0.400, 0.075, 0.070], 0.93 * gore)
    mix(c, [0.220, 0.020, 0.030], 0.70 * gore * step(0.02, 0.40, noise(h, 62, 105) + 0.4 * noise(h, 140, 106)))
    # Lips, throat, tongue. The opening ends under the nose.
    low, high, wide = 0.0135, 0.0725, 0.0415
    mid, half = (low + high) / 2, (high - low) / 2
    y = v + 0.0050 * (w / wide) ** 2 * np.where(v > mid, 1.0, -0.6) + 0.0010 * noise(h, 60, 107)
    o = (np.abs(w) / wide) ** 2.6 + (np.abs(y - mid) / half) ** 2.6
    mix(c, [0.330, 0.050, 0.060], front * step(1.75, 1.45, o))
    mix(c, [0.560, 0.190, 0.180], 0.55 * front * line(o, 1.42, 0.14))
    inside = front * step(1.06, 0.96, o)
    mix(c, [0.055, 0.006, 0.012], inside)
    mix(c, [0.370, 0.070, 0.085], inside * step(1.05, 0.75, np.hypot(w / 0.021, (v - low - 0.013) / 0.014)))
    mix(c, [0.200, 0.028, 0.040], inside * 0.8 * line(w, 0.0, 0.0018) * step(low + 0.024, low + 0.016, v))
    edge = half * np.clip(1 - (np.abs(w) / wide) ** 2.6, 0, 1) ** (1 / 2.6)
    for top, count, long in ((True, 8, 0.0135), (False, 7, 0.0110)):
        pitch = 2 * wide * 0.94 / count
        i = np.floor(w / pitch + (0.5 if count % 2 else 0.0))
        x = w / pitch + (0.5 if count % 2 else 0.0) - i - 0.5
        size = long * (1 + 0.24 * np.sin(i * 12.9 + top)) * (1 - 0.30 * (np.abs(w) / wide) ** 2)
        deep = (edge - np.abs(y - mid)) * np.where((y > mid) == top, 1, 99)
        away = np.maximum(np.abs(x) / 0.46, 0) ** 3 + np.clip(deep / size, 0, 9) ** 3
        tooth = inside * step(1.10, 0.86, away) * (deep > 0)
        shade_ = np.array([0.900, 0.810, 0.610]) * (0.62 + 0.38 * step(0.02, 0.45, deep / size))[:, None] * (1 - 0.16 * np.abs(x) * 2)[:, None]
        c += (shade_ - c) * tooth[:, None]
        mix(c, [0.420, 0.110, 0.115], inside * step(0.26, 0.10, deep / size) * (deep > 0) * 0.85)
    under = under_hair(h)
    mix(c, ROOTS, under)
    return np.maximum.reduce([socket, front * brow, gore, front * step(1.75, 1.45, o), under]) > 0.35


def turned(colour, where, kind, base=paint.turned):
    """After his turned picture: torn hems, a pale back panel, red trim on the collar, a long gash and a hole in the thigh."""
    sick, eyes = base(colour, where, kind)
    keep, alive = np.zeros(len(where), bool), np.zeros(len(where), bool)
    face = np.flatnonzero(kind == "face")
    h = to_head(where[face])
    v, a = h[:, 1], np.abs(h[:, 2])
    # The living eyes, brows and lips stay as they are while the skin round them drains.
    front = h[:, 0] > 0.05
    alive[face] = front & ((np.hypot((a - EYE[1]) / (body.EYE_RW * 1.10), (v - EYE[0]) / (body.EYE_RV * 1.12)) < 1) | (colour[face].max(1) < 0.34))
    c = np.clip(SICK * (0.80 + 0.20 * noise(h, 11, 108))[:, None], 0, 1)
    keep[face] = howl(h, c)
    sick[face], eyes = c, eyes & False
    # Veins and grime on the arms and hands.
    rows = np.flatnonzero(np.isin(kind, ("arm", "finger", "neck", "ear")))
    p = where[rows]
    vein = np.exp(-((noise(p, 15, 109) / 0.014) ** 2)) + 0.6 * np.exp(-((noise(p, 31, 110) / 0.016) ** 2))
    light = colour[rows].mean(1) / np.median(colour[rows].mean(1))
    c = SICK * [0.90, 0.86, 0.90] * np.clip(light, 0.35, 1.12)[:, None] ** 1.35
    c = np.clip(c * (1 - 0.36 * np.clip(vein, 0, 1) - 0.20 * step(0.08, 0.42, noise(p, 19, 111)))[:, None], 0, 1)
    k = kind[rows]
    # Bruises: violet with a yellow rim.
    bruise = noise(p, 11, 121) + 0.35 * noise(p, 34, 122)
    mix(c, [0.620, 0.560, 0.300], 0.50 * step(0.10, 0.26, bruise))
    mix(c, [0.330, 0.250, 0.330], 0.72 * step(0.24, 0.48, bruise))
    # The throat: shade under the jaw and in the collar, two tendons, the hollow between them.
    neck = k == "neck"
    y, z = p[:, 1], p[:, 2]
    tendon = np.exp(-(((np.abs(z) - 0.012 - 0.24 * (y - 1.075)) / 0.0060) ** 2)) * (p[:, 0] > 0.0)
    hollow = np.exp(-((z / 0.008) ** 2)) * (p[:, 0] > 0.0)
    c *= np.where(neck, (0.72 + 0.18 * step(1.070, 1.110, y) - 0.26 * step(1.120, 1.165, y)) * (1 + 0.10 * tendon - 0.14 * hollow) * (1 - 0.16 * step(0.020, 0.055, np.abs(z))), 1)[:, None]
    if len(SPOT.get("local", ())) == len(where):
        # Raw knuckles and dirty nails.
        round_, t = SPOT["local"][rows].T
        top = (k == "finger") * step(-0.1, 0.5, round_)
        for at in (0.10, 0.46):
            mix(c, [0.450, 0.340, 0.280], 0.50 * top * np.exp(-(((t - at) / 0.075) ** 2)))
            c *= (1 - 0.14 * top * line(t, at + 0.09, 0.025))[:, None]
        mix(c, [0.300, 0.270, 0.180], 0.65 * step(0.98, 0.86, np.hypot((t - 0.845) / 0.150, (1 - round_) / 0.50)) * (k == "finger"))
    sick[rows] = c
    # The game's own tint would wash bruises, knuckles and the shaded throat to one even grey.
    keep |= np.isin(kind, ("face", "arm", "finger", "neck", "ear"))
    rows = np.flatnonzero(np.isin(kind, CLOTHES))
    p, k = where[rows], kind[rows]
    trousers = np.isin(k, ("leg", "seat", "hem"))
    c = colour[rows] * [0.98, 0.90, 0.80]
    # The back is bleached and dusty, still blue: a clean pale panel would read as healthy skin.
    back = np.isin(k, ("shirt",)) & (p[:, 0] < 0)
    worn = np.exp(-(((p[:, 1] - 0.935) / 0.105) ** 2) - (p[:, 2] / 0.120) ** 2) * back
    pale = np.array([0.330, 0.430, 0.425]) * (1 + 0.14 * noise(p, 14, 113) + 0.10 * noise(p, 120, 120))[:, None]
    c += (pale - c) * (0.45 * step(0.25, 0.95, worn + 0.45 * noise(p, 16, 112)) * back)[:, None]
    mix(c, [0.330, 0.255, 0.180], 0.40 * step(0.02, 0.36, noise(p, 13, 96) + 0.5 * noise(p, 55, 97)))
    if len(SPOT.get("local", ())) == len(where):
        around, t = SPOT["local"][rows].T
        jag = lambda x: 0.55 * np.abs((x % 1) * 2 - 1) + 0.30 * np.abs(((x * 2.7 + 0.3) % 1) * 2 - 1) + 0.25 * noise(p, 60, 114)
        hole, thread = np.array([0.150, 0.165, 0.130]), np.array([0.560, 0.660, 0.640])
        for part, low, tall, x, tint in (("sleeve", 0.875, 0.085, around * 23, thread), ("band", 6.10, 0.65, around * 23, np.array([0.950, 0.760, 0.330])), ("shirt", -0.6385, 0.016, around * 7, thread), ("hem", -0.168, 0.018, around * 5, np.array([0.420, 0.400, 0.240]))):
            on, at = k == part, t if part in ("sleeve", "band") else -t
            bite = (at - low) / tall + jag(x)
            on = on & (at < low + (0.4 * tall if part in ("sleeve", "band") else 9))
            c += (tint * 0.9 - c) * (on * 0.75 * step(0.10, 0.02, np.abs(bite + 0.10)))[:, None]
            c += (hole - c) * (on * step(-0.03, 0.05, bite))[:, None]
            strand = on * step(-0.9, -0.6, bite) * step(0.75, 0.95, np.sin(x * 9 + 4 * noise(p, 30, 115)))
            c += (tint - c) * (0.75 * strand)[:, None]
        # Red braid along the edge of the collar.
        on = (k == "collar") * step(0.600, 0.620, t) * step(0.79, 0.77, t)
        braid = np.abs(((around * 0.36 / 0.0105) % 1) * 2 - 1)
        red = np.array([0.520, 0.060, 0.065]) * (1 + 0.2 * noise(p, 90, 116))[:, None]
        c += (red - c) * on[:, None]
        mix(c, [0.840, 0.720, 0.600], on * step(0.20, 0.08, np.abs((t - 0.635) / 0.110 - braid)))
    blot = noise(p, 13, 93) + 0.55 * noise(p, 36, 94) + 0.30 * noise(p, 95, 95)
    across = p[:, 2] + 0.55 * (p[:, 1] - 0.93) - 0.004
    wide = 0.030 + 0.020 * step(1.02, 0.85, p[:, 1])
    fibre = noise(np.column_stack([across * 6, p[:, 1] * 0.6, 0 * across]), 26, 117)
    slash = np.exp(-((across / wide) ** 2)) * step(0.725, 0.775, p[:, 1]) * step(1.06, 1.02, p[:, 1]) * (p[:, 0] > 0.0)
    thigh = np.exp(-(((p[:, 1] - 0.548) / 0.070) ** 2) - ((p[:, 2] - 0.098 - 0.25 * (p[:, 1] - 0.56)) / 0.050) ** 2) * (p[:, 0] > 0.0)
    near = np.where(trousers, thigh, slash)
    wet = step(0.38, 0.52, near + 0.75 * fibre * near**0.5 + 0.20 * blot * near**0.5) * (k != "collar")
    wet = np.maximum(wet, 0.80 * step(0.62, 0.70, noise(p, 60, 101) + 0.9 * noise(p, 23, 102) + 0.35 * near) * (k != "collar") * ~back)
    mix(c, [0.500, 0.045, 0.050], 0.92 * wet)
    mix(c, [0.190, 0.012, 0.022], 0.85 * wet * step(0.62, 0.90, near + 0.5 * fibre))
    # The cloth itself is torn along the middle of both.
    tear = np.where(trousers, np.abs(p[:, 2] - 0.100 - 0.75 * (p[:, 1] - 0.575)) / 0.0075, np.abs(across + 0.006 * noise(p, 30, 118)) / 0.0060)
    slit = step(1.1, 0.7, tear + 0.4 * noise(p, 70, 119)) * step(0.62, 0.82, near)
    mix(c, [0.090, 0.006, 0.012], slit)
    mix(c, [0.700, 0.420, 0.350], 0.8 * trousers * slit * step(0.5, 0.8, np.sin(p[:, 1] * 2 * np.pi / 0.0085)))
    sick[rows] = c
    return sick, eyes, keep, alive


def shoe_paint(p, local, kind, normal, base=paint.shoe_paint):
    """Perforated toe, stitched panels, worn edges."""
    c = base(p, local, kind, normal)
    x, z = p[:, 0] - J["footR"][0], p[:, 2] - J["footR"][2] + 0.014
    c0, s0 = np.cos(body.YAW), np.sin(body.YAW)
    a, w, y = x * c0 + z * s0, -x * s0 + z * c0, p[:, 1]
    up = kind == "upper"
    toe = up & (np.abs(w) < 0.036) & (a > 0.140) & (a < 0.186) & (y > 0.085)
    dots = np.hypot(((a / 0.0115) % 1) - 0.5, ((w / 0.0115 + 0.5 * (np.floor(a / 0.0115) % 2)) % 1) - 0.5)
    c *= (1 - 0.62 * toe * step(0.27, 0.17, dots))[:, None]
    # A quarter panel behind the windows and a guard over the toes.
    for shape, on in ((a + 0.082 - 0.35 * (y - 0.10), up & (y > 0.060)), (y - 0.083 - 0.030 * step(0.12, 0.20, a), up & (a > 0.07))):
        d = np.where(on, shape, 1)
        c *= (1 - 0.50 * line(d, 0.0, 0.0022) + 0.10 * line(d, 0.0045, 0.0022))[:, None]
        paint.stitches(c, d + 0.0065, a + w + y, [0.55, 0.48, 0.38], 0.0013)
    return c


def unwrap(b, size, base=paint.unwrap):
    """The front of his left thigh has paint of its own: only the right one is torn."""
    if b.lod == 0:
        mid = b.v[b.f].mean(1)
        b.twin = np.where((b.part[b.f[:, 0]] == "leg") & (mid[:, 1] > 0.50) & (mid[:, 0] > 0), -1, b.twin)
    return base(b, size)


paint.shoe_paint, paint.unwrap = shoe_paint, unwrap
paint.knit, paint.hair_paint, paint.dress_paint, paint.face_paint, paint.near_tier, paint.far_tier, paint.apart, paint.turned = knit, hair_paint, dress_paint, face_paint, near_tier, far_tier, apart, turned

if __name__ == "__main__":
    twin.main()
