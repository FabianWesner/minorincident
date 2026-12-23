"""Body of the infected screamer: the suburban mother's head, claws and lofting tools on the screamer's own rig, with
her own hair, hoodie, torn shorts and high-top shoes.

Bind space: X ahead, Y up, Z to her right. She rests upright, head laid back, arms out and legs apart. paint/view.npz
holds the target picture's camera and how each joint is turned in it: `facing` and `on_mass` take picture points back
to bind space, so hair, fingers and strings are traced. paint.py calls sculpt(lod).
"""

from pathlib import Path
import importlib.util

import numpy as np

HERE = Path(__file__).resolve().parent
_spec = importlib.util.spec_from_file_location("screamer_donor", HERE.parent / "skin.inf.suburban-mom/sculpt.py")
donor = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(donor)
lofts, smooth, oval, spline, tube, ends, rope = donor.lofts, donor.smooth, donor.oval, donor.spline, donor.tube, donor.ends, donor.rope

_view = np.load(HERE / "paint/view.npz")
SCREEN, CAMERA = _view["screen"], _view["eye"]
MOVES = dict(zip(_view["names"].tolist(), _view["moves"]))
# Her shoes stand a little higher in the picture than the pose found for them; only the paint uses this.
PICTURE = dict(MOVES)
for _foot, _by in (("footR", (0.004, 0.022, -0.006)), ("footL", (-0.012, 0.018, 0.010))):
    PICTURE[_foot] = MOVES[_foot] + np.outer(_by, [0, 0, 0, 1])
SIDE = {1: "R", -1: "L"}

DENSITY = {"head": 3.6, "ear": 1.6, "neck": 1.1, "shell": 1.0, "liner": 0.3, "lock": 0.95, "trunk": 1.3, "lining": 0.35, "hood": 1.1, "sack": 1.0, "sleeve": 1.05, "rib": 1.0, "arm": 1.2, "hand": 1.6, "finger": 1.5,
           "seat": 0.8, "short": 1.15, "fray": 1.0, "leg": 1.1, "shoe": 1.35, "sole": 0.9, "tongue": 1.1, "lace": 0.6, "string": 0.8, "chain": 1.2, "stub": 0.4}

# ---------------------------------------------------------------- head: the mother's, narrower and tipped far back

HEAD, TILT = np.array([-0.123, 1.118, 0.019]), 0.39
SCALE, SHIFT = np.array([0.70, 0.585, 0.74]), np.array([0.044, 0.0378, 0.0])  # The mother's head units to metres.


def laid(p):
    """Upright metres from the neck joint to bind space."""
    p = np.asarray(p, float)
    c, s = np.cos(TILT), np.sin(TILT)
    return HEAD + np.stack([c * p[..., 0] - s * p[..., 1], s * p[..., 0] + c * p[..., 1], p[..., 2]], -1)


def raised(p):
    d = np.asarray(p, float) - HEAD
    c, s = np.cos(TILT), np.sin(TILT)
    return np.stack([c * d[..., 0] + s * d[..., 1], c * d[..., 1] - s * d[..., 0], d[..., 2]], -1)


def tipped(p):
    """The mother's upright head space to bind space."""
    return laid(np.asarray(p, float) * SCALE + SHIFT)


def upright(p):
    return (raised(p) - SHIFT) / SCALE


SKULL = donor.SKULL.copy()
# A pointed chin under wide cheekbones.
SKULL[:, 3] *= np.interp(SKULL[:, 0], [0.04, 0.064, 0.10, 0.15, 0.20, 0.26], [0.70, 0.70, 0.79, 0.90, 0.99, 1.02])
MOUTH, EYE = (0.146, 0.052, 0.060), (0.286, 0.070)
donor.HEAD, donor.TILT, donor.SKULL, donor.MOUTH, donor.EYE, donor.tipped, donor.upright = HEAD, TILT, SKULL, MOUTH, EYE, tipped, upright
mouth = donor.mouth


def ray(u, v, part):
    """The picture's line of sight through (u, v), in bind space of a joint."""
    turn = np.linalg.inv(MOVES[part][:, :3])
    d = turn @ np.linalg.inv(SCREEN[:, :3]) @ np.array([u, v, 1.0])
    return turn @ (CAMERA - MOVES[part][:, 3]), d / np.linalg.norm(d)


def facing(u, v, part, anchor, lift=0.0):
    """The picture point on the plane through `anchor` that faces the viewer, `lift` nearer to him."""
    o, d = ray(u, v, part)
    _, axis = ray(*shot(anchor, part), part)
    return o + d * (((np.asarray(anchor) - o) @ axis - lift) / (d @ axis))


def shot(p, part):
    q = MOVES[part][:, :3] @ np.asarray(p, float) + MOVES[part][:, 3]
    c = SCREEN[:, :3] @ q + SCREEN[:, 3]
    return c[:2] / c[2]


def head(g, lod):
    first = len(g.pieces)
    donor.head(g, lod)
    for p in g.pieces[first:]:
        if p["name"] == "ear":
            p["grid"] = p["grid"] + (laid([-0.004, 0.036, 0]) - laid([0, 0, 0]))


# ---------------------------------------------------------------- hair

MASS, WIDE = np.array([0.018, 0.232, 0.0]), np.array([0.158, 0.172, 0.142])  # Ellipsoid round the skull, upright metres.


def mass(turn, rise, lift=0.0):
    turn, rise = np.asarray(turn, float), np.asarray(rise, float)
    c, s = np.cos(turn), np.sin(turn)
    deep = np.where(c > 0, WIDE[0], WIDE[0] * 1.06) + lift
    down = np.where(rise > 0, WIDE[1], WIDE[1] * 1.12) + lift
    return laid(MASS + np.stack([np.cos(rise) * c * deep, np.sin(rise) * down, np.cos(rise) * s * (WIDE[2] + lift)], -1))


