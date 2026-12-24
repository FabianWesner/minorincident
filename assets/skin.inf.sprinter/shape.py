"""Infected sprinter on the jogger's body: the tables and pieces in which he differs from her.

Importing this module changes the jogger's `sculpt` module in place (assets/skin.inf.jogger/sculpt.py): her face, teeth,
ears, hands, shorts and raw ends stay hers. Trunk, arms, legs, shoes, cap and hair are his own. Same frame and rig.
"""

from pathlib import Path
import sys

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "skin.inf.jogger"))
import sculpt as body  # noqa: E402
from sculpt import between, leg_rows, place, raw_end, rigid, side_of, spline, spow, step, trunk_at, trunk_weights, tube, wound  # noqa: E402

# ---------------------------------------------------------------- head: a longer face set further forward
flat, unflat = body.from_head, body.to_head
SLOPE, TOP = 1.21, 0.72


def from_head(q):
    """Her face frame, drawn out to his: he is longer from eye to mouth and juts out."""
    q = np.asarray(q, float)
    v = q[..., 1]
    return flat(np.stack([q[..., 0] + 0.033, np.where(v < 0.12, 0.038 + SLOPE * v, 0.038 + SLOPE * 0.12 + TOP * (v - 0.12)), q[..., 2]], -1))


def to_head(p):
    q = unflat(p)
    v = q[..., 1] - 0.038
    return np.stack([q[..., 0] - 0.033, np.where(v < SLOPE * 0.12, v / SLOPE, 0.12 + (v - SLOPE * 0.12) / TOP), q[..., 2]], -1)


body.from_head, body.to_head = from_head, to_head
body.EYE_W, body.EYE_RW, body.EYE_RV = 0.049, 0.0258, 0.0116
body.MOUTH_W, body.MOUTH_H = 0.045, 0.030
body.FACE = [
    (-0.046, 0.024, 0.098, 0.000), (-0.036, 0.040, 0.123, -0.020), (-0.016, 0.056, 0.134, -0.040), (0.012, 0.070, 0.136, -0.060), (0.045, 0.087, 0.131, -0.080),
    (0.080, 0.101, 0.129, -0.090), (0.120, 0.103, 0.125, -0.095), (0.160, 0.097, 0.108, -0.092), (0.215, 0.084, 0.086, -0.084),
]
her_face = body.face_at


def face_at(turn, v):
    """A broad, flared nose, a heavy frown and hollow cheeks on her face."""
    q = her_face(turn, v)
    a = np.abs(q[..., 2])
    bump = lambda cw, cv, rw, rv: np.exp(-(((a - cw) / rw) ** 2) - ((v - cv) / rv) ** 2)
    lift = 0.008 * bump(0.015, 0.067, 0.009, 0.009) + 0.007 * bump(0, 0.073, 0.016, 0.012) + 0.004 * bump(0.030, 0.116, 0.022, 0.008)
    lift += 0.004 * bump(0.080, 0.066, 0.018, 0.012) - 0.007 * bump(0.070, 0.030, 0.014, 0.022)
    # His lips are thinner than hers.
    m = body.mouth_r(q[..., 2], v)
    lift -= 0.006 * np.exp(-(((m - 1.15) / 0.14) ** 2)) + 0.003 * np.exp(-(((m - 1.0) / 0.4) ** 2))
    q[..., 0] += lift * step(0.0, 0.45, np.cos(turn))
    return q


body.face_at = face_at

CAP_U, CAP_L, CAP_W = 0.042, 0.108, 0.108


def cap_edge(turn):
    return 0.196 + 0.040 * step(-0.1, 0.85, np.cos(turn))


def cap_at(turn, k, off=0.0):
    """The cap's wall, 0 at its lower edge to 1 at the edge of its flat top. Boxy, as a field cap."""
    s, c = np.sin(turn), np.cos(turn)
    low = cap_edge(turn)
    top = 0.310 - 0.006 * np.clip(c, 0, 1)
    v = low + (top - low) * k
    r = 1.0 + 0.045 * np.sin(np.pi * np.clip(k, 0, 1)) - 0.03 * k
    # Worn soft: the crown leans and sags a little.
    v = v + step(0.3, 1.0, k) * (0.005 * np.sin(2 * turn + 0.8) + 0.003 * np.sin(3 * turn))
    return np.stack([CAP_U + spow(c, 0.72) * (CAP_L * r + off), v * np.ones_like(s), spow(s, 0.80) * (CAP_W * r + off)], -1)


def brim_at(turn, k):
    p = cap_at(turn, 0.03)
    reach = 0.082 * np.clip(np.cos(turn * 1.12), 0, 1) ** 0.55
    p = p + np.stack([np.ones_like(turn), 0 * turn, 0.30 * np.sin(turn)], -1) * (reach * k)[..., None]
    p[..., 1] -= 0.006 * k * k - 0.004 * k + 0.044 * k * np.abs(np.sin(turn)) ** 1.7 * step(1.38, 0.95, np.abs(turn))
    return p


def cap(g):
    n = [16, 6, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / n if g.lod else 0)
    prof = [((0.03, -0.056), (0.0, 0.002), (0.14, 0.004), (0.18, 0.000), (0.86, 0.001), (0.98, -0.007), (1.05, -0.020), (1.09, -0.048)), ((0.0, 0.004), (0.95, 0.002)), ((0.0, 0.004), (0.95, 0.002))][g.lod]
    rows = [cap_at(t, k, off) for k, off in prof]
    u, v = np.meshgrid(t, [k for k, _ in prof])
    g.grid("cap", flat(rows), rigid("head"), caps=(False, True), out=flat([CAP_U, 0.24, 0]), local=np.column_stack([u.ravel(), v.ravel()]))
    m = [9, 4, 3][g.lod]
    b = np.radians(np.linspace(-78, 78, m))
    if g.lod:
        # Rooted inside the coarse crown: no slit between them.
        rows = [brim_at(b, -0.45) + [0, 0.012, 0], brim_at(b, 1.0)]
        g.grid("brim", flat(rows), rigid("head"), closed=False, out=np.tile(flat(brim_at(b, 0.5) - [0, 0.010, 0]), (2, 1)))
        return
    prof = ((0, 0), (0.5, 0.002), (0.93, 0.002), (1.0, -0.004), (0.93, -0.010), (0.0, -0.011))
    thin = 0.15 + 0.85 * step(1.36, 1.0, np.abs(b))
    rows = [brim_at(b, k) + np.column_stack([0 * b, h * thin, 0 * b]) for k, h in prof]
    u, v = np.meshgrid(b, [0, 0.5, 0.93, 1.0, 1.08, 2.0])
    g.grid("brim", flat(rows), rigid("head"), closed=False, out=flat(np.tile(brim_at(b, 0.6) - [0, 0.005, 0], (len(rows), 1))), local=np.column_stack([u.ravel(), v.ravel()]))


def coarse(g, base, *args):
    """Her piece as her farthest tier has it, in both far tiers."""
    lod, g.lod = g.lod, 2 if g.lod else 0
    base(g, *args)
    g.lod = lod


def spot(deg, v, r):
    """Bearing round the middle of the skull (0 ahead, positive to his right), height and distance."""
    a = np.radians(deg)
    return (0.030 + np.cos(a) * r, v, np.sin(a) * r)


# half width, half thickness, path of bearing, height, distance
LOCKS = [
    # Out from under the cap, swept back and up.
    (0.0200, 0.0136, [(98, 0.206, 0.092), (106, 0.196, 0.122), (118, 0.190, 0.146), (128, 0.206, 0.168), (133, 0.232, 0.178)]),
    (0.0215, 0.0144, [(122, 0.208, 0.090), (132, 0.192, 0.122), (143, 0.186, 0.150), (151, 0.206, 0.172), (155, 0.236, 0.176)]),
    (0.0215, 0.0144, [(150, 0.206, 0.092), (158, 0.190, 0.126), (166, 0.182, 0.152), (173, 0.200, 0.174), (177, 0.226, 0.180)]),
    (0.0215, 0.0144, [(-178, 0.206, 0.092), (-170, 0.190, 0.126), (-163, 0.180, 0.152), (-156, 0.198, 0.174), (-152, 0.226, 0.178)]),
    (0.0215, 0.0144, [(-130, 0.208, 0.090), (-138, 0.192, 0.122), (-146, 0.184, 0.148), (-152, 0.204, 0.168), (-155, 0.228, 0.172)]),
    (0.0200, 0.0136, [(-98, 0.206, 0.092), (-107, 0.194, 0.122), (-118, 0.186, 0.146), (-127, 0.200, 0.166), (-132, 0.226, 0.172)]),
    # The middle tier, over the ears and round the back.
    (0.0192, 0.0136, [(84, 0.210, 0.096), (96, 0.200, 0.124), (108, 0.178, 0.142), (119, 0.166, 0.160), (127, 0.180, 0.178)]),
    (0.0207, 0.0144, [(114, 0.176, 0.098), (124, 0.148, 0.128), (136, 0.132, 0.148), (146, 0.142, 0.170), (151, 0.166, 0.182)]),
    (0.0207, 0.0144, [(140, 0.170, 0.100), (149, 0.136, 0.130), (158, 0.116, 0.148), (166, 0.128, 0.170), (171, 0.152, 0.178)]),
    (0.0207, 0.0144, [(-150, 0.172, 0.100), (-146, 0.138, 0.130), (-140, 0.120, 0.150), (-136, 0.132, 0.172), (-134, 0.156, 0.180)]),
    (0.0192, 0.0136, [(-86, 0.210, 0.096), (-97, 0.198, 0.124), (-108, 0.174, 0.144), (-117, 0.160, 0.164), (-124, 0.172, 0.182)]),
    # Down the nape, tips turned out over the collar.
    (0.0185, 0.0136, [(112, 0.138, 0.094), (118, 0.104, 0.118), (126, 0.076, 0.128), (134, 0.066, 0.146), (138, 0.080, 0.162)]),
    (0.0192, 0.0136, [(136, 0.128, 0.096), (143, 0.088, 0.120), (150, 0.054, 0.126), (157, 0.040, 0.144), (161, 0.052, 0.160)]),
    (0.0192, 0.0136, [(-168, 0.124, 0.096), (-163, 0.082, 0.120), (-157, 0.048, 0.126), (-152, 0.032, 0.142), (-148, 0.044, 0.158)]),
    (0.0192, 0.0136, [(-138, 0.130, 0.096), (-134, 0.092, 0.120), (-129, 0.060, 0.128), (-125, 0.046, 0.144), (-122, 0.058, 0.160)]),
    (0.0185, 0.0136, [(-112, 0.138, 0.094), (-115, 0.104, 0.120), (-119, 0.074, 0.130), (-122, 0.062, 0.148), (-125, 0.074, 0.164)]),
    # Before the ears.
    (0.0141, 0.0096, [(54, 0.216, 0.106), (62, 0.190, 0.114), (68, 0.160, 0.116), (71, 0.128, 0.114), (69, 0.100, 0.118)]),
    (0.0141, 0.0096, [(-54, 0.216, 0.106), (-62, 0.190, 0.114), (-67, 0.158, 0.118), (-70, 0.124, 0.120), (-67, 0.096, 0.128)]),
    (0.0148, 0.0104, [(-64, 0.212, 0.104), (-71, 0.186, 0.122), (-74, 0.160, 0.140), (-74, 0.146, 0.162), (-72, 0.160, 0.182)]),
]