def on_mass(u, v, lift=0.0):
    """The picture point on the hair, or beside it where the line of sight misses."""
    o, d = ray(u, v, "head")
    o, d = raised(o) - MASS, raised(o + d) - raised(o)
    w = WIDE + lift
    a, b, c = ((d / w) ** 2).sum(), (o * d / w**2).sum(), ((o / w) ** 2).sum() - 1
    t = (-b - np.sqrt(max(b * b - a * c, 0))) / a
    return laid(MASS + o + d * t)


def hairline(turn):
    a = np.degrees(abs((np.asarray(turn) + np.pi) % (2 * np.pi) - np.pi))
    return np.radians(np.interp(a, [0, 20, 38, 56, 74, 90, 108, 130, 180], [38, 34, 24, 12, 2, -14, -42, -58, -62]))


# Traced: (u, v, lift), root width, tip width in metres. All spring from the parting at (436, 162).
TRACED = [
    # The great sweep across her right eye and out past the ear.
    ([(440, 166, 0.004), (415, 185, 0.016), (392, 220, 0.026), (362, 252, 0.028), (325, 279, 0.026), (285, 284, 0.030), (245, 282, 0.036), (215, 302, 0.040), (211, 326, 0.040), (226, 334, 0.040)], 0.030, 0.004, 5),
    ([(442, 168, 0.004), (436, 192, 0.018), (418, 226, 0.028), (392, 258, 0.034), (352, 280, 0.030), (310, 290, 0.022)], 0.026, 0.008, 5),
    ([(444, 168, 0.006), (446, 195, 0.018), (440, 225, 0.024), (430, 250, 0.028), (416, 268, 0.032)], 0.017, 0.003, 4),
    # Waves over her right side, the ends flicked up.
    ([(434, 160, 0.002), (395, 160, 0.014), (358, 178, 0.018), (334, 202, 0.016), (298, 216, 0.018), (262, 212, 0.030), (241, 196, 0.034), (242, 183, 0.034)], 0.028, 0.004, 5),
    ([(430, 158, 0.002), (385, 146, 0.012), (340, 160, 0.016), (312, 190, 0.012), (282, 206, 0.016), (264, 206, 0.022)], 0.028, 0.008, 4),
    ([(380, 200, 0.004), (345, 222, 0.012), (310, 244, 0.014), (272, 256, 0.022), (238, 256, 0.032), (217, 246, 0.036), (215, 236, 0.036)], 0.026, 0.004, 4),
    ([(424, 154, 0.000), (375, 130, 0.010), (325, 142, 0.010), (290, 172, 0.006), (272, 200, 0.006), (262, 232, 0.012)], 0.030, 0.010, 4),
    # Loops on the crown.
    ([(426, 160, -0.004), (412, 138, 0.004), (398, 112, 0.030), (400, 93, 0.050), (413, 98, 0.052), (417, 120, 0.030)], 0.017, 0.006, 4),
    ([(430, 158, 0.000), (452, 138, 0.012), (478, 129, 0.018), (500, 140, 0.026), (508, 158, 0.030), (503, 172, 0.030)], 0.021, 0.005, 4),
    ([(424, 150, -0.004), (420, 124, 0.010), (430, 106, 0.028), (445, 101, 0.034)], 0.013, 0.003, 3),
    # Her left side: down beside the brow and out over the hood.
    ([(442, 163, 0.004), (478, 172, 0.016), (508, 202, 0.022), (528, 230, 0.026), (550, 244, 0.034), (568, 242, 0.038), (566, 230, 0.038), (557, 226, 0.038)], 0.027, 0.004, 5),
    ([(445, 166, 0.004), (482, 190, 0.018), (504, 228, 0.022), (518, 262, 0.022), (536, 296, 0.024), (546, 322, 0.028), (541, 345, 0.030), (529, 360, 0.030)], 0.026, 0.003, 5),
    ([(462, 178, 0.004), (490, 214, 0.014), (502, 252, 0.014), (510, 282, 0.014), (522, 300, 0.016), (516, 316, 0.018), (508, 324, 0.018)], 0.022, 0.003, 4),
    # Behind her right cheek, down onto the hood.
    ([(330, 262, 0.004), (290, 292, 0.010), (264, 322, 0.016), (264, 350, 0.024), (252, 370, 0.032), (232, 384, 0.036), (230, 402, 0.036), (242, 413, 0.036)], 0.030, 0.004, 5),
    ([(330, 290, 0.000), (302, 312, 0.004), (290, 340, 0.006), (300, 366, 0.010)], 0.028, 0.010, 4),
    ([(350, 300, -0.004), (336, 324, 0.000), (334, 350, 0.000), (346, 372, 0.004)], 0.024, 0.008, 4),
]
# Behind, unseen in the picture: turn and rise of root, belly and end, in degrees, and which way the end curls.
BEHIND = [(118, 52, 128, 0, 122, -46, 1), (146, 60, 140, 8, 156, -50, -1), (172, 62, 180, 4, 170, -56, 1), (200, 60, 208, 6, 216, -48, -1), (226, 56, 226, -4, 236, -52, 1), (252, 50, 250, 2, 246, -44, -1), (276, 40, 274, -4, 270, -34, 1),
          (134, 30, 152, -16, 138, -62, 1), (190, 34, 188, -20, 198, -66, -1), (240, 30, 226, -22, 222, -60, 1)]