def hair(g):
    """A shaggy mop below the cap: one mass, and locks that sweep back and flick out."""
    n = [13, 6, 5][g.lod]
    t = np.radians(np.linspace(60, 300, n))
    c = np.cos(t)
    behind = step(0.02, -0.50, c)
    # Ragged at the ends, close behind the ears.
    hem = 0.170 - 0.130 * behind + (0.010 * np.sin(np.arange(n) * 2.6) * behind if g.lod == 0 else 0)
    rows = []
    prof = [((1.0, 0.090), (0.80, 0.108), (0.50, 0.116), (0.20, 0.110), (0.0, 0.092)), ((1.0, 0.106), (0.45, 0.138), (0.0, 0.112)), ((1.0, 0.106), (0.35, 0.142), (0.0, 0.110))][g.lod]
    for k, r in prof:
        v = hem + (0.226 - hem) * k
        rows.append(np.stack([0.030 + c * r, v, np.sin(t) * r], -1))
    u, v = np.meshgrid(np.linspace(0, 1, n), [k for k, _ in prof])
    g.grid("mane", flat(rows), rigid("head"), closed=False, out=flat([0.040, 0.13, 0]), local=np.column_stack([u.ravel(), v.ravel()]))
    for i, (half, thick, path) in enumerate(LOCKS if g.lod == 0 else ()):
        p = np.array([spot(*q) for q in path])
        steps, sides = 6, 4
        x = np.linspace(0, 1, steps)
        at = spline(p, steps)
        w = np.interp(x, [0, 0.2, 0.4, 0.6, 0.8, 1.0], [0.80, 1.16, 1.22, 1.04, 0.66, 0.06])
        out = at.mean(0) - [0.030, at[:, 1].mean() - 0.03, 0]
        local = np.column_stack([np.repeat(x, sides), np.full(steps * sides, (i * 0.37) % 1)])
        g.grid("lock", flat(tube(np.column_stack([at, half * w, 1.18 * thick * w]), sides, up=out)), rigid("head"), caps=(False, True), local=local)


# ---------------------------------------------------------------- trunk
body.TRUNK = [
    (0.400, 0.136, 0.082, -0.104), (0.440, 0.138, 0.096, -0.106), (0.480, 0.131, 0.106, -0.088), (0.515, 0.118, 0.112, -0.072), (0.550, 0.107, 0.114, -0.070), (0.580, 0.101, 0.110, -0.080),
    (0.615, 0.098, 0.104, -0.092), (0.650, 0.103, 0.093, -0.107), (0.690, 0.112, 0.076, -0.126), (0.725, 0.117, 0.066, -0.144), (0.760, 0.118, 0.053, -0.159), (0.795, 0.117, 0.032, -0.170),
    (0.830, 0.113, 0.006, -0.176), (0.860, 0.108, -0.014, -0.173), (0.885, 0.101, -0.027, -0.165), (0.905, 0.089, -0.037, -0.157), (0.922, 0.066, -0.047, -0.147), (0.932, 0.046, -0.055, -0.137),
]


def seam_front(z):
    return 0.842 + 0.085 * (np.abs(z) / 0.066) ** 2.4


def shirt_edge(p):
    """Metres inside the vest's cloth: positive on it, 0 along its seams."""
    x, y, z = p[..., 0], p[..., 1], np.abs(p[..., 2])
    front = step(-0.110, -0.090, x)
    neck = np.where(z < 0.072, seam_front(z), 9) * front + (1 - front) * (0.884 + 0.05 * (z / 0.06) ** 3)
    collar = np.maximum(np.minimum((neck - y) * 0.75, 1.0), z - 0.060)
    hole = np.interp(y, [0.690, 0.712, 0.745, 0.790, 0.840, 0.930], [0.150, 0.121, 0.107, 0.099, 0.096, 0.098]) - z
    return np.minimum(np.minimum(collar, hole), y - 0.45)


body.seam_front, body.shirt_edge = seam_front, shirt_edge
# The torn bead trim along the neckline: across, height.
BEADS = [(0.088, 0.806), (0.083, 0.838), (0.076, 0.858), (0.062, 0.856), (0.050, 0.838), (0.040, 0.829), (0.029, 0.843), (0.016, 0.841), (0.005, 0.828), (-0.008, 0.828), (-0.020, 0.842), (-0.036, 0.840), (-0.052, 0.836), (-0.068, 0.850), (-0.084, 0.846)]


def on_chest(z, y, off):
    """The spot of the chest ahead of (z, y)."""
    w, f, b = body.curve(body.TRUNK, y)
    s = spow(np.clip(z / w, -1, 1), 1 / 0.84)
    return trunk_at(np.arcsin(s), y, off)


def trunk(g):
    n = [18, 6, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    ys = [[0.534, 0.552, 0.574, 0.598, 0.636, 0.685, 0.728, 0.766, 0.806, 0.846, 0.880, 0.906, 0.930], [0.510, 0.61, 0.76, 0.910], [0.510, 0.70, 0.90]][g.lod]
    rows = []
    for y in ys:
        r = trunk_at(t, np.full(n, float(y)))
        z, ahead = np.abs(r[:, 2]), np.cos(t) > 0.05
        # Broad breast muscles, shoulder blades, and the vest bunched over its tight hem.
        r[:, 0] += 0.010 * np.exp(-(((z - 0.052) / 0.036) ** 2) - ((y - 0.755) / 0.040) ** 2) * ahead
        r[:, 0] -= 0.008 * np.exp(-(((z - 0.060) / 0.034) ** 2) - ((y - 0.800) / 0.045) ** 2) * (np.cos(t) < -0.05)
        fold = 0.011 * np.exp(-(((y - 0.549 - 0.005 * np.sin(t * 3)) / 0.018) ** 2)) if g.lod == 0 else 0.013 + 0.015 * (y < 0.55)
        cloth = 0.0045 * step(-0.004, 0.006, shirt_edge(r)) if g.lod == 0 else 0
        r += np.column_stack([np.cos(t), 0 * t, np.sin(t)]) * np.atleast_1d(cloth + fold)[:, None]
        rows.append(r)
    g.grid("trunk", rows, trunk_weights, caps=(False, g.lod > 0), out=np.array([-0.03, 0.70, 0.0]))
    if g.lod == 0:
        prof = ((0.568, 0.004), (0.541, 0.015), (0.508, 0.014), (0.516, -0.004))
        g.grid("hem", [trunk_at(t, np.full(n, y) + 0.005 * np.sin(t * 2 + 1), o) for y, o in prof], trunk_weights, out=np.tile([[0.015, 0.528, 0.0]], (n * 4, 1)))
        z, y = np.array(BEADS).T
        path = np.array([on_chest(np.array(a), np.array(b), 0.008) for a, b in zip(z, y)])
        g.grid("beads", tube(np.column_stack([path, np.full(len(path), 0.0072), np.full(len(path), 0.0060)]), 3, up=(1, 0.5, 0)), trunk_weights, caps=(True, True))
    if g.lod < 2:
        wound(g, "torso", [-0.097, 0.926, -0.003], (0.05, 1, 0), 0.050, 0.050, 0.044)
    if g.lod == 0:
        # Torn flesh from there to the collar all round: nothing to look down into once the head is gone.
        a = np.arange(10) * 2 * np.pi / 10
        flesh = [np.column_stack([-0.097 + np.cos(a) * d, np.full(10, y) + 0.003 * np.sin(a * 3), -0.003 + np.sin(a) * w]) for y, d, w in ((0.898, 0.056, 0.080), (0.924, 0.044, 0.044))]
        g.grid("plug", flesh, rigid("torso"), out=np.array([-0.097, 0.80, -0.003]), local=np.column_stack([np.repeat([0.95, 0.70], 10), np.zeros(20)]))
    m = [9, 3, 3][g.lod]
    neck = [(-0.092, 0.885, -0.003, 0.064, 0.058), (-0.096, 0.925, -0.004, 0.054, 0.054), (-0.104, 0.955, -0.005, 0.051, 0.054), (-0.118, 0.990, -0.005, 0.050, 0.054)]
    bend = lambda points: [between("torso", "head", step(0.895, 0.950, p[1])) for p in points]
    g.grid("neck", tube(neck if g.lod == 0 else [neck[0], neck[3]], m), bend, out=np.array([-0.10, 0.93, -0.003]) if g.lod else None)


# ---------------------------------------------------------------- limbs
body.ARM = [
    # x, y, z, half across, half up: shoulder, dip, biceps, elbow, forearm, wrist
    (-0.088, 0.836, 0.066, 0.040, 0.046), (-0.087, 0.832, 0.096, 0.066, 0.066), (-0.082, 0.820, 0.134, 0.077, 0.075), (-0.076, 0.800, 0.172, 0.077, 0.073), (-0.068, 0.773, 0.206, 0.061, 0.058),
    (-0.061, 0.745, 0.236, 0.063, 0.061), (-0.066, 0.712, 0.268, 0.043, 0.044), (-0.061, 0.693, 0.288, 0.056, 0.055), (-0.051, 0.671, 0.310, 0.054, 0.051), (-0.039, 0.645, 0.337, 0.036, 0.036),
    (-0.028, 0.620, 0.368, 0.022, 0.023),
]


def arm(g, side):
    k = side_of(side)
    flip = lambda rings: np.asarray(rings) * [1, 1, side]

    def weights(points):
        z = np.abs(points[:, 2])
        past = np.where(z < 0.30, 0, (points[:, 1] - 0.640) / -0.034)
        return [between("torso", "arm" + k, step(0.070, 0.112, a)) if a < 0.20 else between("arm" + k, "foreArm" + k, step(0, 1, b)) for a, b in zip(z, past)]

    n = [10, 4, 3][g.lod]
    raw_end(g, ["arm" + k], "torso", (-0.082, 0.820, 0.112 * side), (0.03, -0.22, side), 0.057, 0.057, 0.026, up=(0, 1, 0))
    raw_end(g, ["foreArm" + k, "hand" + k], "arm" + k, (-0.032, 0.630, 0.363 * side), (0.30, -0.64, 0.70 * side), 0.044, 0.044, 0.022, up=(1, 0, 0))
    path = body.ARM if g.lod == 0 else [(-0.088, 0.836, 0.060, 0.056, 0.064), (-0.066, 0.752, 0.226, 0.062, 0.060), (-0.036, 0.638, 0.345, 0.046, 0.044)]
    rings = tube(path, n, up=(0, 1, 0))
    if g.lod == 0:
        # Grooves between the shoulder's three heads and beside the forearm's strings.
        a = np.arange(n) * 2 * np.pi / n
        for i, row in enumerate(rings):
            deep = [0, 0, 0.004, 0.005, 0.003, 0.004, 0, 0.003, 0.003, 0.002, 0][i]
            row += (row.mean(0) - row) / np.linalg.norm(row - row.mean(0), axis=1)[:, None] * (deep * (1 + np.cos(3 * a + 0.8 + 0.25 * i)))[:, None] * 0.7
    g.grid("arm", flip(rings), weights)
    if g.lod == 0:
        d = np.array([0.30, -0.64, 0.70]) / np.linalg.norm([0.30, -0.64, 0.70])
        mid = np.array([-0.039, 0.643, 0.344])
        prof = ((-0.031, 0.030), (-0.024, 0.047), (-0.004, 0.0515), (0.018, 0.0495), (0.028, 0.028)) if g.lod == 0 else ((-0.026, 0.049), (0.026, 0.047))
        a = np.arange(n) * 2 * np.pi / n
        u = np.array([0, 1.0, 0]) - d * d[1]
        u /= np.linalg.norm(u)
        v = np.cross(d, u)
        soft = 0.0 if g.lod else 1.0
        rings = [mid + d * (h + soft * 0.003 * np.sin(a * 2 + 1)[:, None]) + (np.cos(a)[:, None] * u + np.sin(a)[:, None] * v) * (r + soft * 0.0022 * np.sin(a * 3 + h * 160)[:, None]) for h, r in prof]
        g.grid("cuff", flip(rings), rigid("arm" + k), out=np.tile(mid * [1, 1, side], (len(rings) * n, 1)))
    first = len(g.v)
    coarse(g, body.hand, side, lambda points: weights(np.asarray(points)))
    # Her hand, a size larger; his fingertips are not dipped in blood.
    wrist = body.WRIST * [1, 1, side]
    for i in range(first, len(g.v)):
        g.v[i] = (wrist + (np.array(g.v[i]) - wrist) * 1.13).tolist()
        if g.part[i] == "finger":
            g.local[i][0] *= 0.55


# Short, thick fingers curled into a claw.
def clawed(path, k):
    p = np.array(path, float)
    d = np.diff(p[:, :3], axis=0)
    d = np.array([d[0] * 0.90, d[1] * 0.74, d[2] * 0.62 + [-0.010, 0.001, 0.0], [-0.0145, 0.001 * k, 0.001]]) if k < 4 else np.array([d[0], d[1] * 0.95, d[2] * 0.62 + [0, -0.005, -0.002], d[3] * 0.8 + [0, -0.007, -0.003]])
    return [(*q, r) for q, r in zip(np.vstack([p[:1, :3], p[0, :3] + np.cumsum(d, 0)]).tolist(), (p[:, 3] * [1.06, 1.14, 1.16, 1.18, 1.55]).tolist())]


body.FINGERS = [clawed(path, k) for k, path in enumerate(body.FINGERS)]

body.LEGS = [
    (0.500, -0.004, 0.074, 0.086, 0.054, -0.045, 0.072), (0.455, -0.010, 0.096, 0.084, 0.061, -0.060, 0.092), (0.410, -0.017, 0.113, 0.076, 0.061, -0.080, 0.105), (0.370, -0.027, 0.134, 0.062, 0.055, -0.100, 0.124),
    (0.335, -0.036, 0.160, 0.057, 0.054, -0.122, 0.150), (0.305, -0.050, 0.176, 0.060, 0.058, -0.137, 0.165), (0.270, -0.058, 0.186, 0.062, 0.060, -0.143, 0.176), (0.235, -0.053, 0.196, 0.053, 0.052, -0.144, 0.188),
    (0.200, -0.048, 0.206, 0.040, 0.039, -0.140, 0.197), (0.150, -0.050, 0.222, 0.034, 0.034, -0.142, 0.210),
]


def leg_weights(g, side):
    k = side_of(side)

    def weights(points):
        out = []
        for x, y, z in points:
            if y > 0.375:
                out.append(between("hip", "leg" + k, step(0.530, 0.410, y) * step(-0.012, 0.050, z * side) if g.lod else thigh_share(y, z * side)))
            else:
                # Knee and ankle are the drawn ones (motion/legSockets.ts).
                out.append(between("leg" + k, "shin" + k, step(0.362, 0.296, y)) if y > 0.250 else between("shin" + k, "foot" + k, step(0.226, 0.172, y)))
        return out

    return weights


def leg(g, side):
    n = [10, 4, 3][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / n if g.lod else 0)
    s, c = np.sin(t), np.cos(t)
    ys = np.array([[0.462, 0.410, 0.366, 0.332, 0.304, 0.278, 0.250, 0.220, 0.165], [0.43, 0.300, 0.115], [0.43, 0.30, 0.115]][g.lod])
    q = leg_rows(side, ys)
    rows = []
    for x, y, z, d, w in q:
        # Slimmer where the shorts hide it: a raised thigh stays inside its leg.
        slim = np.interp(y, [0.395, 0.430, 0.462], [1.0, 0.88, 0.64]) if g.lod == 0 else 1.0
        ring = np.column_stack([x + c * d * slim, np.full(n, y), z + s * w * slim])
        if g.lod == 0:
            # A bony knee with a dent above it, the shin's edge, two bellies of the calf.
            ring[:, 0] += (0.009 * np.exp(-(((y - 0.330) / 0.016) ** 2)) - 0.005 * np.exp(-(((y - 0.366) / 0.014) ** 2))) * step(0.4, 0.9, c)
            ring[:, 0] -= 0.009 * np.exp(-(((y - 0.284) / 0.030) ** 2)) * step(0.2, 0.9, -c)
            ring[:, 2] += 0.006 * np.exp(-(((y - 0.290) / 0.026) ** 2)) * step(0.4, 0.9, s)
            if y > 0.39:
                ring = from_seat(ring, -0.010)
        rows.append(ring * [1, 1, side])
    weights = leg_weights(g, side)
    g.grid("leg", rows, weights, out=np.repeat(q[:, :3] * [1, 1, side], n, 0))
    k = side_of(side)
    x, y, z, d, w = leg_rows(side, np.array([0.440]))[0]
    # The left thigh stands further back than the seat it is torn from: its wound stays on the seat.
    x, d = (x, d) if side > 0 else (x + 0.030, d * 0.90)
    raw_end(g, ["leg" + k], "hip", (x, y, (z - 0.010) * side), (0, -1, 0.25 * side), w * 0.84, d * 0.80, 0.034)
    x, y, z, d, w = leg_rows(side, np.array([0.352]))[0]
    raw_end(g, ["shin" + k], "leg" + k, (x + 0.002, y, (z + 0.006) * side), (0, -1, 0.25 * side), w * 0.86, d * 0.86, 0.030)
    if g.lod == 0:
        prof = ((0.226, 0.001), (0.224, 0.010), (0.208, 0.016), (0.188, 0.010), (0.145, 0.008))
        rows = []
        for y, o in prof:
            x, _, z, d, w = leg_rows(side, np.array([y]))[0]
            rows.append(np.column_stack([x + c * (d + o), y + (0.004 * np.sin(t * 2 + side) - 0.006 * c if g.lod == 0 else 0 * t), z + s * (w + o)]) * [1, 1, side])
        g.grid("sock", rows, weights, out=np.repeat([[r[:, 0].mean(), r[:, 1].mean() - 0.004, r[:, 2].mean()] for r in rows], n, 0))
    shoe(g, side)


def shoe(g, side):
    """A thick running shoe: wavy, chunky sole, low collar with a heel tab."""
    k = side_of(side)
    n = [14, 4, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n

    def ring(y, heel, toe, half, rise=0.0, spring=0.0, wave=0.0):
        s, co = spow(np.sin(t), 0.82), spow(np.cos(t), 0.82)
        x = (toe + heel) / 2 + co * (toe - heel) / 2
        along = np.clip((x - heel) / (toe - heel), 0, 1)
        w = half * (0.82 + 0.22 * np.sin(np.pi * np.clip(along * 1.02 - 0.05, 0, 1)) ** 0.8 - 0.07 * np.exp(-(((along - 0.42) / 0.13) ** 2)))
        p = place(side, x, 0.0, s * w)
        p[:, 1] = y + rise * step(0.6, 0.0, along) + spring * step(0.70, 1.0, along) + wave * np.exp(-(((along - 0.42) / 0.10) ** 2))
        return p * [1, 1, side]

    mid = place(side, 0.0, 0.08, 0.0) * [1, 1, side]
    if g.lod:
        rows = [(0.0, -0.134, 0.140, 0.086), (0.080, -0.134, 0.142, 0.085), (0.158, -0.116, 0.022, 0.056)]
        g.grid("shoe", [ring(*r) for r in rows], rigid("foot" + k), caps=(True, False), out=mid)
        return
    def lugged(row, i):
        """The outsole: lugs along the ground, waves along its top edge."""
        r = ring(*row)
        k = np.arange(n)
        if i == 0:
            r[:, 1] += 0.012 * (k % 2)
        elif i > 1:
            r[:, 1] += 0.007 * np.sin(4 * t + 0.6)
        return r

    n = 14
    t = np.arange(n) * 2 * np.pi / n
    sole = [(0.0, -0.122, 0.112, 0.078, 0, 0.010, 0.010), (0.016, -0.135, 0.142, 0.088, 0, 0.014, 0.012), (0.054, -0.139, 0.150, 0.090, 0.010, 0.022), (0.062, -0.129, 0.138, 0.081, 0.010, 0.022)]
    g.grid("sole", [lugged(r, i) for i, r in enumerate(sole)], rigid("foot" + k), caps=(True, False), out=mid * [1, 0.35, 1])
    n = 14
    t = np.arange(n) * 2 * np.pi / n
    upper = [(0.056, -0.128, 0.138, 0.080, 0.010, 0.018), (0.092, -0.131, 0.138, 0.083, 0.006, 0.006), (0.120, -0.127, 0.098, 0.074, 0.004), (0.140, -0.120, 0.052, 0.062, 0.010), (0.156, -0.121, 0.024, 0.058, 0.020), (0.162, -0.113, 0.012, 0.050, 0.020), (0.134, -0.086, -0.008, 0.034, 0.010)]
    core = np.tile(mid, (len(upper) * n, 1))
    core[-n:] = ring(0.134, -0.20, 0.08, 0.12)
    rows = [ring(*r) for r in upper]
    # The lining closes round the sock, wherever that stands in the shoe.
    x, y, z, d, w = leg_rows(side, np.array([0.150]))[0]
    rows[-1] = np.column_stack([x + np.cos(t) * (d + 0.004), np.full(n, y), z + np.sin(t) * (w + 0.004)]) * [1, 1, side]
    g.grid("shoe", rows, rigid("foot" + k), out=core)
    q = lambda a, h, z: place(side, np.array(a), h, np.array(z)) * [1, 1, side]
    tongue = [[q(a, h + lift, z) for z, lift in ((-0.032, -0.007), (0.0, 0.004), (0.032, -0.007))] for a, h in ((0.084, 0.124), (0.056, 0.146), (0.034, 0.168), (0.024, 0.186), (0.013, 0.184), (0.010, 0.156))]
    g.grid("tongue2", tongue, rigid("foot" + k), closed=False, out=np.tile(q(-0.02, 0.08, 0.0), (18, 1)))
    for i, (x, y, half) in enumerate(((0.094, 0.122, 0.037), (0.066, 0.143, 0.040), (0.040, 0.165, 0.039))):
        lean = 0.012 * (1 if i % 2 else -1)
        bow = lambda k: (*q(x - 0.018 * k * k + lean * 0.8 * k, y + 0.007 - 0.021 * k * k, half * k), 0.0062 + 0.0010 * (1 - abs(k)), 0.0052)
        path = [bow(k) for k in (-1.0, -0.4, 0.4, 1.0)]
        g.grid("lace", tube(path, 3, up=(0, 1, 0)), rigid("foot" + k))


body.HEM = 0.390
her_shorts = body.shorts
WAIST = 0.526


def from_seat(p, off):
    """What stands out past the seat leaves its surface at the waist and only gradually takes the thigh's shape: no step under the vest."""
    y = p[:, 1]
    w, f, b = body.curve(body.TRUNK, y)
    mid = (f + b) / 2
    turn = np.arctan2(p[:, 2] / w, (p[:, 0] - mid) / ((f - b) / 2))
    for i in range(len(p)):
        seat = trunk_at(turn[i], y[i], off)
        if np.hypot(p[i, 0] - mid[i], p[i, 2]) > np.hypot(seat[0] - mid[i], seat[2]):
            p[i, [0, 2]] = seat[[0, 2]] + (p[i, [0, 2]] - seat[[0, 2]]) * np.interp(y[i], [0.385, 0.420, 0.455, 0.490, 0.520], [1.0, 0.86, 0.55, 0.20, 0.0])
    return p


def shorts_ring(side, n, h, off):
    """Hers for the far tiers, flared from under the vest and cut for thicker thighs."""
    t = np.arange(n) * 2 * np.pi / n
    s, c = spow(np.sin(t), 0.90), spow(np.cos(t), 0.90)
    y = WAIST + (body.HEM - WAIST) * h + h * (0.012 * np.clip(s, 0, 1) ** 3 - 0.010 * np.clip(-s, 0, 1) - 0.016 * np.clip(c, 0, 1))
    q = leg_rows(side, np.minimum(y, 0.5))
    off = off + 0.004 + 0.016 * np.clip(h, 0, 1)
    p = from_seat(np.column_stack([q[:, 0] + c * (q[:, 3] + off), y, q[:, 2] + s * (q[:, 4] + off)]), 0.007)
    if h < 0.75:
        p[:, 2] = np.maximum(p[:, 2], -0.004)
    return p * [1, 1, side]


def far_cloth(g, side):
    """The far shorts' legs go with the thigh from just below the waistband."""
    k = side_of(side)

    def weights(points):
        out = []
        for _, y, z in points:
            leg = float(step(0.535, 0.430, y) * step(-0.012, 0.045, z * side))
            belly = float(step(0.47, 0.62, y))
            out.append([(n, w) for n, w in (("leg" + k, leg), ("torso", (1 - leg) * belly), ("hip", (1 - leg) * (1 - belly))) if w > 0.001])
        return out

    return weights


def stripe_at(z, y):
    """Where the pale stripe runs down the outside of each leg of the shorts."""
    low = np.where(z > 0, leg_rows(1, np.full(len(z), 0.400))[:, 0], leg_rows(-1, np.full(len(z), 0.400))[:, 0])
    return np.interp(y, [0.390, 0.530], [1, 0]) * (low + 0.018) - 0.018


def thigh_share(y, z):
    """How far cloth and skin at this height go with the thigh of the side z points to: the same for both, so neither leaves the other."""
    return float(step(0.505, 0.405, y) * step(-0.012, 0.050, z))


def cloth_weights(points):
    """The upper edge bends with the belly, as the vest over it does; the crotch hangs between both thighs."""
    out = []
    for _, y, z in points:
        right, left = thigh_share(y, z), thigh_share(y, -z)
        rest, belly = 1 - right - left, float(step(0.47, 0.62, y))
        out.append([(n, w) for n, w in (("legR", right), ("legL", left), ("torso", rest * belly), ("hip", rest * (1 - belly))) if w > 0.001])
    return out


# The last row is the lining, which closes on the thigh: no daylight between them when a leg is lifted.
# Rows of the shorts: share of the way from waist to hem, metres off the body, and how far the row has taken the thigh's shape.
CROTCH, TOP_EDGE = 3, 0.508
SHORTS = ((0.0, -0.003, 0.0), (0.25, 0.005, 0.14), (0.52, 0.009, 0.38), (0.72, 0.011, 0.68), (0.87, 0.012, 0.90), (1.0, 0.013, 1.0), (1.012, 0.008, 1.0), (0.76, -0.010, 1.0))
OUTER, INNER = 13, 4
# Marks the vest's tucked edge among the pieces painted in full light.
TUCK = 2.0
# A mostly even hem: a few millimetres up and down.
WORN = np.array([0.0, 0.002, -0.002, 0.003, 0.000, -0.003, 0.002, 0.004, -0.001, -0.004, 0.002, 0.000, -0.002, 0.003, -0.002, 0.001, -0.001])


def garment(g):
    """One pair of shorts in one skin: from the waist to the crotch a single ring, below it two flared legs."""
    points, local, core = [], [], []
    index = {}

    def put(key, p, uv, inside):
        if key not in index:
            index[key] = len(points)
            points.append(p), local.append(uv), core.append(inside)
        return index[key]

    n = OUTER + INNER
    turn = np.linspace(0, np.pi, OUTER)
    # The same corners round the thigh: from the inside of its front, round the outside, to the inside of its back.
    open_ = 0.95
    around = np.append(np.linspace(-open_, np.pi + open_, OUTER), np.linspace(np.pi + open_, 2 * np.pi - open_, INNER + 2)[1:-1])
    s, c = np.sin(around), np.cos(around)
    faces, hems = [], {}
    for side in (-1, 1):
        rows = []
        for j, (h, off, leggy) in enumerate(SHORTS):
            hem = body.HEM - 0.006 + 0.010 * np.clip(s, 0, 1) ** 3 - 0.007 * np.clip(c, 0, 1) + 0.005 * np.clip(-c, 0, 1) + WORN[(np.arange(n) * side + 5 * (side > 0)) % n]
            y = TOP_EDGE + (hem - TOP_EDGE) * h
            q = leg_rows(side, np.minimum(y, 0.5))
            leg_ = np.column_stack([q[:, 0] + c * (q[:, 3] + off), y, q[:, 2] + s * (q[:, 4] + off)])
            count = n if j >= CROTCH else OUTER
            p = leg_[:count].copy()
            seat = np.array([trunk_at(np.array(a), np.array(b), off) for a, b in zip(turn, y)])
            p[:OUTER] = seat + (leg_[:OUTER] - seat) * leggy
            if j <= CROTCH:
                p[[0, OUTER - 1], 2] = 0
                p[1 : OUTER - 1, 2] = np.maximum(p[1 : OUTER - 1, 2], 0.010)
            if j == CROTCH:
                k = np.linspace(0, 1, INNER + 2)[1:-1]
                p[OUTER:] = p[OUTER - 1] + (p[0] - p[OUTER - 1]) * k[:, None]
                p[OUTER:, 1] -= 0.004 * np.sin(np.pi * k)
            middle = np.array([q[:, 0].mean(), 0, q[:, 2].mean() * side]) if j > CROTCH else np.array([-0.01, 0, 0.055 * side])
            row = []
            for i in range(count):
                shared = j < CROTCH and i in (0, OUTER - 1) or j == CROTCH and (i == 0 or i >= OUTER - 1)
                inside = middle + [0, p[i, 1], 0]
                if j == CROTCH and i >= OUTER:
                    inside = np.array([p[i, 0], p[i, 1] + 0.1, 0])
                if j == len(SHORTS) - 1:
                    # Inside the fold the cloth looks inwards.
                    inside = p[i] + (p[i] - inside) * 0.4
                row.append(put((j, i, 0 if shared else side), (p[i] * [1, 1, side]).tolist(), (i / n, h), inside.tolist()))
            rows.append(row)
        for j in range(len(rows) - 1):
            closed = j >= CROTCH
            for i in range(n if closed else OUTER - 1):
                a, b = i, (i + 1) % n
                quad = (rows[j][a], rows[j][b], rows[j + 1][b], rows[j + 1][a])
                pair = [(quad[0], quad[1], quad[2]), (quad[0], quad[2], quad[3])]
                faces += pair if side > 0 else [f[::-1] for f in pair]
        hems[side] = np.array([points[k] for k in rows[5]]), np.array([core[k] for k in rows[5]])
    g.add("shorts", points, faces, cloth_weights, np.array(local), np.array(core))
    # The vest goes on inside the waist: where a deep bend opens its folds, vest shows and not dark cloth.
    a = np.arange(18) * 2 * np.pi / 18
    tuck = [trunk_at(a, np.full(18, y), off) for y, off in ((0.507, -0.004), (0.534, -0.016))]
    g.grid("plug", tuck, trunk_weights, out=np.array([-0.01, 0.52, 0.0]), local=np.tile([[0.0, TUCK]], (36, 1)))
    # Loose threads and small tatters under the hem.
    for side, (edge, inside) in hems.items():
        spots, tips = [], []
        for m, (at, wide, long) in enumerate(((0.4, 0.30, 0.012), (1.7, 0.22, 0.008), (2.6, 0.34, 0.014), (4.3, 0.24, 0.009), (5.5, 0.30, 0.013), (6.8, 0.22, 0.008), (7.6, 0.34, 0.012), (9.3, 0.26, 0.010), (10.6, 0.32, 0.014), (11.7, 0.22, 0.008), (13.4, 0.40, 0.010), (15.5, 0.34, 0.009))):
            on = lambda k: edge[int(k % n)] + (edge[(int(k % n) + 1) % n] - edge[int(k % n)]) * (k % 1)
            a, b = on(at - wide * 0.5), on(at + wide * 0.5)
            tip = on(at + 0.25 * wide * (-1) ** m) - [0, long, 0]
            for q in (a + [0, 0.004, 0], b + [0, 0.004, 0], tip):
                spots.append(q)
                tips.append(inside[int(at) % n])
        f = np.arange(len(spots)).reshape(-1, 3)
        for flip in (1, -1):
            # Seen from outside and from within.
            q = np.array(spots)
            facing = np.array(tips) if flip > 0 else q + (q - np.array(tips))
            g.add("shorts", q, f, cloth_weights, np.tile([[0, 0.97], [0, 0.97], [0, 0.985]], (len(f), 1)), facing)


body.shorts = lambda g: coarse(g, her_shorts) if g.lod else garment(g)
body.hair, body.visor, body.trunk, body.arm, body.leg, body.leg_weights, body.shorts_ring = hair, cap, trunk, arm, leg, far_cloth, shorts_ring

if __name__ == "__main__":
    for lod in range(3):
        b = body.sculpt(lod)
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())), b.v.min(0).round(3), b.v.max(0).round(3))