def hair(g, lod):
    n = (24, 8, 6)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod == 2 else 0)
    low = hairline(turn)
    behind = smooth(0.35, -0.35, np.cos(turn))
    middle = laid(MASS)
    if lod == 2:
        low = low - np.radians(38) * np.exp(-((np.cos(turn) - 0.1) / 0.55) ** 2)  # Down past the cheeks.
    if lod:
        low = low - np.radians(10) * behind + np.radians(12) * behind * (np.arange(n) % 2)
        rows = [mass(turn, low + (np.pi / 2 - low) * t, 0.022 + 0.030 * behind * (1 - t) + 0.010 * (np.arange(n) % 2)) for t in ((0, 0.36, 0.78) if lod == 1 else (0, 0.62))]
        g.add("shell", ends(np.array([np.repeat([laid([0.0, 0.10, 0])], n, 0), *rows]), False), {"head": 1}, away=middle)
        for k in (0, 10, 13) if lod == 1 else ():
            path, w = np.array([on_mass(*q) for q in TRACED[k][0]]), TRACED[k][1]
            g.add("lock", rope(path[[1, len(path) // 2, -2]], [w * 0.8, w * 1.2, w * 0.4], 3), {"head": 1})
        return
    rows = []
    for t in (0, 0.10, 0.24, 0.40, 0.58, 0.76, 0.92):
        rise = low + (np.pi / 2 - low) * t
        wave = np.cos(8 * turn + 2.2 * np.sin(3 * rise) + 0.6 * np.sin(3 * turn))
        rows.append(mass(turn, rise, (0.003 + 0.010 * wave * (0.4 + 0.6 * behind)) * smooth(1.0, 0.7, t) - 0.012 * (t == 0) * (1 - behind)))
    rows = np.array(rows)
    inner = raised(rows[0]) * [0.55, 1, 0.62] + [0.0, 0.012, 0]
    front = np.cos(turn) > 0.3
    inner[front] = (raised(rows[0]) * [0.88, 1, 0.92] + [0, 0.008, 0])[front]
    g.add("liner", np.array([np.repeat([laid([0.0, 0.17, 0])], n, 0), laid(inner), rows[0]])[:, ::2], {"head": 1}, away=laid([0.0, 0.3, 0]))
    g.add("shell", ends(rows, False), {"head": 1}, away=middle)
    for path, w, tip, sides in TRACED:
        p = np.array([on_mass(*q) for q in path])
        m = min(len(p), 7)
        p = spline(p, m)
        t = np.linspace(0, 1, m)
        # The game draws the eyes on all that hangs before them: the fringe ends above.
        q = raised(p)
        before = (q[:, 0] > 0.07) & (q[:, 2] > -0.090) & (q[:, 2] < 0.100)
        q[before, 1] = np.maximum(q[before, 1], 0.205 + 0.022 + w)
        p = laid(q)
        size = np.interp(t, [0, 0.12, 0.4, 0.75, 1], [w * 0.7, w * 1.15, w * 1.15, w * 0.72, tip])
        g.add("lock", rope(p, size, sides, flat=0.55, start=p[1] - middle), {"head": 1})
    for i, (a0, r0, a1, r1, a2, r2, flick) in enumerate(BEHIND):
        a, r = np.radians([a0, (a0 + a1) / 2, a1, a2]), np.radians([r0, (r0 + r1) / 2, r1, r2])
        p = mass(a, r, np.array([0.0, 0.016, 0.020, 0.020 + 0.006 * (i % 3)]))
        out = p[-1] - middle
        out[1] = 0
        out /= np.linalg.norm(out)
        side = np.array([-out[2], 0, out[0]]) * flick
        p = np.array([*p, p[-1] + out * 0.030 + side * 0.022 + [0, -0.014, 0], p[-1] + out * 0.040 + side * 0.030 + [0, 0.012, 0]])
        p = spline(p, 5)
        g.add("lock", rope(p, 0.037 * np.array([0.8, 1.15, 1.12, 0.75, 0.12]), 4, flat=0.5, start=p[2] - middle), {"head": 1})


# ---------------------------------------------------------------- hoodie

AXIS = np.array([  # x, y, z, half width, half depth: hem to neck, leaning back
    (0.050, 0.692, 0, 0.146, 0.100), (0.050, 0.724, 0, 0.158, 0.108), (0.050, 0.752, 0, 0.166, 0.114), (0.046, 0.800, 0, 0.155, 0.109), (0.032, 0.850, 0, 0.138, 0.101), (0.008, 0.900, 0, 0.136, 0.100),
    (-0.022, 0.955, 0, 0.142, 0.101), (-0.050, 1.005, 0, 0.146, 0.096), (-0.072, 1.050, 0, 0.128, 0.084), (-0.088, 1.086, 0, 0.096, 0.070), (-0.096, 1.105, 0, 0.074, 0.060),
])
_fine = spline(AXIS, 81)
_round = 72
_trunk = tube(_fine, _round, (0, 0, -1.0), power=2.25)
AHEAD = int(np.argmax(_trunk[20, :, 0]))
_way = 1 if _trunk[20, (AHEAD + 9) % _round, 2] > 0 else -1


def trunk(turn, y, off=0.0):
    """Hoodie surface: turn 0 ahead, positive to her right, at the height y of its axis."""
    turn, y = np.broadcast_arrays(np.asarray(turn, float), np.asarray(y, float))
    k = (AHEAD + _way * turn / (2 * np.pi) * _round) % _round
    i = np.clip(np.interp(y, _fine[:, 1], np.arange(81)), 0, 79.999)
    a, b, u, v = k.astype(int) % _round, i.astype(int), (k - np.floor(k))[..., None], (i - np.floor(i))[..., None]
    p = (_trunk[b, a] * (1 - u) + _trunk[b, (a + 1) % _round] * u) * (1 - v) + (_trunk[b + 1, a] * (1 - u) + _trunk[b + 1, (a + 1) % _round] * u) * v
    middle = np.stack([np.interp(i, np.arange(81), _fine[:, m]) for m in range(3)], -1)
    out = p - middle
    out /= np.maximum(np.linalg.norm(out, axis=-1, keepdims=True), 1e-9)
    # The pouch hangs full.
    pouch = 0.016 * np.exp(-((turn / 0.75) ** 4) - ((y - 0.785) / 0.045) ** 2)
    return p + out * (np.asarray(off) + pouch)[..., None]


def torso_weights(p):
    c = smooth(0.70, 0.86, p[..., 1])
    ride = 0.35 * smooth(0.78, 0.69, p[..., 1])
    right = smooth(-0.09, 0.09, p[..., 2])
    return {"torso": c * (1 - ride), "hip": (1 - c) * (1 - ride), "legR": ride * right, "legL": ride * (1 - right)}


def hoodie(g, lod):
    n = (22, 8, 6)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod == 2 else 0)
    if lod:
        ys = (0.692, 0.76, 0.90, 1.09) if lod == 1 else (0.692, 0.86, 1.10)
        grid = ends(np.array([trunk(turn, y, 0.006) for y in ys]), False, True)
        g.add("trunk", grid, torso_weights(grid))
        hood(g, lod)
        return
    rows = []
    # A ribbed band drawn in at the hips, the cloth bagging over it.
    for y, off in ((0.690, -0.010), (0.700, 0.004), (0.722, 0.003), (0.734, 0.018), (0.762, 0.014), (0.805, 0.004), (0.870, 0.003), (0.945, 0.002), (0.995, 0.002), (1.040, 0), (1.080, 0)):
        fold = 0.006 * np.sin(5 * turn + 30 * y) + 0.004 * np.sin(8 * turn - 40 * y + 1)
        rows.append(trunk(turn, y, off + fold * smooth(0.725, 0.75, y) * smooth(1.05, 0.98, y)))
    rows = np.array(rows)
    g.add("trunk", rows, torso_weights(rows))
    inner = np.array([rows[0], trunk(turn, 0.735, -0.020)])[:, ::2]
    g.add("lining", inner, torso_weights(inner), inside=True)
    hood(g, lod)
    strings(g)


# The hood's rim round the neck by angle (0 ahead): x, y, half width at that angle.
RIM = np.array([(0, -0.004, 1.058, 0.0), (20, -0.016, 1.084, 0.036), (45, -0.040, 1.132, 0.076), (75, -0.082, 1.172, 0.104), (105, -0.132, 1.194, 0.114), (140, -0.188, 1.196, 0.086), (180, -0.216, 1.188, 0.0)])


def rim(a):
    k = np.degrees(abs((a + np.pi) % (2 * np.pi) - np.pi))
    x, y, z = (np.interp(k, RIM[:, 0], RIM[:, j]) for j in (1, 2, 3))
    out = np.stack([np.interp(k, [0, 40, 90, 140, 180], [0.75, 0.55, -0.05, -0.75, -1.0]), np.zeros_like(k), np.sin(a)], -1)
    return np.stack([x, y, z * np.sign(np.sin(a))], -1), out / np.linalg.norm(out, axis=-1, keepdims=True), k


def hood(g, lod):
    """The hood lies round her neck in two thick rolls and hangs as a sack behind."""
    n = (20, 7, 6)[lod]
    a = np.arange(n) * 2 * np.pi / n
    edge, out, k = rim(a)
    thick = np.interp(k, [0, 25, 70, 180], [0.45, 0.8, 1.0, 0.85])[:, None]
    up = np.array([0, 1.0, 0])
    # out from the rim and up, in metres, for a full roll
    profile = [(0.004, -0.060), (0.000, -0.012), (0.013, 0.010), (0.036, 0.005), (0.050, -0.022), (0.053, -0.036), (0.074, -0.032), (0.094, -0.058), (0.090, -0.105)]
    if lod:
        profile = [profile[k] for k in ((0, 2, 8) if lod == 1 else (2, 8))]
    grid = np.array([edge + out * u * thick + up * v * thick for u, v in profile])
    if lod == 0:
        # Its lining runs down to the neck: nobody looks in behind it.
        grid = np.array([np.column_stack([-0.086 + 0.040 * np.cos(a), np.full(n, 1.062), 0.040 * np.sin(a)]), *grid])
        profile = [(0, 0), *profile]
    if lod == 0:
        grid[3:9] += (0.0035 * np.sin(5 * a + np.arange(6)[:, None] * 1.4))[:, :, None] * out
    share = smooth(0.02, 0.09, np.array([p[0] for p in profile]))[:, None] * np.ones(n)
    g.add("hood", grid, {"torso": 1}, away=[-0.095, 1.10, 0] if lod == 2 else None)
    if lod == 2:
        return
    m = (10, 4)[lod]
    c, s = oval(m, 2.2)
    rows = [(-0.222, 1.150, 0.070, 0.124), (-0.214, 1.095, 0.084, 0.142), (-0.196, 1.030, 0.076, 0.132), (-0.178, 0.975, 0.062, 0.108), (-0.160, 0.930, 0.040, 0.070)]
    rows = rows if not lod else [rows[0], rows[4]]
    g.add("sack", ends(np.array([np.column_stack([x + c * d, np.full(m, y) + 0.02 * c, s * w]) for x, y, d, w in rows])), {"torso": 1})


def strings(g):
    """Two cords from the hood with metal tips, and the thin chain between its edges."""
    for path in ([(404, 432), (425, 480), (448, 545), (466, 600), (476, 640)], [(492, 424), (510, 470), (528, 530), (541, 585), (549, 638)]):
        p = np.array([on_trunk(*q, 0.012) for q in path])
        g.add("string", rope(p, [0.0070, 0.0066, 0.0066, 0.0066, 0.0068], 4), {"torso": 1})
    p = np.array([on_trunk(*q, lift) for *q, lift in ((398, 430, 0.020), (415, 434, 0.022), (440, 431, 0.022), (460, 422, 0.022), (476, 411, 0.022))])
    g.add("chain", rope(p, [0.0050] * 5, 3), {"torso": 1})


def on_trunk(u, v, lift):
    """The picture point on the front of the hoodie."""
    o, d = ray(u, v, "torso")
    a, y = np.meshgrid(np.linspace(-1.5, 1.5, 121), np.linspace(0.72, 1.10, 96))
    p = trunk(a, y, lift)
    q = p - o
    miss = np.linalg.norm(q - (q @ d)[..., None] * d, axis=-1)
    return p[np.unravel_index(np.argmin(miss), miss.shape)]


# ---------------------------------------------------------------- sleeves, arms, claws

SHOULDER = {s: np.array([-0.040, 1.030, 0.150 * s]) for s in (1, -1)}
CUFF = {s: np.array([0.020, 0.874, 0.446 * s]) for s in (1, -1)}
SLEEVE = np.array([  # x, y, z, half width, half depth
    (-0.066, 1.045, 0.080, 0.072, 0.070), (-0.062, 1.026, 0.125, 0.094, 0.090), (-0.054, 0.992, 0.175, 0.101, 0.099), (-0.045, 0.962, 0.225, 0.096, 0.096), (-0.036, 0.941, 0.275, 0.088, 0.087), (-0.028, 0.930, 0.306, 0.081, 0.080),
    (-0.020, 0.923, 0.326, 0.088, 0.086), (-0.012, 0.915, 0.344, 0.074, 0.073), (-0.006, 0.909, 0.360, 0.083, 0.081), (0.000, 0.902, 0.378, 0.070, 0.069), (0.005, 0.896, 0.392, 0.075, 0.073), (0.010, 0.889, 0.410, 0.050, 0.050),
])
RIB = np.array([(0.006, 0.895, 0.396, 0.060, 0.060), (0.013, 0.884, 0.421, 0.047, 0.047), (0.021, 0.872, 0.450, 0.043, 0.043), (0.017, 0.878, 0.436, 0.031, 0.031)])
# Fingers in the picture: knuckle, middle joint, tip with their lift to the viewer, radius.
FINGERS = {
    1: [((166, 630, -0.004), (154, 609, 0.004), (146, 638, 0.040), 0.0125), ((146, 636, -0.006), (131, 619, 0.004), (124, 645, 0.040), 0.0125), ((136, 650, -0.006), (112, 636, 0.004), (122, 669, 0.036), 0.0120),
        ((136, 666, -0.004), (108, 668, 0.006), (138, 697, 0.028), 0.0110), ((188, 652, 0.004), (221, 658, 0.022), (199, 667, 0.050), 0.0135)],
    -1: [((918, 460, 0.006), (946, 466, 0.014), (966, 488, 0.024), 0.0120), ((925, 455, -0.004), (962, 452, 0.002), (985, 484, 0.016), 0.0120), ((928, 456, -0.016), (972, 446, -0.012), (998, 480, 0.002), 0.0115),
         ((924, 464, -0.026), (962, 462, -0.024), (982, 498, -0.008), 0.0105), ((890, 492, 0.014), (896, 508, 0.030), (906, 514, 0.040), 0.0130)],
}
PALM = {1: ((196, 652, -0.002), (166, 652, -0.004), (146, 648, -0.004)), -1: ((880, 488, 0.0), (904, 474, -0.002), (924, 461, -0.006))}
WRIST = {s: np.array([0.062, 0.798, 0.545 * s]) for s in (1, -1)}


def _mirrored():
    """Her right hand points at the viewer: how far it reaches is taken from the left one."""
    want = facing(*PALM[-1][0][:2], "foreArmL", WRIST[-1]) * [1, 1, -1]
    o, d = ray(*PALM[1][0][:2], "foreArmR")
    return o + d * ((want - o) @ d)


def claw(s, q):
    return facing(q[0], q[1], "foreArm" + SIDE[s], WRIST[s], q[2])


WRIST[1] = _mirrored()


def forearm(s, f, w=0.0):
    """Bind place of the point a share f down the bare forearm, straight in the picture; w of it on the hand's joint."""
    at = lambda m, p: m[:, :3] @ p + m[:, 3]
    upper, lower = (np.asarray(MOVES[name + SIDE[s]], float) for name in ("arm", "foreArm"))
    goal = at(upper, CUFF[s]) * (1 - f) + at(lower, claw(s, PALM[s][0])) * f
    m = upper * (1 - w) + lower * w
    return np.linalg.solve(m[:, :3], goal - m[:, 3])


def arm(g, s, lod):
    side, flip = SIDE[s], np.array([1, 1, s, 1, 1])
    rows = SLEEVE * flip
    pull = smooth(0.06, 0.22, SLEEVE[:, 2])
    n = (10, 5, 4)[lod]
    if lod:
        keep = [0, 4, 10] if lod == 1 else [1, 8]
        rows, pull = rows[keep], pull[keep]
        rows[-1, 3:] *= 0.86
    grid = tube(rows, n, (1.0, 0, 0), np.pi / n if lod else 0)
    if lod:
        grid, pull = ends(grid, False), np.r_[pull, 1]
    else:
        t = np.arange(n) * 2 * np.pi / n
        for i in range(1, len(grid) - 1):
            grid[i] += (grid[i] - grid[i].mean(0)) * (0.030 * np.sin(3 * t + 1.6 * i + s) + 0.022 * np.sin(5 * t - i))[:, None]
            # The pushed-up folds lie aslant.
            grid[i] += np.outer(0.010 * np.sin(t + 0.7 * i) * (i > 4), [0.1, -0.35, 0.9 * s])
    g.add("sleeve", grid, {"torso": 1 - pull, "arm" + side: pull})
    if not lod:
        g.add("rib", tube(RIB * flip, n, (1.0, 0, 0)), {"arm" + side: 1})
    path = [(CUFF[s] * 1.4 - forearm(s, 0.4) * 0.4, 0.030), (CUFF[s], 0.031), (forearm(s, 0.30), 0.030), (forearm(s, 0.60, 0.4), 0.0275), (forearm(s, 0.85, 0.9), 0.026), (forearm(s, 1.05, 1), 0.028)]
    fore = np.array([0, 0, 0.05, 0.4, 0.9, 1.0])
    rows = np.array([(*p, r, r * 0.94) for p, r in path])
    index, small = claw(s, FINGERS[s][0][0]), claw(s, FINGERS[s][3][0])
    across = index - small
    if lod:
        keep = [0, 5]
        rows, fore = rows[keep], fore[keep]
        rows[:, 3:] *= 1.15
        rows[0, :3] = SLEEVE[8, :3] * [1, 1, s]  # Up into the sleeve.
        if lod == 2:
            rows[-1] = (*claw(s, PALM[s][2]), 0.036, 0.024)
    grid = tube(rows, (8, 4, 3)[lod], across, np.pi / 4)
    g.add("arm", ends(grid, True, False) if not lod else grid, {"arm" + side: np.r_[1, 1 - fore] if not lod else 1 - fore, "foreArm" + side: np.r_[0, fore] if not lod else fore})
    hand(g, s, lod, across)


def hand(g, s, lod, across):
    joint = {"foreArm" + SIDE[s]: 1}
    root, middle, top = (claw(s, q) for q in PALM[s])
    if lod:
        if lod == 1:
            g.add("hand", ends(tube([(*root, 0.028, 0.024), (*top, 0.040, 0.020)], 4, across, np.pi / 4), False), joint)
        for k in range(5) if lod == 1 else (1, 4):
            a, b, c, r = FINGERS[s][k]
            a, b, c = (claw(s, q) for q in (a, b, c))
            foot = a * 1.1 - b * 0.1 if lod == 1 else a * 0.4 + top * 0.6
            ring = tube([(*foot, 1, 1), (*b, 1, 1)], 3, across)[0]
            at = ring.mean(0)
            g.add("finger", np.array([at + (ring - at) * r * (1.7 if lod == 1 else 2.8), np.repeat([b * 0.4 + c * 0.6 + (b - a) * 0.2], 3, 0)]), joint)
        return
    wide = np.linalg.norm(across) / 2
    rows = [(*(root * 1.5 - middle * 0.5), 0.0265, 0.025), (*root, 0.029, 0.024), (*middle, wide * 1.10, 0.022), (*(middle * 0.35 + top * 0.65), wide * 1.24, 0.0185), (*(top * 1.12 - middle * 0.12), wide * 1.16, 0.013)]
    g.add("hand", ends(tube(rows, 8, across, power=2.3), False), joint)
    for a, b, c, r in FINGERS[s]:
        a, b, c = (claw(s, q) for q in (a, b, c))
        path = spline([a, b, c], 5)
        grid = rope(path, r * np.array([1.05, 1.0, 1.05, 0.98, 0.80]), 5, last=False, start=across)
        end = grid[-1].mean(0)
        on = end - grid[-2].mean(0)
        g.add("finger", np.array([*grid, np.repeat([end + on / np.linalg.norm(on) * r * 0.75], 5, 0)]), joint)


# ---------------------------------------------------------------- shorts, bare legs

LEG = np.array([  # x, y, z, half depth, half width
    (0.006, 0.650, 0.088, 0.090, 0.084), (0.002, 0.590, 0.112, 0.083, 0.079), (-0.004, 0.530, 0.140, 0.075, 0.070), (-0.008, 0.470, 0.168, 0.065, 0.061), (-0.004, 0.415, 0.195, 0.057, 0.054), (0.003, 0.370, 0.217, 0.054, 0.051),
    (0.002, 0.330, 0.240, 0.050, 0.047), (-0.010, 0.290, 0.266, 0.049, 0.045), (-0.020, 0.250, 0.294, 0.044, 0.041), (-0.026, 0.205, 0.322, 0.036, 0.034), (-0.022, 0.160, 0.340, 0.034, 0.032),
])
SHORT = np.array([(0.016, 0.700, 0.070, 0.100, 0.088), (0.010, 0.650, 0.088, 0.101, 0.091), (0.007, 0.628, 0.097, 0.103, 0.093), (0.006, 0.604, 0.109, 0.107, 0.097)])


def leg(g, s, lod):
    side, flip = SIDE[s], np.array([1, 1, s, 1, 1])
    y = LEG[:, 1]
    hip, low, foot = 0.6 * smooth(0.54, 0.66, y), smooth(0.420, 0.285, y), smooth(0.25, 0.18, y)
    rows = LEG * flip
    if lod:
        keep = [0, 5, 10]
        rows, hip, low, foot = rows[keep], hip[keep], low[keep], foot[keep]
        rows[:, 3:] *= 1.1
    n = (9, 5, 4)[lod]
    grid = tube(rows, n, (1.0, 0, 0), np.pi / n if lod else 0)
    if not lod:
        # Knee cap and calf.
        t = grid - grid.mean(1, keepdims=True)
        grid += t * (0.10 * np.exp(-(((y - 0.355) / 0.028) ** 2))[:, None] * smooth(0.02, 0.045, t[:, :, 0]) + 0.10 * np.exp(-(((y - 0.285) / 0.04) ** 2))[:, None] * smooth(-0.015, -0.04, t[:, :, 0]))[:, :, None]
    keep_low = low * (1 - foot)
    g.add("leg", grid, {"hip": hip, "leg" + side: (1 - hip) * (1 - low), "shin" + side: keep_low, "foot" + side: low * foot})
    n = (16, 5, 4)[lod]
    rows = SHORT * flip
    ride = np.array([0.62, 0.35, 0.18, 0.10])
    if lod:
        keep = [0, 3]
        rows, ride = rows[keep], ride[keep]
    grid = tube(rows, n, (1.0, 0, 0), np.pi / n if lod else 0, power=2.2)
    a = np.arange(n) * 2 * np.pi / n
    weigh = lambda r: {"hip": r, "leg" + side: 1 - r}
    if not lod:
        # Cut off short: higher outside, the cloth standing off the leg.
        outward = (grid[-1, :, 2] - rows[-1, 2]) * s
        grid[-1, :, 1] += 0.13 * outward + 0.006 * np.sin(3 * a + s)
        grid[-1] += (grid[-1] - grid[-1].mean(0)) * (0.05 * np.sin(4 * a))[:, None]
    g.add("short", grid, weigh(ride))
    if not lod:
        inner = np.array([grid[-1], rows[1, :3] + (grid[1] - rows[1, :3]) * 0.86])[:, ::2]
        g.add("lining", inner, weigh(ride[[3, 1]]), inside=True)
        m = 24
        b = np.arange(m) * 2 * np.pi / m
        at = lambda ring: np.array([np.interp(b, np.r_[a, 2 * np.pi], np.r_[ring[:, k], ring[0, k]]) for k in range(3)]).T
        hem, over = at(grid[-1]), at(grid[-2])
        down = (hem - over) / np.linalg.norm(hem - over, axis=1)[:, None]
        away = hem - hem.mean(0)
        away /= np.linalg.norm(away, axis=1)[:, None]
        drop = np.where(np.arange(m) % 2, 0.017 + 0.009 * np.sin(np.arange(m) * 2.3 + s), 0.004 + 0.003 * np.sin(np.arange(m) * 1.7))
        fringe = np.array([hem - down * 0.010 + away * 0.004, hem + away * 0.007, hem + down * drop[:, None] + away * 0.006])
        g.add("fray", fringe, weigh(np.array([0.10, 0.10, 0.10])), away=hem.mean(0))
    shoe(g, s, lod)


def seat(g, lod):
    if lod:
        ring = lambda y, x, d, w: np.array([[x + d, y, w], [x - d, y, w], [x - d, y, -w], [x + d, y, -w]])
        g.add("seat", np.array([ring(0.560, 0.010, 0.03, 0.02), ring(0.720, 0.040, 0.085, 0.120)]), {"hip": 1})
        return
    a = np.arange(12) * 2 * np.pi / 12
    c, s = np.cos(a), np.sin(a)
    rows = [(0.008, 0.556, 0.040, 0.030), (0.010, 0.590, 0.092, 0.080), (0.014, 0.640, 0.108, 0.140), (0.026, 0.690, 0.106, 0.148), (0.040, 0.735, 0.092, 0.140)]
    g.add("seat", ends(np.array([np.column_stack([x + c * d, np.full(12, y), s * w]) for x, y, d, w in rows]), True, False), {"hip": 1})


# ---------------------------------------------------------------- high-top shoes

FOOT, SPLAY = {s: np.array([0.0, 0.0, 0.354 * s]) for s in (1, -1)}, {1: 0.13, -1: -0.13}
ROUND = {"shoe": 14, "sole": 12}


def shoe(g, s, lod):
    side, a = SIDE[s], SPLAY[s]
    ahead, across = np.array([np.cos(a), 0, np.sin(a)]), np.array([-np.sin(a), 0, np.cos(a)])

    def ring(n, y, back, toe, half, lift=0.0, start=0.0, heel=0.0, inward=0.0):
        c, z = oval(n, 2.5, start)
        along = (toe + back) / 2 + c * (toe - back) / 2
        width = half * (0.86 + 0.22 * smooth(-0.04, 0.10, along))
        q = FOOT[s] + np.multiply.outer(along, ahead) + np.multiply.outer(z * width - inward * s, across)
        q[:, 1] = y + lift * smooth(-0.1, 1, c) + heel * smooth(-0.3, -1, c)
        return q

    joint = {"foot" + side: 1}
    if lod:
        n = 5 if lod == 1 else 4
        k = np.pi / n
        rows = [ring(n, 0, -0.112, 0.190, 0.080, start=k), ring(n, 0.105, -0.112, 0.180, 0.076, start=k), ring(n, 0.235, -0.110, 0.045, 0.060, start=k, heel=0.03, inward=0.010)]
        g.add("shoe", ends(np.array(rows if lod == 1 else [rows[0], ring(n, 0.20, -0.112, 0.095, 0.066, start=k, inward=0.012)]), True, lod == 1), joint)
        return
    n = 12
    sole = [ring(n, 0.0, -0.102, 0.170, 0.066, 0.008), ring(n, 0.014, -0.110, 0.184, 0.075, 0.004), ring(n, 0.046, -0.112, 0.186, 0.077, 0.002), ring(n, 0.052, -0.104, 0.176, 0.070, 0.002)]
    g.add("sole", ends(np.array(sole), True, False), joint)
    n = 14
    upper = [
        ring(n, 0.044, -0.104, 0.174, 0.070), ring(n, 0.078, -0.107, 0.178, 0.073, 0.006), ring(n, 0.108, -0.105, 0.164, 0.071, 0.014), ring(n, 0.134, -0.101, 0.124, 0.064, 0.020, inward=0.003), ring(n, 0.162, -0.097, 0.086, 0.056, 0.022, inward=0.008),
        ring(n, 0.194, -0.096, 0.060, 0.053, 0.018, inward=0.008), ring(n, 0.222, -0.100, 0.046, 0.056, 0.012, heel=0.018, inward=0.010), ring(n, 0.236, -0.106, 0.042, 0.059, 0.010, heel=0.034, inward=0.010),
        ring(n, 0.234, -0.092, 0.030, 0.047, 0.008, heel=0.028, inward=0.010), ring(n, 0.195, -0.076, 0.022, 0.040, inward=0.010),
    ]
    g.add("shoe", np.array(upper), joint)
    top = lambda y, z, off=0.0: FOOT[s] + ahead * (np.interp(y, [0.12, 0.150, 0.18, 0.21, 0.27], [0.150, 0.106, 0.076, 0.058, 0.050]) + off) + across * (z - s * np.interp(y, [0.13, 0.23], [0.002, 0.010])) + np.array([0, y, 0])
    u, v = oval(6, 2.6)
    rings = [top(y, 0, off) + np.multiply.outer(u * w, across) + np.multiply.outer(v * d, ahead * 0.8 + [0, 0.6, 0]) for y, w, d, off in ((0.180, 0.030, 0.014, 0.004), (0.232, 0.036, 0.015, 0.002), (0.268, 0.030, 0.010, 0.006))]
    g.add("tongue", ends(np.array(rings)), joint)
    # Laces cross the instep and end in a bow.
    for i, y in enumerate((0.158, 0.192)):
        for k in (-1, 1):
            g.add("lace", rope([top(y + 0.006, -0.031 * k, 0.006), top(y + 0.016, 0, 0.018 + 0.002 * k), top(y + 0.024, 0.031 * k, 0.006)], [0.0055] * 3, 3), joint)
    c = top(0.226, 0.0, 0.022)
    for k in (-1, 1):
        at = lambda z, y, x: c + across * z * k + [0, y, 0] + ahead * x
        g.add("lace", rope([at(0, 0, 0), at(0.022, 0.010, 0.010), at(0.042, -0.002, 0.014), at(0.026, -0.016, 0.014), at(0.004, -0.004, 0.006)], [0.006] * 5, 3), joint)
        g.add("lace", rope([at(0.002, -0.002, 0.006), at(0.016, -0.026, 0.022), at(0.026, -0.050, 0.036)], [0.0055, 0.005, 0.0045], 3), joint)


# ---------------------------------------------------------------- inside


def neck(g, lod):
    n = (10, 4, 3)[lod]
    c, s = oval(n)
    rows = [(-0.070, 1.030, 0.075, 0.085), (-0.082, 1.070, 0.058, 0.062), (-0.092, 1.105, 0.046, 0.046), (-0.105, 1.145, 0.042, 0.041), (-0.122, 1.185, 0.045, 0.044), (-0.136, 1.215, 0.050, 0.050)]
    up = np.array([0, 0.03, 0.25, 0.65, 0.95, 1])
    if lod:
        rows, up = [rows[1], rows[-1]], up[[1, -1]]
    g.add("neck", np.array([np.column_stack([x + c * a, np.full(n, y) + 0.3 * c * a, HEAD[2] * smooth(1.08, 1.16, y) + s * b]) for x, y, a, b in rows]), {"torso": 1 - up, "head": up})


def cuts():
    """Raw ends of what is cut: middle, direction, radius."""
    out = {"head": ((-0.094, 1.112, 0.004), (-0.3, 1, 0), 0.037)}
    for s in (-1, 1):
        k = SIDE[s]
        out["arm" + k] = (np.array([-0.044, 0.995, 0.150 * s]), np.array([0.05, -0.25, 1.0 * s]), 0.052)
        out["foreArm" + k] = (forearm(s, 0.60, 0.4), claw(s, PALM[s][0]) - CUFF[s], 0.0265)
        out["leg" + k] = (np.array([0.004, 0.612, 0.118 * s]), np.array([0, -0.9, 0.42 * s]), 0.074)
        out["shin" + k] = (np.array([0.003, 0.372, 0.217 * s]), np.array([0.05, -0.88, 0.44 * s]), 0.043)
    return out


def stubs(g, lod):
    joints = {"head": {"torso": 1}}
    for s in (-1, 1):
        k = SIDE[s]
        joints.update({"foreArm" + k: {"arm" + k: 0.6, "foreArm" + k: 0.4}, "shin" + k: {"leg" + k: 0.62, "shin" + k: 0.38}})  # As the limb round it.
    for name, (at, way, r) in cuts().items():
        if name not in joints or lod == 2 or lod and name.startswith("foreArm"):
            continue  # build.py caps whole limbs.
        way = np.array(way, float) / np.linalg.norm(way)
        n = 7 if not lod else 4 if lod == 1 else 3
        r *= 0.88 if lod == 0 else 0.7
        ring = tube([(*at, r, r), (*(np.array(at) + way), r, r)], n, np.cross(way, [0.3, 0.2, 1.0]))[0]
        if not lod:
            ring += (ring - ring.mean(0)) * (0.10 * np.sin(np.arange(n) * 2.3 + 1))[:, None]
        g.add("stub", np.array([ring, np.repeat([at + way * 0.014], n, 0)]), joints[name], away=np.array(at) - way)


def sculpt(lod, raw=False):
    lofts.DENSITY = dict(DENSITY)
    if lod:
        lofts.DENSITY.update(head=4.4 if lod == 1 else 5.0, shoe=1.4)
    g = lofts.Body()
    head(g, lod)
    hair(g, lod)
    neck(g, lod)
    hoodie(g, lod)
    seat(g, lod)
    for s in (-1, 1):
        arm(g, s, lod)
        leg(g, s, lod)
    stubs(g, lod)
    return g if raw else lofts.assemble(g)
