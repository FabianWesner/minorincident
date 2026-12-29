"""Mrs Alvarez in her flowered gardening apron, on the depot clerk's body: only what differs from her is modelled and painted here.

    sh tools/blender/figures/reuse/stage.sh mrs-alvarez

Head, hands, sleeves, blouse, the hanging apron with its weights and the paint and tier pipeline are the clerk's own functions;
the round spectacles, the fitted wounds and `refit`, which moves the finished body onto another rig, come from the woman with the
round glasses. New are her stout build, the big silver hair with its knot, lace, pocket and flowers of the apron, and the boots.
"""

import importlib.util
import json
from pathlib import Path
import sys
from types import SimpleNamespace

import numpy as np
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [str(ROOT / "assets/skin.depot-clerk"), str(ROOT / "tools/blender/figures")]
import paint  # noqa: E402
import sculpt as body  # noqa: E402
from authored import line, mix, noise, rigid, step, stroke, tube, unit  # noqa: E402

# The clerk's own functions, before the woman with the glasses puts hers in their place.
clerk = SimpleNamespace(**vars(body))
brush = SimpleNamespace(**vars(paint))
_spec = importlib.util.spec_from_file_location("glasses_groundwork", ROOT / "assets/skin.civilian-woman-b/groundwork.py")
friend = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(friend)

J, from_head = body.J, body.from_head
PURPLE, GREEN, LACE = np.array([0.490, 0.330, 0.505]), np.array([0.345, 0.415, 0.290]), np.array([0.790, 0.725, 0.640])
JEANS, TURNUP, HIDE = np.array([0.225, 0.235, 0.325]), np.array([0.410, 0.440, 0.520]), np.array([0.315, 0.205, 0.145])
WHITE, YOLK, POPPY = np.array([0.900, 0.860, 0.790]), np.array([0.850, 0.560, 0.120]), np.array([0.640, 0.075, 0.070])

# ---------------------------------------------------------------- shape: tables
body.HEAD = 1.14
body.HAND = 1.25
body.FACE = [
    # height, half width, front, back: a round face with full cheeks over a soft chin
    (0.028, 0.050, 0.110, -0.050), (0.034, 0.078, 0.135, -0.080), (0.044, 0.102, 0.152, -0.095), (0.062, 0.123, 0.165, -0.105), (0.088, 0.137, 0.175, -0.115),
    (0.118, 0.139, 0.178, -0.125), (0.150, 0.134, 0.175, -0.130), (0.188, 0.130, 0.172, -0.135), (0.230, 0.121, 0.163, -0.130), (0.280, 0.104, 0.146, -0.115),
]
body.TRUNK = [
    # The blouse puffs out over the apron's waist.
    (0.545, 0.120, 0.100, -0.070), (0.600, 0.136, 0.112, -0.098), (0.640, 0.146, 0.116, -0.120), (0.680, 0.162, 0.120, -0.134), (0.720, 0.172, 0.124, -0.142), (0.790, 0.170, 0.122, -0.138), (0.860, 0.162, 0.118, -0.128),
    (0.920, 0.156, 0.112, -0.118), (0.965, 0.146, 0.098, -0.108), (1.000, 0.126, 0.080, -0.095), (1.026, 0.090, 0.060, -0.074), (1.044, 0.056, 0.040, -0.050),
]
body.HEM = HEM = 0.370
body.APRON = [
    (0.370, 0.216, 0.170, -0.170), (0.384, 0.224, 0.178, -0.178), (0.440, 0.228, 0.182, -0.182), (0.520, 0.218, 0.174, -0.174), (0.580, 0.194, 0.158, -0.156), (0.620, 0.168, 0.140, -0.138), (0.645, 0.160, 0.132, -0.130),
    (0.680, 0.172, 0.133, -0.140), (0.740, 0.182, 0.136, -0.146), (0.800, 0.178, 0.133, -0.142), (0.875, 0.170, 0.125, -0.128), (0.960, 0.160, 0.112, -0.116),
]
BIB = 0.880  # its upper edge; the clerk's reaches 0.954
SIDES = np.radians([174, 174, 160, 98, 72, 58, 48, 42]), [0.370, 0.610, 0.640, 0.675, 0.720, 0.780, 0.840, 0.890]

# Bearing, height, distance from the scalp; half width. A wavy head of hair parted over the brow, combed back in thick rolls.
_side = [
    ([(-6, 0.322, 0.000), (12, 0.322, 0.030), (32, 0.292, 0.046), (53, 0.248, 0.038), (73, 0.216, 0.042), (94, 0.200, 0.026)], 0.052),
    ([(-7, 0.300, 0.000), (4, 0.290, 0.020), (18, 0.262, 0.032), (36, 0.226, 0.032), (55, 0.190, 0.032), (71, 0.168, 0.030)], 0.042),
    ([(10, 0.330, 0.000), (50, 0.306, 0.022), (84, 0.280, 0.031), (116, 0.274, 0.030), (148, 0.290, 0.000)], 0.056),
    ([(58, 0.290, 0.010), (80, 0.256, 0.038), (104, 0.244, 0.036), (130, 0.272, 0.042), (156, 0.312, 0.010)], 0.056),
    ([(96, 0.204, 0.004), (118, 0.180, 0.036), (142, 0.198, 0.034), (163, 0.242, 0.040), (178, 0.290, 0.012)], 0.058),
    ([(100, 0.148, 0.000), (122, 0.116, 0.034), (146, 0.126, 0.034), (168, 0.164, 0.040), (186, 0.206, 0.016)], 0.056),
]
_other = [
    ([(-8, 0.324, 0.000), (-27, 0.318, 0.036), (-46, 0.286, 0.048), (-64, 0.238, 0.038), (-83, 0.204, 0.026)], 0.054),
    ([(-7, 0.300, 0.000), (-17, 0.286, 0.022), (-32, 0.252, 0.033), (-49, 0.212, 0.032), (-62, 0.176, 0.030)], 0.042),
]
_far = [([(-a, v + 0.004, d) for a, v, d in rows], w) for rows, w in _side[2:]]
body.LAID = _side + _other + _far
# Curls that end free at the nape and before the ears.
_curls = [
    ([(60, 0.200, 0.012), (67, 0.160, 0.022), (61, 0.126, 0.012), (68, 0.104, 0.020), (76, 0.112, 0.028)], 0.0210),
    ([(98, 0.150, 0.004), (111, 0.108, 0.036), (101, 0.066, 0.020), (112, 0.030, 0.042), (120, 0.026, 0.056)], 0.0380),
    ([(122, 0.140, 0.004), (134, 0.092, 0.038), (122, 0.048, 0.018), (134, 0.010, 0.042), (143, 0.008, 0.058)], 0.0430),
    ([(158, 0.140, 0.004), (149, 0.090, 0.038), (159, 0.044, 0.018), (150, 0.004, 0.040), (142, 0.000, 0.056)], 0.0430),
    ([(180, 0.140, 0.006), (170, 0.088, 0.040), (184, 0.040, 0.018), (175, -0.002, 0.042), (168, -0.008, 0.058)], 0.0420),
]
body.LOOSE = _curls + [([(-a - 3, v - 0.004, d) for a, v, d in rows], w) for rows, w in _curls]
body.BUN, body.BUN_R, body.LEAN = np.array([-0.216, 0.296, 0.0]), np.array([0.116, 0.112, 0.128]), 0.80
body.WOUND = [
    # An end that works loose from the knot.
    ([(-70, 20), (-100, 6), (-124, -22), (-116, -52)], 0.024),
]
body.HEEL, body.TOE = -0.114, 0.202
friend.RIM_R, friend.RIM_V = 0.0425, body.EYE_V - 0.001


# ---------------------------------------------------------------- shape: pieces
def without(build, *parts):
    """One of the clerk's builders that leaves some of its sheets out."""
    def built(g, *rest):
        grid = g.grid
        g.grid = lambda part, *a, **k: None if part in parts else grid(part, *a, **k)
        build(g, *rest)
        del g.grid
    return built


def rim_v(turn):
    """The parted hair leaves her brow free; at the nape it reaches behind the curls."""
    a = np.degrees(np.abs((turn + np.pi) % (2 * np.pi) - np.pi))
    return clerk.rim_v(turn) + np.interp(a, [0, 34, 62, 84, 94, 108], [0.022, 0.020, 0.008, 0, 0, -0.048])


def radius(turn, v):
    r, u, w = clerk.radius(turn, v)
    return r, u + 0.008, w + 0.016


def lock(g, path, width, seed, steps=9, **how):
    n = round(seed * 100)
    if n >= 60:
        return  # Single stray hairs read as spikes.
    if n >= 40:
        steps, how = 6, how | {"high": 0.46}
    elif n >= 20:
        path = np.asarray(path).copy()
        path[1:-1] = 0.12 * path[:-2] + 0.76 * path[1:-1] + 0.12 * path[2:]
        steps, how = 9, how | {"high": 0.60, "ends": (0.60, 0.16), "belly": (0.20, 0.72)}
    else:
        steps, how = 9 if n in (0, 1, 6, 7) else 7 if n < 7 else 6, how | {"high": 0.44}
        # Combed waves: the roll swings a little from side to side on its way back.
        p = body.spline(path, 25)
        t = np.linspace(0, 1, 25)[:, None]
        way = unit(np.gradient(p, axis=0))
        side = unit(np.cross(way, unit(p - [body.HAIR_U, body.HAIR_V - 0.03, 0])))
        path = p + side * 0.0100 * np.sin(t * 9.5 + n) * step(0, 0.2, t) * step(1, 0.8, t)
    first = len(g.f)
    clerk.lock(g, path, width, seed, steps, **how)
    if n in (3, 4, 9, 10):
        # Rolls that lie on others keep no underside.
        g.drop(first, [i // 2 % 4 == 3 for i in range(len(g.f) - first)])


def shell(g, n, rows, relief):
    clerk.shell(g, 15, (*rows, 0.90), relief)
    # Fuller under the side rolls and at the crown, or they would stand off it like the handle of a basket.
    rows = [i for i, part in enumerate(g.part) if part == "hair"]
    u, v, w = body.to_head(np.array([g.v[i] for i in rows])).T
    a = np.degrees(np.arctan2(np.abs(w), u - body.HAIR_U))
    # Behind the crown it fills the gap between the rolls and the foot of the knot.
    out = 1 + (0.024 * step(0.18, 0.25, v) * step(30, 60, a) + 0.026 * step(0.25, 0.30, v) * step(80, 115, a)) / np.maximum(np.hypot(u - body.HAIR_U, w), 0.03)
    up = 0.022 * step(0.245, 0.325, v) * step(0.10, 0.02, u)
    for i, p in zip(rows, from_head(np.column_stack([body.HAIR_U + (u - body.HAIR_U) * out, v + up, w * out]))):
        g.v[i] = p.tolist()


# Waves combed from the parting over the crown to the foot of the knot: depth, height, side; half width.
CROWN = [
    ([(0.108, 0.334, 0.012), (0.066, 0.371, 0.026), (0.004, 0.376, 0.034), (-0.066, 0.360, 0.032), (-0.150, 0.316, 0.022)], 0.044),
    ([(0.094, 0.322, 0.052), (0.050, 0.356, 0.080), (-0.012, 0.360, 0.092), (-0.080, 0.343, 0.086), (-0.156, 0.296, 0.062)], 0.052),
]


def crown(g):
    for i, (path, width) in enumerate(CROWN):
        for side in (1, -1):
            body.lock(g, np.array(path) * [1, 1, side], width * (1.0 if side > 0 else 0.96), 0.01 * (12 + 2 * i + (side < 0)))


def hidden(g, first, last=None):
    """Which faces since `first` lie under the ones from `last` on, or under any, from wherever one looks."""
    base = first if last is None else last
    v, f = np.array(g.v), np.array(g.f[base:])
    first -= base
    tri = v[f]
    n = unit(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]))
    k = np.arange(150) + 0.5
    lift, turn = 1 - 2 * k / 150, k * np.pi * (1 + 5**0.5)
    ways = np.column_stack([np.sqrt(1 - lift**2) * np.cos(turn), lift, np.sqrt(1 - lift**2) * np.sin(turn)])
    spots = np.array([(1, 1, 1), (8, 1, 1), (1, 8, 1), (1, 1, 8), (5, 5, 1), (1, 5, 5), (5, 1, 5)], float)
    spots /= spots.sum(1, keepdims=True)
    e1, e2 = tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]
    seen = np.zeros(len(f), int)
    for way in ways:
        q = np.cross(way, e2)
        det = (e1 * q).sum(1)
        ok = np.abs(det) > 1e-12
        # In the plane across `way` every face is a flat triangle: only those over a spot can hide it.
        rows = np.flatnonzero((seen < 2) & (n @ way > 0.10) & (np.arange(len(f)) >= first))
        for i in rows:
            for o in spots @ tri[i] + n[i] * 0.0008:
                t = o - tri[:, 0]
                a = (t * q).sum(1) / np.where(ok, det, 1)
                c = np.cross(t, e1)
                b = c @ way / np.where(ok, det, 1)
                far = (e2 * c).sum(1) / np.where(ok, det, 1)
                if not (ok & (a >= 0) & (b >= 0) & (a + b <= 1) & (far > 1e-5)).any():
                    seen[i] += 1
                    break
    # A sliver that shows from one place only is not worth a face, unless it closes the scalp between two rolls.
    scalp = np.array([g.part[t[0]] == "hair" for t in f[first:]], bool)
    return seen[first:] < 2 - scalp


TWIST = 5  # strands of the knot


def ball(g, n, lifts, grow=1.0, sink=0.0):
    """Near by, the knot is one large skein: thick strands that wind from its foot to its crown, with the mesh along them."""
    if g.lod:
        clerk.ball(g, n, lifts, grow * 1.07, sink)
        return
    n, lifts = 5 * TWIST, np.array([-60, -32, -2, 28, 56, 77.0])
    t = np.arange(n) * 360 / n
    round_ = np.tile([0.0, 0.70, 1.0, 0.94, 0.56], TWIST)
    rows = []
    for k, lift in enumerate(lifts):
        turn = t + np.interp(lift, [-60, 0, 58, 77], [0, 46, 122, 175]) + 7 * np.sin(np.radians(t * 2 + 40))
        fat = 0.032 * np.interp(lift, [-60, -36, 58, 77], [0.5, 1, 0.9, 0.45])
        rows.append(body.on_bun(turn, np.full(n, lift), fat * round_ + 0.004 + 0.005 * np.sin(np.radians(t) + k)))
    g.grid("knot", from_head(rows), rigid("head"), caps=(False, True), out=from_head(body.BUN), local=np.column_stack([np.tile(np.radians(t), len(lifts)), np.repeat(lifts / 90, n)]))


def nape(g):
    """The inner side of her hair, seen between ear and neck: soft rolls that end in scallops."""
    b = np.linspace(97, 263, 15)
    roll = np.cos(np.arange(15) * np.pi)
    low = body.rim_v(np.radians(b))
    rows = [body.on_hair(b, np.full(15, 0.200), -0.030), body.on_hair(b, low + 0.045, -0.030 - 0.007 * roll), body.on_hair(b, low - 0.018 - 0.012 * roll, -0.020 - 0.004 * roll)]
    near = body.on_hair(b, np.full(15, 0.150), -0.075)
    inner = from_head(rows)
    towards = from_head(near) - inner
    g.grid("under", inner, rigid("head"), closed=False, out=(inner - towards).reshape(-1, 3), normal=unit(towards).reshape(-1, 3), local=np.column_stack([np.tile(np.arange(15.0), 3), np.repeat([0.0, 0.6, 1.0], 15)]))


def hair(g):
    first = len(g.f)
    without(clerk.hair, "hoop", "under")(g)
    if not g.lod:
        crown(g)
        nape(g)
        # The head bears the hair, so nothing under it ever comes to light.
        g.drop(first, hidden(g, first, 0))


def face_at(turn, v):
    """Her nose is a ball, her cheeks stand out over the smile."""
    p = clerk.face_at(turn, v)
    a = np.abs(p[..., 2])
    lift = 0.0135 * np.exp(-((a / 0.0255) ** 2.6) - (np.abs(np.asarray(v) - 0.1060) / 0.0195) ** 2.6)
    lift = lift + 0.0095 * np.exp(-(((a - 0.076) / 0.030) ** 2) - ((np.asarray(v) - 0.090) / 0.022) ** 2)
    return p + np.stack([lift * step(0.0, 0.45, np.cos(turn)), 0 * lift, 0 * lift], -1)


def wound(g, at, way, r, hold, long=1.0, tip=None):
    """Neck and wrist caps a little smaller, so no edge of them breaks through the skin."""
    if tip is None and hold[0][0] == "torso":
        # The shoulder's raw end sits high, behind the puffed blouse, or raised arms would bare its lower edge.
        side = np.sign(at[2])
        clerk.wound(g, np.array([-0.002, 0.974, 0.1540 * side]), np.array([0.0, 0.0, side]), 0.032, hold)
        return
    if tip is None and hold[0][0].startswith("leg"):
        at, r = at - [0, 0.014, 0], r * 1.15
    if tip is not None or hold[0][0].startswith("foreArm"):
        r *= 0.86
    fitted(g, at, way, r, hold, long, tip)


def ear(g, side):
    """Larger, and further out beside the wide face."""
    first = len(g.v)
    clerk.ear(g, side)
    mid = from_head([-0.004, 0.146, side * 0.120])
    for i in range(first, len(g.v)):
        g.v[i] = (mid + (np.array(g.v[i]) - mid) * [1.16, 1.14, 1.0] + [0, -0.006, 0.012 * side]).tolist()


THROAT = [0, 0]  # the faces of the open neckline
THROAT_ROW, THROAT_TOP = 1.004, 1.032


def shirt(g):
    clerk.shirt(g)
    if not g.lod:
        # In front its upper rings end below the collar, or they would stick out between collar and neck.
        g.v = [[x, y - 0.65 * max(0.0, y - 0.965) * float(step(-0.012, 0.030, x) * step(0.024, 0.045, abs(z))), z] if part == "shirt" else [x, y, z] for part, (x, y, z) in zip(g.part, g.v)]
        # Tucked in: below the waist it lies well behind the apron, or it would come through where she lies on her back.
        for i, (x, y, z) in enumerate(g.v):
            if g.part[i] == "shirt" and y < 0.82:
                k = 1 - float(np.interp(y, [0.56, 0.65, 0.74, 0.82], [0.34, 0.20, 0.11, 0.0]) * (step(-0.03, 0.05, x) if y < 0.70 else step(0.02, 0.08, x)))
                g.v[i] = [x * k, y, z * k]
    if g.lod == 2:
        # Inside the apron's few columns.
        g.v = [[x * 0.92, y, z * 0.92] if part == "shirt" and y < 0.90 else [x, y, z] for part, (x, y, z) in zip(g.part, g.v)]
    for i, (part, (s, v)) in enumerate(zip(g.part, g.local)):
        if part == "collar" and v == 1:
            # Broad leaves with long points, open at the throat.
            tip = np.exp(-((min(s, 1 - s) / 0.10) ** 2))
            x, y, z = g.v[i]
            g.v[i] = [x * 1.04 + 0.009 * tip, y + 0.010 - 0.024 * tip, z * (1.05 + 0.08 * tip)]
    if not g.lod:
        THROAT[:] = [len(g.f), 0]
        # Its last row lies on the neck (`stand`), so throat and chest are one skin.
        z, y = np.array([-0.052, -0.026, 0, 0.026, 0.052]), np.array([0.884, 0.915, 0.945, 0.975, THROAT_ROW, THROAT_TOP])
        # Its upper corners stay behind the collar.
        turn = np.array([[np.arctan2(w * k, 0.105) for w in z] for k in (1, 1, 1, 0.90, 0.66, 0.62)])
        rows = np.array([body.trunk_at(turn[i], np.full(5, h), 0.0045) for i, h in enumerate(y)])
        g.grid("shirt", rows, clerk.trunk_weights, closed=False, out=rows.reshape(-1, 3) * [0, 1, 0], local=np.column_stack([turn.ravel(), y.repeat(5)]))
        THROAT[1] = len(g.f)
        # They lie on the blouse everywhere, or its folds would bite into their edge.
        rows = [i for i, part in enumerate(g.part) if part == "collar" and g.local[i][1] == 1]
        old = np.array([g.v[i] for i in rows])
        new = clerk.laid(g, old, ("shirt",), 0.013)
        way = unit(old - np.column_stack([0 * old[:, 0], 0 * old[:, 0] + 0.90, old[:, 2] * 0.75]))
        need = np.clip(((new - old) * way).sum(1), 0, 0.05)
        # The same lift for neighbours, so the edge runs smoothly.
        wide = np.max([np.roll(np.pad(need, 1, "edge"), k)[1:-1] for k in (-1, 0, 1)], 0)
        soft = np.pad(wide, 1, "edge")
        for i, p in zip(rows, old + way * ((soft[:-2] + 2 * soft[1:-1] + soft[2:]) / 4)[:, None]):
            g.v[i] = p.tolist()


# Thick rolled cuffs above the elbow.
body.SLEEVE = [(*p[:3], p[3] * k, p[4] * k, p[5]) for p, k in zip(clerk.SLEEVE, (1, 1, 1, 0.99, 0.96, 0.92, 0.88, 1.02, 1.01, 0.88, 1))]


def higher(y):
    """The clerk's bib by height, cut lower."""
    y = np.asarray(y, float)
    return np.where(y > 0.69, 0.69 + (y - 0.69) * (BIB - 0.69) / (0.954 - 0.69), y)


FAR = [0]  # the tier being built


def apron_reach(y):
    if FAR[0] == 2:
        # Its one row at the waist closes the back; the clerk's reach there would leave two loose triangles.
        y = np.asarray(y, float) - 0.055 * (np.asarray(y) < 0.75)
    return np.interp(higher(y), SIDES[1], SIDES[0])


def apron_at(t, y, off=0.0):
    return clerk.apron_at(t, higher(y), off)


DRAPE = HERE / "drape.json"


def bearing(points):
    p = np.asarray(points, float)
    return np.arctan2(p[:, 2] / 0.22, p[:, 0] / 0.18)


def front_half(p, row, turn):
    """What drape.py starts from: the front hangs on the thigh and the socket of its own side only (motion/apron.ts, panelSolver) and
    passes into the plain weights of the sides; the left half has the socket of the weapon she never holds."""
    t = float(step(-0.105, 0.105, p[2]))
    share, k, q = float(panel(p[1])), float(step(0.690, 0.612, p[1])), 1 - float(step(64, 92, turn))
    socket = row.pop("backpackSocket", 0.0)
    row |= {"backpackSocket": socket * t, "weaponSocketL": socket * (1 - t)}
    own = {"legR": (1 - share) * t, "legL": (1 - share) * (1 - t), "backpackSocket": share * t, "weaponSocketL": share * (1 - t)}
    body_ = row.get("hip", 0.0) + row.get("torso", 0.0)
    for name in ("hip", "torso"):
        own[name] = (1 - k) * (row.get(name, 0.0) / body_ if body_ > 0.2 else float(name == "hip"))
    return {name: (1 - q) * row.get(name, 0.0) + q * own.get(name, 0.0) * (k if name not in ("hip", "torso") else 1) for name in {**row, **own}}


def hung(points, rows):
    """The weights drape.py solved, for points of the unfitted body; above the hips they pass into the plain ones."""
    d = json.loads(DRAPE.read_text())
    ys, table = np.array(d["y"]), np.array(d["w"])
    a, out = bearing(points), []
    for p, t, row in zip(points, a, rows):
        level = np.array([[np.interp(t, d["a"][k], table[k, :, j]) for j in range(len(d["bones"]))] for k in range(len(ys))])
        w = np.array([np.interp(p[1], ys, level[:, j]) for j in range(len(d["bones"]))])
        k = float(step(ys[-1], ys[-2], p[1]))
        mixed = {name: k * x for name, x in zip(d["bones"], w)}
        for name, x in row:
            mixed[name] = mixed.get(name, 0.0) + (1 - k) * x
        # A socket is set to outweigh its leg: its small share must never be the one that is dropped.
        mixed = sorted(mixed.items(), key=lambda e: -e[1] * (8 if "Socket" in e[0] else 1))[:4]
        whole = sum(x for _, x in mixed)
        out.append([(name, x / whole) for name, x in mixed if x > 0])
    return out


def shape_weights(points):
    """What the sheet is fitted and cut by. The front hangs on both thighs and on her unused backpack socket, which motion/apron.ts (layPanel) steers so that the
    sheet hinges at the waist and lies over her lap; round the sides it passes into the clerk's fitted table."""
    out = []
    for p, row in zip(points, clerk.apron_weights(points)):
        old = dict(row)
        old["hip"] = old.get("hip", 0.0) + old.pop("backpackSocket", 0.0)
        a = np.degrees(np.arctan2(abs(p[2]) / 0.22, p[0] / 0.18))
        # At the hips the sides stay with her, further down they swing with the front.
        q = float(step(*(np.interp(p[1], [0.44, 0.62], e) for e in ((140, 100), (84, 56))), a))
        k = float(step(0.668, 0.560, p[1]))
        t = float(step(-0.150, 0.150, p[2]))
        share = float(panel(p[1]))
        front = {"legR": k * (1 - share) * t, "legL": k * (1 - share) * (1 - t), "backpackSocket": k * share}
        w = {n: q * front.get(n, 0.0) + (1 - q * k) * old.get(n, 0.0) for n in {**old, **front}}
        # The socket is set to outweigh the legs: its small share must never be the one that is dropped.
        w = dict(sorted(w.items(), key=lambda e: -e[1] * (8 if e[0] == "backpackSocket" else 1))[:4])
        whole = sum(w.values())
        out.append([(n, x / whole) for n, x in w.items() if x > 0])
    return out


def spectacles(g, n):
    """Thin round wire, a bridge and arms over the ears; the lenses stay open."""
    R, V, W = friend.RIM_R, friend.RIM_V, friend.RIM_W
    a = np.arange(n) * 2 * np.pi / n
    fine = np.arange(32) * np.pi / 16
    fw, fv = W + np.cos(fine) * R, V + np.sin(fine) * R
    skin = body.face_at(body.turn_of(fw, fv), fv)[:, 0]
    slope = np.polyfit(fw, skin, 1)[0]
    lift = (skin - slope * fw).max() + 0.005
    front = lambda x: slope * x + lift

    def one(side):
        ring = lambda r, d: from_head(np.column_stack([front(W + np.cos(a) * R) + d, V + np.sin(a) * r, side * (W + np.cos(a) * r)]))
        x = W + R
        if g.lod:
            g.grid("glasses", [ring(R - 0.0045, 0), ring(R + 0.0035, 0)], rigid("head"), out=np.tile(from_head([0, V, 0]), (2 * n, 1)))
            arm = from_head([(front(x), V + 0.018, side * x), (front(x), V + 0.007, side * x), (0.010, V + 0.020, side * 0.1440), (0.010, V + 0.010, side * 0.1440)])
            g.add("glasses", arm, [(0, 1, 2), (1, 3, 2)], rigid("head"), out=from_head([0.05, V, 0]))
            return
        t = 0.0031
        core = from_head(np.column_stack([front(W + np.cos(a) * R), V + np.sin(a) * R, side * (W + np.cos(a) * R)]))
        g.grid("glasses", [ring(R - t, 0), ring(R + t * 0.6, t), ring(R + t * 0.6, -t), ring(R - t, 0)], rigid("head"), out=np.tile(core, (4, 1)))
        path = from_head([(front(x), V + 0.010, side * x), (front(x) - 0.030, V + 0.012, side * 0.1330), (0.034, V + 0.015, side * 0.1410), (-0.002, V + 0.020, side * 0.1290)])
        g.grid("glasses", tube(np.column_stack([path, np.full(4, 0.0034), [0.0060, 0.0044, 0.0040, 0.0040]]), 3, start=np.pi / 4, up=(0, 1, 0)), rigid("head"), out=path.repeat(3, 0))

    g.both(one)
    if g.lod == 0:
        x = W - R
        path = from_head([(front(x), V + 0.006, -x), (front(0) + 0.006, V + 0.015, 0), (front(x), V + 0.006, x)])
        g.grid("glasses", tube(np.column_stack([path, np.full(3, 0.0034), np.full(3, 0.0034)]), 3, up=(1, 0, 0)), rigid("head"))


def panel(y):
    """The socket's share of the front by height, as in motion/apron.ts: `upper` at the hip joints, `hem` at the hem. Its inverse is linear,
    so a shift of the whole sheet stays one."""
    return 1 / (1 / 0.50 + (1 / 0.14 - 1 / 0.50) * (np.maximum(y, HEM) - HEM) / (0.566 - HEM))


POCKET = (0.398, 0.550, 1.16)  # foot, mouth, bearing of its sides


def pocket_foot(a):
    """Its lower edge, by share of the half width: round corners."""
    return POCKET[0] + 0.088 * (1 - np.sqrt(1 - np.clip((np.abs(a) - 0.56) / 0.445, 0, 0.995) ** 2))


def apron(g):
    FAR[0] = g.lod
    first = len(g.f)
    without(clerk.apron, "strap", "pouch")(g)
    if not g.lod:
        # Behind the pocket, whose mouth closes against the apron, there is no second sheet: over a bent knee it would come up through it.
        a, y = np.array(g.local, float)[np.array(g.f[first:])].transpose(2, 0, 1)
        behind = (np.abs(a) < POCKET[2] * 0.97) & (y > pocket_foot(a / POCKET[2]) + 0.012) & (y < POCKET[1])
        g.drop(first, behind.all(1) & [g.part[t[0]] == "apron" for t in g.f[first:]])
        # What is left of it there ends just inside the pocket's foot, or its edge would cut through the pocket over a bent knee.
        for i in {i for t in g.f[first:] for i in t if g.part[i] == "apron"}:
            t, h = g.local[i]
            foot = float(pocket_foot(t / POCKET[2]))
            if abs(t) < POCKET[2] * 0.97 and foot + 0.012 < h < 0.53:
                g.v[i] = apron_at(np.array(t), np.array(foot + 0.012), -0.006).tolist()
                g.local[i] = (t, foot + 0.012)
    if g.lod:
        if g.lod == 1:
            spectacles(g, 7)
        return
    spectacles(g, 18)
    # The wide pocket stands off the skirt and moves with it.
    a = np.array([-1, -0.985, -0.93, -0.80, -0.58, -0.27, 0, 0.27, 0.58, 0.80, 0.93, 0.985, 1])
    foot = pocket_foot(a)
    rows, local = [], []
    for k, off in ((0.0, -0.004), (0.03, 0.0130), (0.36, 0.0155), (0.68, 0.0180), (0.97, 0.0200), (1.0, 0.0165), (0.93, -0.008)):
        y = foot + (POCKET[1] - foot) * k
        rim = np.where(np.abs(a) == 1, -0.004, off)
        rows.append([apron_at(np.array(q * POCKET[2]), np.array(h), o) for q, h, o in zip(a, y, rim)])
        local += [(q, k) for q in a]
    rows = np.array(rows)
    out = rows.reshape(-1, 3) * [0, 1, 0]
    out[-len(a):] = rows[-1] * 2 - rows[-1] * [0.5, 1, 0.5] + [0, -0.03, 0]
    g.grid("pouch", rows, shape_weights, closed=False, out=out, local=np.array(local))

    def strap(side):
        # From a brass button on the bib over the shoulder, under the collar, and down across the back to the waist.
        t = 0.60
        p = np.array([apron_at(np.array(t), np.array(0.918), 0.006) * [1, 1, 1], apron_at(np.array(t), np.array(0.948), 0.005), (0.118, 0.914, 0.099), (0.110, 0.950, 0.101), (0.092, 0.988, 0.104), (0.050, 1.020, 0.106), (0.004, 1.030, 0.107), (-0.046, 1.020, 0.100),
                      (-0.098, 0.975, 0.084), (-0.122, 0.900, 0.066), (-0.134, 0.800, 0.056), (-0.136, 0.700, 0.050), (-0.128, 0.640, 0.048)]) * [1, 1, side]
        p[2:] = clerk.laid(g, p[2:], ("shirt", "sleeve"), np.array([0.005, 0.003, -0.001, -0.005, -0.006, -0.003, 0.003, 0.004, 0.004, 0.004, 0.003]))
        way = unit(np.gradient(p, axis=0))
        up = unit(p - [0, 0.90, 0] - np.outer(p[:, 2], [0, 0, 0.9]))
        up[-4:] = [-1, 0, 0]
        up = unit(up - way * (up * way).sum(1)[:, None])
        across = np.array([0, 0, 1.0]) * side
        rows = [p + across * 0.0205 * q + up * h for q, h in ((-1, -0.004), (0, 0.0060), (1, -0.004))]
        m = len(p)
        g.grid("strap", np.array(rows), clerk.trunk_weights, closed=False, out=np.tile(p - up * 0.03, (3, 1)), local=np.column_stack([np.repeat([0, 0.5, 1], m), np.tile(np.linspace(0, 1, m), 3)]))
        middle = (p[0] + p[1]) / 2 - [0, 0.010, 0]
        o = unit(np.array([0.90, 0.10, 0.42 * side]))
        u = unit(np.cross([0, 1, 0], o))
        q = np.arange(9) * 2 * np.pi / 9
        ring = lambda r, h: middle + o * h + (np.cos(q)[:, None] * u + np.sin(q)[:, None] * np.cross(o, u)) * r
        rows = [ring(0.0205, 0.000), ring(0.0215, 0.009), ring(0.0160, 0.0130)]
        g.grid("button", rows, clerk.trunk_weights, caps=(False, True), out=middle - o * 0.03, local=np.vstack([np.column_stack([np.tile(q, 3), np.repeat([1.0, 0.95, 0.72], 9)]), [[0, 0]]]))

    g.both(strap)


def legs(g):
    """No socks, and a flatter seat: it would come through the apron behind her when she sits."""
    without(clerk.legs, "sock")(g)
    for i, part in enumerate(g.part):
        x, y, _ = p = np.asarray(g.v[i], float)
        if part == "pelvis" and x < 0:
            g.v[i] = p * [0.86, 1, 1]
        elif part == "pelvis" and not g.lod:
            g.v[i] = p * [0.58, 1, 0.90]
        elif part == "leg" and g.lod and y > 0.36:
            g.v[i] = p * [0.92 if g.lod == 1 else 0.80, 1, 0.88]
        elif part == "leg" and y > 0.36:
            # Slim under the apron, or a lifted thigh would push through its side.
            middle = np.array([0.0, y, np.sign(p[2]) * 0.088])
            # Flat in front as well: bent, it would come up through the cloth just below the waist.
            thin = [1 - (0.50 if x > 0 else 0.23) * float(step(0.41, 0.49, y)), 1, 1 - 0.08 * float(step(0.355, 0.385, y)) - 0.17 * float(step(0.39, 0.47, y))]
            g.v[i] = middle + (p - middle) * thin
    if g.lod:
        return

    def lid(side):
        # Closes the trouser leg over the boot, or the raw end inside it shows when the foot points down.
        a = np.arange(8) * np.pi / 4
        g.add("leg", np.column_stack([-0.004 + np.cos(a) * 0.066, np.full(8, 0.232), (0.166 + np.sin(a) * 0.060) * side]), [(0, i, i + 1) for i in range(1, 7)], rigid("shin" + body.side_of(side)), np.tile([0.5, 1.0], (8, 1)), out=[0, 0.4, 0.166 * side])

    g.both(lid)


def shoes(g):
    """Work boots: a round scuffed toe on a thick lugged sole, laced up into the turn-ups."""
    n = [13, 5, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / 4 if g.lod == 2 else 0)
    H, T = body.HEEL, body.TOE

    def one(side):
        ring = lambda *r, **m: clerk.boot_ring(t, *r, side=side, **m)
        at = lambda a, h, w=0.0: body.boot_point(np.array(float(a)), float(h), np.array(float(w)), side)
        foot = rigid("foot" + body.side_of(side))
        if g.lod:
            rows = [ring(0.0, H, T, 0.092), ring(0.110, H + 0.004, T - 0.006, 0.090), ring(0.245, H + 0.030, 0.050, 0.054)]
            g.grid("upper", rows if g.lod == 1 else [rows[0], rows[2]], foot, caps=(True, g.lod == 2), out=at(0.03, 0.05))
            return
        boot = len(g.f)
        g.grid("sole", [ring(0.0, H, T, 0.0920), ring(0.040, H - 0.003, T + 0.003, 0.0950), ring(0.047, H + 0.005, T - 0.006, 0.086)], foot, caps=(True, False), out=at(0.03, 0.05))
        upper = [ring(0.044, H + 0.006, T - 0.006, 0.085), ring(0.078, H + 0.001, T + 0.004, 0.0940), ring(0.114, H + 0.002, T - 0.005, 0.0905), ring(0.139, H + 0.004, T - 0.036, 0.0760), ring(0.152, H + 0.006, 0.124, 0.0620, waist=0.02),
                 ring(0.170, H + 0.024, 0.090, 0.0580, waist=0.0), ring(0.252, H + 0.042, 0.054, 0.0560, waist=0.0)]
        g.grid("upper", upper, foot, out=np.vstack([np.tile(at(0.02, 0.07), (5 * n, 1)), np.tile(at(-0.02, 0.18), (2 * n, 1))]))
        first = len(g.f)
        front = lambda h: np.interp(h, [0.139, 0.152, 0.170, 0.252], [0.150, 0.118, 0.089, 0.055])
        for i, h in enumerate((0.146, 0.165, 0.184, 0.203)):
            # Crossed cords, then the knot under the turn-up.
            for sign in (-1, 1) if i < 3 else (1,):
                w = 0.038 - 0.002 * i
                path = [(*at(front(h - 0.008) - 0.008, h - 0.007, -w * sign), 0.0078, 0.0068), (*at(front(h) + 0.0060, h + 0.004 + 0.001 * sign, 0.0), 0.0084, 0.0074), (*at(front(h + 0.012) - 0.008, h + 0.015, w * sign), 0.0078, 0.0068)]
                g.grid("lace", tube(path, 3, up=(0.75, 0.66, 0)), foot)
        if side > 0:
            under.append(hidden(g, first, boot))
        g.drop(first, under[0])

    under = []
    g.both(one)


fitted = body.wound
vars(body).update(wound=wound, ball=lambda g, n, *how: ball(g, 6 if n == 8 else n, *how), radius=radius, rim_v=rim_v, face_at=face_at, ear=ear, lock=lock, shirt=shirt, apron_at=apron_at, apron_reach=apron_reach, apron_weights=shape_weights, apron=apron, shoes=shoes)
# Slimmer above the thigh, or the seat of the jeans would come through the apron when she sits.
vars(body).update(LEG=[(y, x + 0.010 * (y > 0.45), z - 0.006, w * 1.09, d * (0.92 if y > 0.45 else 1.05)) for y, x, z, w, d in clerk.LEG], trunk_at=clerk.trunk_at, blouse_fold=clerk.blouse_fold, far_hair=clerk.far_hair, legs=legs, hair=hair, shell=shell, pencil=lambda g: None)

# ---------------------------------------------------------------- her own rig
OWN = json.loads((paint.CACHE / "mrs-alvarez.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in OWN]
friend.K = {b["name"]: np.array(b["point"], float) for b in OWN}
# Trunk by the clerk's height: height, depth and width on her. Below the hips it follows the legs.
friend.RISE = np.array([
    (0.000, 0.053, 1.04, 1.02), (0.353, 0.406, 1.04, 1.02), (0.566, 0.624, 1.06, 1.05), (0.640, 0.704, 1.10, 1.14), (0.720, 0.785, 1.14, 1.18), (0.800, 0.864, 1.15, 1.17), (0.900, 0.964, 1.14, 1.12), (1.000, 1.070, 1.12, 1.06),
    (1.061, 1.132, 1.16, 1.12), (1.300, 1.371, 1.16, 1.12),
])
friend.WIDE = {"arm": 1.14, "foreArm": 1.36, "leg": 1.05, "shin": 1.05, "hand": 1.24, "foot": (1.0, 1.09)}

# ---------------------------------------------------------------- paint
paint.GAIN |= {"knot": 1.2, "under": 0.6, "throat": 2.4, "apron": 1.45, "pouch": 1.75, "button": 1.6, "shirt": 1.1, "glasses": 0.8, "lace": 0.6, "wound": 0.65, "leg": 1.15, "upper": 1.35}
paint.FAMILY |= {"pouch": "apron", "button": "none"}
paint.CREAM, paint.STRIPE, paint.RED, paint.DENIM = PURPLE, PURPLE * 0.97, GREEN, JEANS
paint.FLESH = np.array([0.826, 0.602, 0.494])
paint.QUALITY = {"mid": 40, "low": 76}
paint.TORN = brush.TORN | {"apron": [((1, 0.425, -0.150), (0.050, 0.022), 0.0130), ((1, 0.690, 0.040), (-0.018, 0.044), 0.0110), ((1, 0.600, -0.060), (0.034, 0.030), 0.0100), ((1, 0.800, -0.040), (0.030, 0.026), 0.0090), ((-1, 0.480, 0.110), (0.040, 0.018), 0.0110)], "shirt": [((-1, 0.850, 0.050), (0.030, 0.022), 0.0060)],
                           "pouch": [((1, 0.440, 0.060), (0.036, 0.030), 0.0120)]}
THREAD = (0.660, 0.560, 0.400)


def hair_paint(target, h, local, kind, normal):
    """The clerk's combed strands in silver: lilac shade between them, warm light at the free ends."""
    c = brush.hair_paint(target, h, local, kind, normal)
    grey = np.clip((c @ paint.LUMA) / 0.225, 0.05, 2.2)[:, None] ** 0.62
    seed, t = np.floor(local[:, 0]), local[:, 1]
    lock_, shell, low = kind == "lock", kind == "hair", kind == "under"
    loose = lock_ & ((seed >= 20) & (seed < 40) | (seed >= 48))
    cols = np.where((seed >= 20) & (seed < 48), 3, 4)
    across = np.where(lock_, (local[:, 0] % 1) * cols / (cols - 1), np.where(shell, local[:, 0] * 1.3 + 0.5 * t, np.where(low, local[:, 0] / 2, local[:, 0] * TWIST / (2 * np.pi))))
    along = np.where(kind == "knot", t * 1.4, t)
    behind = lock_ & (across > 1)
    # The picture's own strands stay as a breath of shade, or the silver would turn to carved wood.
    c = np.clip((c @ paint.LUMA) / 0.225, 0.3, 1.8)[:, None] ** 0.22 * [0.610, 0.570, 0.592]
    # Each roll is lit along its back and falls softly into shade at its sides.
    rim = np.where(lock_, np.abs(np.clip(across, 0, 1) - 0.5) * 2, np.abs(across % 1 - 0.5) * 2)
    c *= (1.11 - 0.30 * step(0.30, 1.05, rim) - 0.10 * behind)[:, None]
    # Broad sheen where a wave turns up to the light.
    c *= (1 + 0.10 * np.sin(along * 8.5 + seed * 1.7 + 2.2 * across))[:, None]
    # Strands wander along it: a few soft partings, and many fine pale and dark hairs.
    x = across * 3.1 + 0.16 * np.sin(along * 6 + seed) + seed * 0.37
    c *= (1 - 0.10 * (0.5 + 0.5 * np.cos(2 * np.pi * x)) ** 3)[:, None]
    q = np.column_stack([across * 22 + 1.2 * np.sin(along * 6 + seed) + seed * 3.3, along * 1.3 + seed, 0 * t])
    hairs = noise(q, 1, 181) + 0.7 * noise(q * [2.1, 1.3, 1], 1, 182)
    c *= (1 + 0.42 * hairs)[:, None]
    mix(c, [0.455, 0.405, 0.440], 0.26 * step(0.10, 0.70, noise(q * [0.35, 0.6, 1], 1, 183)))
    mix(c, [0.800, 0.765, 0.765], 0.42 * step(0.18, 0.55, hairs) * ~behind)
    # The crown faces the sky: as light as the sides it would shine like a bald patch.
    c *= (1 - 0.24 * step(0.55, 0.95, normal[:, 1]) * (kind != "knot"))[:, None]
    # Curls run out in warm light.
    c += (c * [1.12, 1.03, 0.97] - c) * (loose * step(0.35, 1.0, t))[:, None]
    # The hairline under the parted hair is hair, not a dark band.
    mix(c, [0.470, 0.415, 0.435], 0.6 * (shell & (h[:, 0] > 0.02)) * step(0.30, 0.10, t))
    # Between ear and neck the same rolls lie in shade, deeper towards the scalp.
    c[low] *= (0.74 + 0.26 * step(0.2, 1.0, t[low]))[:, None]
    return np.clip(c, 0, 0.90)


def face_paint(h, fear, lod):
    c = brush.face_paint(h, fear, lod)
    v, w = h[:, 1], h[:, 2]
    a = np.abs(w)
    front = step(0.03, 0.08, h[:, 0])
    ruddy = [0.800, 0.300, 0.225]
    mix(c, ruddy, front * 0.45 * np.exp(-(((a - 0.080) / 0.026) ** 2) - ((v - 0.092) / 0.020) ** 2))
    mix(c, ruddy, front * 0.40 * np.exp(-((a / 0.022) ** 4) - ((v - 0.104) / 0.015) ** 4))
    if lod < 2:
        # Lines of a long life: laughter at the eyes, round the smile, and across the brow.
        old = np.zeros(len(h))
        for side in (-1, 1):
            x, y = w * side - body.EYE_W, v - body.EYE_V
            for path in ([(0.036, 0.004, 0.0008), (0.050, 0.010, 0.0012), (0.060, 0.012, 0.0004)], [(0.037, -0.005, 0.0008), (0.051, -0.006, 0.0012), (0.061, -0.010, 0.0004)], [(0.034, -0.013, 0.0008), (0.047, -0.020, 0.0012), (0.054, -0.028, 0.0004)],
                         [(-0.022, -0.031, 0.0006), (0.000, -0.036, 0.0013), (0.024, -0.030, 0.0006)]):
                old = np.maximum(old, 0.65 * stroke(x, y, path))
            old = np.maximum(old, 0.48 * stroke(w * side, v, [(0.024, 0.104, 0.0008), (0.038, 0.090, 0.0016), (0.043, 0.074, 0.0006)]))
        for path in ([(-0.036, 0.211, 0.0005), (0.0, 0.2145, 0.0013), (0.036, 0.211, 0.0005)], [(-0.026, 0.2215, 0.0005), (0.0, 0.2245, 0.0012), (0.026, 0.2215, 0.0005)]):
            old = np.maximum(old, 0.55 * stroke(w, v, path))
        mix(c, [0.520, 0.235, 0.150], front * np.minimum(1, 1.35 * old))
    if fear:
        # Wide open the eyes stay amber.
        for side in (-1, 1):
            ix, iy = w + 0.0065 - side * (body.EYE_W - 0.003), v - body.EYE_V + 0.0005
            r = np.hypot(ix, iy * 0.92) / (0.0165 * [1.0, 1.10, 1.24][lod])
            mix(c, [0.110, 0.050, 0.030], front * step(1.04, 0.97, r) * (r > 0.44) * (c.max(1) < 0.985))
            mix(c, np.array([0.640, 0.330, 0.090]), front * step(0.94, 0.84, r) * step(0.44, 0.54, r) * (c.max(1) < 0.985))
    # Thick grey brows, raised in the middle.
    for side in (-1, 1):
        x, y, up = w * side - body.EYE_W, v - body.EYE_V, (0.010 if fear else 0.0) + 0.003 * (side < 0)
        hairs = 0.85 + 0.30 * np.sin(x * 2300 + y * 1100)
        mask = front * stroke(x, y, [(-0.032, 0.0475 + up, 0.0050), (-0.014, 0.0510 + up, 0.0068), (0.008, 0.0495 + up, 0.0058), (0.030, 0.0395 + up, 0.0020)])
        # The clerk's own brow below it gives way to skin.
        mix(c, paint.FLESH * 0.96, front * (1 - mask) * step(0.0125, 0.0085, np.abs(y - 0.0430 - up)) * step(0.040, 0.032, np.abs(x)) * (c @ paint.LUMA < 0.40))
        c += (np.array([0.370, 0.315, 0.305]) * hairs[:, None] - c) * mask[:, None]
        if lod == 2:
            mix(c, [0.40, 0.22, 0.13], front * line(np.hypot(x - 0.0025, y), friend.RIM_R, 0.0042) * 0.8)
    return c


def sewn_edge(c, edge, along):
    paint.sewn(c, edge, along, THREAD, half=0.0011, pitch=0.0095)


def flower(c, on, x, y, size, turn, tint, petals, heart=YOLK, seed=0):
    """Painted by hand: petals of uneven length, a shade towards the middle, a dotted heart."""
    r, a = np.hypot(x, y) / size, np.arctan2(y, x) + turn
    k = np.floor(a / (2 * np.pi) * petals)
    long = 0.90 + 0.13 * np.sin(k * 2.4 + seed)
    leaf = np.abs(np.sin(a * petals / 2 + np.pi / 2)) if petals % 2 == 0 else np.abs(np.cos(a * petals / 2))
    edge = long * (0.62 + 0.38 * leaf**0.55) - r
    much = on * step(-0.02, 0.05, edge) * step(0.20, 0.34, leaf + 0.6 * (r < 0.5))
    paint_ = np.asarray(tint) * (0.74 + 0.30 * step(0.2, 0.85, r) + 0.08 * np.sin(a * petals * 3))[:, None]
    c += (paint_ - c) * much[:, None]
    if heart is not None:
        mix(c, np.asarray(heart) * 0.62, on * step(0.36, 0.31, r))
        mix(c, heart, on * step(0.30, 0.25, r))


def leaves(c, on, x, y, paths, tint):
    for path in paths:
        mix(c, tint, on * 0.85 * stroke(x, y, path))


def canvas(p, x, y):
    """Green linen: crossed threads, worn a little pale, without the picture's coarse patches."""
    c = np.tile(GREEN, (len(p), 1)) * (1 + 0.13 * noise(p, 8, 61) + 0.09 * noise(p, 34, 62))[:, None]
    c *= (1 + 0.20 * np.sin(x * 2 * np.pi / 0.0105) * np.sin(y * 2 * np.pi / 0.0105) + 0.10 * noise(np.column_stack([x * 40, y * 420, 0 * x]), 1, 63) + 0.10 * noise(np.column_stack([x * 420, y * 40, 0 * x]), 1, 64))[:, None]
    return c


def crochet(c, edge, along, wide=0.0185):
    """Cream lace along an edge at distance 0: scallops, holes and a cord."""
    wave = np.abs(np.sin(along * np.pi / 0.0140))
    lace = step(wide + 0.0010, wide - 0.0010, edge + 0.0030 * (1 - wave)) * (edge > -0.02)
    c *= paint.dark(edge - wide - 0.0015, 0.0030, 0.40)
    c += (LACE * (0.88 + 0.12 * wave)[:, None] - c) * lace[:, None]
    hole = step(0.0024, 0.0014, np.hypot((along + 0.0070) % 0.0140 - 0.0070, edge - wide * 0.58))
    mix(c, LACE * 0.42, lace * hole * 0.85)
    mix(c, LACE * 0.66, lace * line(edge, wide * 0.24, 0.0009))


def dress_paint(target, where, normal, kind, local):
    out = brush.dress_paint(target, where, normal, kind, local)
    rows_of = lambda part: np.flatnonzero(kind == part)
    # ---- blouse: open at the throat, two buttons, stitched placket
    rows = rows_of("shirt")
    p, c = where[rows], out[rows]
    y, z = p[:, 1], np.abs(p[:, 2])
    front = p[:, 0] > 0.02
    half = np.interp(y, [0.905, 0.925, 0.980, 1.002], [0.0, 0.010, 0.034, 0.062])
    fall = np.sin(np.arctan2(p[:, 2], p[:, 0]) * 9 + 9 * y + 3 * noise(p, 6, 171)) * step(0.80, 0.70, y)
    c *= (1 + 0.16 * step(0.1, 1, fall) - 0.26 * step(0.1, 1, -fall))[:, None]
    for path in ([(0.060, 0.900, 0.001), (0.095, 0.850, 0.006), (0.130, 0.830, 0.001)], [(0.110, 0.940, 0.001), (0.125, 0.880, 0.006), (0.150, 0.800, 0.001)]):
        c *= (1 - 0.22 * stroke(z, y, path) + 0.14 * stroke(z, y - 0.011, path))[:, None]
    inner = front & (y > 0.905)
    c *= paint.dark(z - half - 0.0160, 0.0022, 0.40, inner)
    # Collarbones on either side of a soft hollow.
    bone = np.hypot((z - 0.024) / 0.016, (y - 0.990 - 0.25 * (z - 0.024)) / 0.006)
    chest = paint.FLESH * [0.98, 0.90, 0.88] * (1 + 0.05 * noise(p, 40, 173) + 0.07 * np.exp(-(bone**2)) - 0.13 * np.exp(-((z / 0.010) ** 2) - ((y - 0.984) / 0.012) ** 2))[:, None]
    skin = inner * step(0.0025, -0.0025, z - half)
    c += (chest - c) * skin[:, None]
    c *= paint.dark(z - half, 0.0022, 0.35, inner)
    # The placket: a stitched band on either side of the opening, with two small buttons.
    band = z - half
    on = inner & (band > 0) & (y > 0.86)
    mix(c, PURPLE * 1.16, on * step(0.0170, 0.0150, band) * 0.55)
    sewn_edge(c, np.where(on, band - 0.0125, 1), y)
    for h in (0.922, 0.962):
        r = np.hypot(p[:, 2] - np.interp(h, [0.905, 0.925, 0.985], [0.0, 0.010, 0.034]) - 0.012, y - h)
        mix(c, PURPLE * 0.55, front * step(0.0105, 0.0088, r))
        mix(c, [0.600, 0.450, 0.610], front * step(0.0080, 0.0066, r))
    c *= (1 + 0.26 * ~(inner & (z < half)) * np.sin(p[:, 1] * 2 * np.pi / 0.0120) * np.sin(np.arctan2(p[:, 2], p[:, 0]) * 0.15 * 2 * np.pi / 0.0120))[:, None]
    # Tucked in: what a bend bares under the waist looks like the apron.
    mix(c, GREEN * 0.7, step(0.640, 0.632, y))
    out[rows] = c
    for part, much in (("collar", 0.09), ("sleeve", 0.13)):
        rows = rows_of(part)
        out[rows] *= (1 + much * np.sin(where[rows] @ [520.0, 0, 330]) * np.sin(where[rows, 1] * 520))[:, None]
        if part == "collar":
            s, v = local[rows].T
            c, seam = out[rows] * 1.08, np.minimum((1 - v) * 0.17, np.minimum(s, 1 - s) * 0.42)
            mix(c, PURPLE * 1.45, 0.55 * line(np.where(v > 0.68, seam, 1), 0.0085, 0.0022))
            c *= paint.dark(seam, 0.0022, 0.35, v > 0.68)
            out[rows] = c
    # ---- jeans with pale turn-ups
    rows = rows_of("leg")
    p, v, c = where[rows], local[rows, 1] * (len(body.LEG) - 1), out[rows]
    on = v > body.CUFF - 0.5
    # Calm denim: one even colour, a fine twill that runs round the leg, soft folds above the turn-up and at the knee.
    row = np.array(body.LEG[:11])[::-1]
    turn = np.arctan2(p[:, 2] - np.interp(p[:, 1], row[:, 0], row[:, 2]), p[:, 0] - np.interp(p[:, 1], row[:, 0], row[:, 1]))
    twill = np.sin((p[:, 1] + 0.10 * turn) * 2 * np.pi / 0.0140)
    fold = np.sin(p[:, 1] * 120 + 1.5 * np.sin(turn * 2 + 0.6)) * (np.exp(-(((p[:, 1] - 0.300) / 0.030) ** 2)) + 0.4 * np.exp(-(((p[:, 1] - 0.400) / 0.05) ** 2)))
    even = lambda tint: np.tile(tint, (len(rows), 1)) * (1 + 0.07 * twill + 0.05 * noise(p, 60, 170) + 0.05 * noise(p, 9, 172))[:, None]
    c = even(JEANS * [1.14, 1.16, 1.12]) * (1 + 0.10 * fold)[:, None]
    # Worn a little pale where the knee pushes.
    mix(c, JEANS * [1.65, 1.62, 1.40], 0.30 * np.exp(-((turn / 0.8) ** 2) - ((p[:, 1] - 0.355) / 0.055) ** 2))
    # The outer seam, sewn twice.
    out_ = np.where(~on, (turn - np.pi / 2) * 0.095, 1)
    c *= paint.dark(out_, 0.0022, 0.30)
    for off in (-0.0055, 0.0055):
        sewn_edge(c, out_ + off, p[:, 1])
    q = even(TURNUP)
    q *= paint.dark((turn - np.pi / 2) * 0.095, 0.0022, 0.25)
    sewn_edge(q, p[:, 1] - 0.216, turn * 0.10)
    c[on] = q[on]
    c *= paint.dark(v - (body.CUFF - 0.55), 0.35, 0.50) * np.where(v > body.CUFF + 3.4, 0.35, 1)[:, None]
    out[rows] = c
    # Under the cloth in front they are as green as it: a bend that parts it from the waist bares no trousers.
    rows = np.flatnonzero(np.isin(kind, ("pelvis", "leg")) & (where[:, 0] > -0.02))
    c = out[rows]
    mix(c, GREEN * 1.05, step(0.376, 0.382, where[rows, 1]))
    out[rows] = c
    rows = np.flatnonzero((kind == "leg") & (where[:, 0] <= -0.02) & (where[:, 1] > 0.44))
    out[rows] = GREEN * 0.80
    # ---- apron
    rows = rows_of("apron")
    p, (a, y) = where[rows], local[rows].T
    y = higher(y)
    x = a * 0.158
    c = canvas(p, x, y)
    c *= (1 - 0.14 * step(0.7, 1.3, np.abs(a)))[:, None]
    mix(c, GREEN * [1.30, 1.20, 1.05], 0.28 * step(0.0, 0.8, noise(p, 10, 174) + 0.5 * noise(p, 40, 175)))
    rise = body.apron_fold(a, y)
    c *= (1 + 26 * np.minimum(rise, 0) + 16 * np.maximum(rise, 0))[:, None]
    everywhere = np.ones(len(rows))
    leaves(c, everywhere, x, y, [[(0.022, 0.660, 0.0010), (0.030, 0.700, 0.0024), (0.026, 0.740, 0.0010)], [(-0.010, 0.690, 0.0010), (-0.030, 0.720, 0.0030), (-0.040, 0.765, 0.0010)], [(-0.045, 0.760, 0.0010), (-0.056, 0.790, 0.0026), (-0.052, 0.825, 0.0008)],
                                         [(0.052, 0.730, 0.0010), (0.066, 0.745, 0.0036), (0.072, 0.775, 0.0010)], [(0.010, 0.820, 0.0010), (0.000, 0.845, 0.0024), (0.008, 0.858, 0.0008)]], [0.105, 0.165, 0.095])
    flower(c, everywhere, x - 0.026, y - 0.768, 0.0400, 0.2, WHITE, 11)
    flower(c, everywhere, x + 0.046, y - 0.826, 0.0215, 0.5, WHITE * 0.92, 8, seed=2)
    flower(c, everywhere, x + 0.042, y - 0.706, 0.0370, 0.9, POPPY, 6, [0.330, 0.030, 0.035], seed=1)
    flower(c, everywhere, x - 0.070, y - 0.592, 0.0330, 0.1, POPPY, 7, [0.760, 0.420, 0.100], seed=3)
    flower(c, everywhere, x + 0.078, y - 0.596, 0.0290, 0.6, POPPY, 6, [0.330, 0.030, 0.035], seed=4)
    flower(c, everywhere, x + 0.018, y - 0.586, 0.0250, 0.6, WHITE, 9, seed=5)
    waist = np.abs(a) < 2.0
    c *= paint.dark(y - 0.650, 0.0050, 0.42) * paint.dark(y - 0.624, 0.0050, 0.42)
    mix(c, GREEN * [1.45, 1.30, 1.15], 0.35 * line(y, 0.637, 0.0095))
    side, hem, top = (body.apron_reach(local[rows, 1]) - np.abs(a)) * 0.158, y - HEM, BIB - y
    sewn_edge(c, hem - 0.0110, a * 0.18)
    c *= paint.dark(hem - 0.0170, 0.0030, 0.22)
    sewn_edge(c, np.where(waist, top - 0.0270, 1), x)
    bib = np.minimum(side, top)
    crochet(c, np.where((y > 0.655) & (np.abs(a) < 1.75), bib, 1.0), np.where(side < top, y, x))
    sewn_edge(c, np.where(y < 0.60, side - 0.0100, 1), y)
    out[rows] = c
    # ---- its inside, which shows where the cloth folds over
    rows = rows_of("lining")
    out[rows] = GREEN * 1.45 * (1 + 0.15 * noise(where[rows], 40, 179))[:, None]
    # ---- its pocket
    rows = rows_of("pouch")
    p, (q, k) = where[rows], local[rows].T
    x = q * POCKET[2] * 0.170
    foot = pocket_foot(q)
    y = foot + (POCKET[1] - foot) * np.clip(k, 0, 1)
    c = canvas(p, x, y) * 1.04
    mix(c, GREEN * [1.35, 1.22, 1.05], 0.45 * step(0.1, 0.6, noise(p, 10, 176) + 0.5 * noise(p, 40, 177)))
    everywhere = np.ones(len(rows))
    leaves(c, everywhere, x, y, [[(0.060, 0.440, 0.0010), (0.040, 0.452, 0.0034), (0.030, 0.475, 0.0010)], [(-0.060, 0.450, 0.0010), (-0.042, 0.462, 0.0034), (-0.034, 0.484, 0.0010)], [(0.004, 0.436, 0.0010), (-0.006, 0.456, 0.0028), (-0.002, 0.480, 0.0010)],
                                         [(0.140, 0.470, 0.0010), (0.128, 0.492, 0.0040), (0.132, 0.520, 0.0010)], [(-0.148, 0.470, 0.0010), (-0.138, 0.494, 0.0036), (-0.146, 0.520, 0.0010)]], [0.105, 0.165, 0.095])
    flower(c, everywhere, x - 0.088, y - 0.486, 0.0385, 0.3, WHITE, 11, seed=6)
    flower(c, everywhere, x + 0.094, y - 0.486, 0.0375, 0.0, WHITE, 10, seed=7)
    flower(c, everywhere, x + 0.002, y - 0.500, 0.0220, 0.4, POPPY, 6, [0.330, 0.030, 0.035], seed=8)
    under = np.minimum((1 - np.abs(q)) * POCKET[2] * 0.170, y - foot)
    crochet(c, np.where(k < 0.97, np.minimum(under, POCKET[1] - y), 1), np.where((1 - np.abs(q)) * 0.19 < np.minimum(y - foot, POCKET[1] - y), y, x))
    # Its thickness is folded cloth in shade, no second band of lace.
    c[k < 0.022] = GREEN * 0.72
    c *= np.where(k > 1.01, 0.35, 1)[:, None]
    out[rows] = c
    # ---- brass and copper
    rows = rows_of("button")
    r = local[rows, 1]
    c = np.tile([0.560, 0.360, 0.150], (len(rows), 1)) * (1 + 0.30 * noise(where[rows], 60, 178))[:, None]
    mix(c, [0.830, 0.610, 0.320], line(r, 0.88, 0.10) * 0.8)
    mix(c, [0.250, 0.140, 0.060], line(r, 0.62, 0.07) + step(0.22, 0.12, r))
    out[rows] = c
    rows = rows_of("glasses")
    out[rows] = np.array([0.440, 0.290, 0.160]) * (1 + 0.22 * noise(where[rows], 40, 156) + 0.45 * step(0.2, 0.9, normal[rows, 1]))[:, None]
    return out


def shoe_paint(target, out, where, normal, kind):
    """Brown leather, scuffed pale on the toe; a stitched welt over a lugged sole."""
    rows = np.flatnonzero(np.isin(kind, ("upper", "sole", "lace")))
    p, k = where[rows], kind[rows]
    c0, s0 = np.cos(body.YAW), np.sin(body.YAW)
    x, z, y = p[:, 0] - J["footR"][0], p[:, 2] - J["footR"][2], p[:, 1]
    a, w = x * c0 + z * s0, -x * s0 + z * c0
    c = np.tile(HIDE, (len(rows), 1)) * (1 + 0.26 * noise(p, 12, 91) + 0.16 * noise(p, 50, 92))[:, None]
    toe = step(0.070, 0.115, a)
    # The cap is worn pale where it meets the light, with rubbed patches that run out softly.
    mix(c, [0.520, 0.355, 0.245], 0.60 * toe * step(0.15, 0.95, normal[rows, 1]))
    mix(c, [0.640, 0.455, 0.325], 0.80 * toe * step(-0.15, 0.60, noise(p, 24, 95) + 0.7 * noise(p, 75, 96) + 0.3 * (normal[rows, 1] - 0.3)))
    for sx in ((0.112, 0.020, 0.018), (0.140, -0.018, 0.022), (0.150, 0.030, 0.014), (0.124, -0.040, 0.016), (0.102, -0.010, 0.013), (0.132, 0.046, 0.012)):
        scratch = [(sx[0] - sx[2], sx[1] - 0.008, 0.0006), (sx[0], sx[1], 0.0015), (sx[0] + sx[2], sx[1] + 0.006, 0.0005)]
        mix(c, [0.180, 0.090, 0.055], 0.8 * (y > 0.09) * stroke(a, w, [(i, j, 1.5 * k) for i, j, k in scratch]))
        mix(c, [0.680, 0.470, 0.320], 0.6 * (y > 0.09) * stroke(a, w - 0.0022, scratch))
    # Toe cap, eyelet stays, tongue, heel counter.
    cap = a - 0.078 - 2.2 * w**2 + 0.30 * np.clip(0.10 - y, 0, 1)
    c *= paint.dark(cap, 0.0030, 0.50, y < 0.160)
    sewn_edge(c, np.where(y < 0.160, cap - 0.0075, 1), w + y)
    stay = (cap < 0) & (a > 0.0) & (y > 0.128)
    c *= paint.dark(np.abs(w) - 0.0260, 0.0025, 0.55, stay)
    c *= (1 - 0.30 * stay * step(0.0260, 0.0230, np.abs(w)))[:, None]
    for h in (0.144, 0.162, 0.180, 0.200):
        mix(c, [0.110, 0.060, 0.045], stay * step(0.0042, 0.0028, np.hypot(np.abs(w) - 0.0345, y - h)))
    heel = a + 0.050 + 0.30 * (y - 0.10)
    c *= paint.dark(heel, 0.0026, 0.40, y < 0.165)
    sewn_edge(c, np.where(y < 0.165, heel + 0.0060, 1), y)
    c *= paint.dark(y - 0.050, 0.0045, 0.55)
    c *= (0.62 + 0.38 * step(0.250, 0.205, y))[:, None]
    sole = k == "sole"
    q = np.tile([0.235, 0.135, 0.085], (len(rows), 1)) * (1 + 0.25 * noise(p, 26, 98))[:, None]
    round_ = np.arctan2(w, a - 0.04) * 0.115
    lug = (y < 0.027) * step(0.0080, 0.0062, np.abs((round_ % 0.0230) - 0.0115))
    q *= (1 - 0.80 * lug)[:, None]
    q *= paint.dark(y - 0.0240, 0.0018, 0.50)
    mix(q, [0.780, 0.570, 0.330], step(0.0024, 0.0014, np.abs(y - 0.0400)) * ((round_ % 0.0110) < 0.0072) * 0.85)
    c[sole] = q[sole]
    lace = k == "lace"
    c[lace] = (np.array([0.640, 0.500, 0.340]) * (1 + 0.30 * noise(p, 120, 99) + 0.14 * np.sin((a + w) * 2 * np.pi / 0.006))[:, None])[lace]
    out[rows] = c


def near_tier(b, uv):
    """The clerk's young arms grow old: freckles, creases across the wrist, veins and folded knuckles."""
    done = brush.near_tier(b, uv)
    rows = np.flatnonzero(np.isin(done[3], ("arm", "finger")))
    p, n, finger = done[1][rows], done[2][rows], done[3][rows] == "finger"
    _, wrist, d, thumb, back = body.hand_frame(1)
    q = (p - wrist) / body.HAND
    along, a, top = q @ d, q @ thumb, step(0.0, 0.5, n @ back)
    skin = 1 + 0.10 * noise(p, 34, 185) + 0.09 * noise(p, 130, 186)
    skin -= 0.07 * step(0.34, 0.60, noise(p, 62, 187)) * (~finger)
    wave = along + 0.0030 * np.sin(a * 90)
    for at, much in ((-0.006, 0.12), (0.004, 0.09), (-0.030, 0.05)):
        skin -= much * np.exp(-(((wave - at) / 0.0022) ** 2)) * ~finger
    for e in (0.0330, 0.0115, -0.0110, -0.0315):
        r = np.hypot((a - e) / 0.0085, (along - 0.064) / 0.0085)
        skin += top * ~finger * (0.08 * np.exp(-(r**2)) - 0.09 * np.exp(-(((r - 1.25) / 0.30) ** 2)))
        skin -= top * ~finger * 0.10 * np.exp(-(((a - e * (0.45 + 9 * np.clip(along, 0, 0.06))) / 0.0026) ** 2)) * step(0.010, 0.030, along) * step(0.058, 0.048, along)
    for c in (done[4], done[5]):
        c[rows] = np.clip(c[rows] * np.clip(skin, 0.5, 1.3)[:, None] ** np.array([0.8, 1.1, 1.2]), 0, 1)
    # Down the front the neck passes into the chest without the clerk's dark ring.
    neck, chest = done[3] == "neck", (done[3] == "shirt") & (done[1][:, 0] > 0.02) & (done[1][:, 1] > 1.010) & (np.abs(done[1][:, 2]) < 0.030)
    skin = (done[3] == "shirt") & (done[1][:, 0] > 0.02) & (done[1][:, 1] > 0.99) & (np.abs(done[1][:, 2]) < np.interp(done[1][:, 1], [0.980, 1.002], [0.034, 0.062]))
    up = step(0.990, 1.030, done[1][skin, 1])[:, None]
    y, x = done[1][neck, 1], done[1][neck, 0]
    for c in (done[4], done[5]):
        # One tone where they meet, falling into shade under the chin.
        meet = np.median(c[chest], 0) * [0.93, 0.89, 0.87]
        c[skin] += (meet - c[skin]) * up
        q = c[neck]
        mix(q, meet, step(1.110, 1.045, y) * step(-0.02, 0.030, x))
        c[neck] = q
    return done


def far_tier(b, uv, near):
    done = brush.far_tier(b, uv, near)
    kind = done[3]
    for c in (done[4], done[5]):
        c[kind == "hair"] = 0.60 * c[kind == "hair"] + 0.40 * c[kind == "hair"].mean(0)
        c[kind == "under"] = paint.grade(np.array([0.500, 0.455, 0.475]))
        c[kind == "glasses"] = paint.grade(np.array([0.440, 0.290, 0.160]))
        if b.lod == 2:
            # Rolls and strands on the few faces of her hair, darker towards the nape.
            head = kind == "hair"
            h = paint.to_head(done[1][head])
            roll = np.sin(h[:, 1] * 95 + 14 * h[:, 0] + 9 * np.abs(h[:, 2]))
            c[head] *= (0.80 + 0.15 * roll + 0.10 * noise(h, 30, 188) - 0.22 * step(0.24, 0.08, h[:, 1]))[:, None]
            # Its few columns leave the back open: what shows there is apron too.
            c[np.isin(kind, ("pelvis", "shirt", "leg")) & (done[1][:, 1] < 0.655) & (done[1][:, 1] > 0.44)] = paint.grade(GREEN * 0.85)
    # Out here the pocket is paint on the apron: its own colours, not the shaded cloth behind it.
    outside = (near[2] * unit(near[1] * [1, 0, 1])).sum(1) > 0.2
    pocket = (near[6] == "pouch") & outside
    flat = lambda p: np.column_stack([bearing(p) * 0.17, p[:, 1]])
    rows = np.flatnonzero((kind == "apron") & (done[1][:, 1] < POCKET[1] + 0.02))
    far, i = cKDTree(flat(near[1][pocket])).query(flat(done[1][rows]), k=6)
    on = far[:, 0] < 0.004
    for c in (done[4], done[5]):
        c[rows[on]] = near[4][pocket][i[on]].mean(1)
    return done


def turned(colour, where, kind, near, claw):
    """Her hair takes on a rusty pink and the blouse a fouler red once she has turned."""
    colour = colour.copy()
    colour[np.isin(kind, paint.HAIR)] *= [1.03, 0.95, 0.93]
    colour[np.isin(kind, ("shirt", "sleeve", "collar"))] *= [1.18, 0.92, 0.88]
    # The bare throat in the open blouse rots with the rest of her skin.
    throat = (kind == "shirt") & (where[:, 0] > 0) & (where[:, 1] > 0.90) & (colour[:, 0] > colour[:, 2] * 1.5)
    colour[throat] = np.array([0.330, 0.390, 0.320]) * (1 + 0.5 * noise(where[throat], 30, 190))[:, None]
    sick, eyes = brush.turned(colour, where, kind, near, claw)
    # Under a leg that is gone the seat is raw flesh.
    raw = (kind == "pelvis") & (where[:, 1] < 0.590)
    sick[raw] = np.array([0.430, 0.040, 0.045]) * (1 + 0.9 * noise(where[raw], 38, 197) + 0.5 * noise(where[raw], 110, 198))[:, None]
    # Her clothes keep their colours: no bright flesh or bone painted over them, only dark old blood.
    gear = np.isin(kind, ("shirt", "strap", "bow", "apron", "pouch", "lining", "sleeve", "collar")) & ~throat
    # Where the throat runs onto the neck it has the neck's colour.
    top, neck = np.flatnonzero(throat & (where[:, 1] > 0.985)), (kind == "neck") & (where[:, 0] > 0.02)
    if neck.any():
        q = sick[top]
        mix(q, np.median(sick[neck], 0), step(0.985, 1.026, where[top, 1]))
        sick[top] = q
    glare = gear & (sick.max(1) > colour.max(1) + 0.10)
    sick[glare] = colour[glare] * [0.62, 0.50, 0.48]
    fresh = gear & (sick[:, 0] > 0.36) & (sick[:, 0] > sick[:, 1] * 2.4) & (colour[:, 0] < colour[:, 1] * 1.9)
    sick[fresh] = np.array([0.300, 0.030, 0.032]) * (1 + 0.6 * noise(where[fresh], 40, 196))[:, None]
    rows = np.flatnonzero(kind == "face")
    q, h = sick[rows], paint.to_head(where[rows])
    v, w = h[:, 1], h[:, 2]
    a, front = np.abs(w), h[:, 0] > 0.03
    skin = np.array([0.455, 0.535, 0.440]) * (1 + 0.16 * noise(where[rows], 40, 191) + 0.16 * noise(where[rows], 14, 192))[:, None]
    lit = eyes[rows]
    # Bruised hollows round the eyes, not a black mask: dark at the lids, dying away inside the spectacles.
    r = np.hypot((a - body.EYE_W) / 1.15, v - body.EYE_V)
    socket = front & (r < 0.047) & (q.max(1) < 0.30) & ~lit
    bruise = skin * 1.0
    mix(bruise, [0.300, 0.170, 0.190], step(0.042, 0.024, r))
    mix(bruise, [0.090, 0.035, 0.045], step(0.027, 0.018, r))
    q[socket] = bruise[socket]
    # The blood round her mouth is smeared, not a painted ring.
    reach = np.hypot(w / 0.050, (v - 0.070) / 0.034)
    red = front & (q[:, 0] > q[:, 1] * 2.2) & ~lit & (r > 0.030)
    keep = step(-0.10, 0.30, 0.9 - reach + 1.1 * noise(where[rows], 30, 193) + 0.7 * noise(where[rows], 90, 194))
    q[red] = (skin + (q * [0.80, 1, 1] - skin) * (0.15 + 0.85 * keep)[:, None])[red]
    for side, x, y in ((1, 0.080, 0.104), (1, 0.092, 0.090), (-1, 0.078, 0.092), (-1, 0.050, 0.205)):
        # Open cuts on cheeks and brow.
        path = [(x - 0.012, y + 0.016, 0.0010), (x, y, 0.0042), (x + 0.010, y - 0.018, 0.0010)]
        mix(q, [0.300, 0.130, 0.120], 0.8 * front * stroke(w * side, v, [(i, j, k + 0.0030) for i, j, k in path]))
        mix(q, [0.330, 0.020, 0.025], front * stroke(w * side, v, path))
    sick[rows] = q
    # Dirt and old blood lie in patches with soft edges on her hands.
    rows = np.flatnonzero(np.isin(kind, ("arm", "finger")))
    q = sick[rows]
    red = (q[:, 0] > q[:, 1] * 1.6) & (claw[rows, 0] < 0.3)
    q[red] = q[red] * 0.55 + np.array([0.330, 0.300, 0.250]) * 0.45 * (1 + 0.7 * noise(where[rows], 60, 195))[red, None]
    sick[rows] = q
    return sick, eyes


vars(paint).update(near_tier=near_tier, hair_paint=hair_paint, face_paint=face_paint, dress_paint=dress_paint, shoe_paint=shoe_paint, far_tier=far_tier, turned=turned, stripes=lambda *a, **k: None)


def held_by(row, part):
    """The joint a point goes with when a limb is cut off: the front of the apron stays with her, its back goes
    with the thigh and bares the raw end."""
    if any(name == "backpackSocket" for name, _ in row):
        return "backpackSocket"
    return max(row, key=lambda q: q[1] * (part not in ("apron", "lining") or not q[0].startswith("shin")))[0]


def drape(b):
    """The finished cloth moves by the solved weights; its shape at rest and its cuts keep the plain ones."""
    rows = np.flatnonzero(np.isin(b.part, ("apron", "pouch", "lining")))
    for i, w in zip(rows, hung(b.v[rows], [b.w[i] for i in rows])):
        # The joint it is cut off with must bear some of it.
        owner, w = held_by(b.w[i], b.part[i]), dict(w)
        if w.get(owner, 0) < 0.02:
            w.pop(owner, None)
            if len(w) == 4:
                w.pop(min(w, key=w.get))
            whole = sum(w.values()) / 0.98
            w = {name: x / whole for name, x in w.items()} | {owner: 0.02}
        b.w[i] = list(w.items())


def stand(b):
    """The skin of the throat runs up onto the neck. The collar stands clear of the stout neck all round: only its inner foot dips into the skin."""
    tri = b.v[b.f[b.part[b.f[:, 0]] == "neck"]]
    e1, e2 = tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]

    def reach(y, a):
        """How far out the neck comes at this height and bearing."""
        way, t = np.array([np.cos(a), 0.0, np.sin(a)]), np.array([0.0, y, 0.0]) - tri[:, 0]
        h, c = np.cross(way, e2), np.cross(t, e1)
        det = (e1 * h).sum(1)
        det = np.where(np.abs(det) < 1e-12, 1, det)
        u, w, far = (t * h).sum(1) / det, c @ way / det, (e2 * c).sum(1) / det
        return far[(u >= 0) & (w >= 0) & (u + w <= 1) & (far > 0)].max(initial=0)

    for i in np.flatnonzero((b.part == "shirt") & (b.local[:, 1] == THROAT_TOP)):
        a = np.arctan2(b.v[i, 2], b.v[i, 0])
        least = reach(THROAT_TOP, a) - 0.0015
        b.v[i] = [np.cos(a) * least, THROAT_TOP, np.sin(a) * least]
        # It is lit like the neck and turns with it: no edge between the two.
        b.n[i] = [np.cos(a), 0.0, np.sin(a)]
        b.w[i] = [("torso", 0.58), ("head", 0.42)]
    below = (b.part == "shirt") & (b.local[:, 1] == THROAT_ROW)
    b.n[below] = unit(b.n[below] * [1, 0.45, 1])
    for i in np.flatnonzero((b.part == "collar") & (b.local[:, 1] < 0.9)):
        x, y, z = b.v[i]
        a, foot = np.arctan2(z, x), b.local[i, 1] == 0
        # Its edge runs straight between two points while the neck has corners: the widest nearby counts.
        least = reach(y, a) - 0.006 if foot else max(reach(y, a + q) for q in np.radians([-16, -8, 0, 8, 16])) + (0.005 if b.local[i, 1] < 0.5 else 0.014)
        if foot or np.hypot(x, z) < least:
            b.v[i] = [np.cos(a) * least, y, np.sin(a) * least]


def main():
    near = None
    for lod in range(3):
        b = body.sculpt(lod)
        # A stout neck, fullest under the chin.
        neck = b.part == "neck"
        b.v[neck] *= np.column_stack([1 + 0.26 * step(0.99, 1.05, b.v[neck, 1])] * 3) * [1, 0, 1] + [0, 1, 0]
        if lod == 0:
            stand(b)
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())))
        v, n = friend.refit(b)
        print("   ", v.min(0).round(3), v.max(0).round(3))
        if "--shape" in sys.argv:
            continue
        kinds = b.part.copy()
        if lod == 0:
            # The open neckline is painted finer than the rest of the blouse.
            b.part[np.unique(b.f[slice(*THROAT)])] = "throat"
        uv = paint.unwrap(b, paint.SIZE[lod])
        b.part = kinds
        done = paint.near_tier(b, uv) if lod == 0 else paint.far_tier(b, uv, near)
        near = near or done
        used, where, _, kind, calm, fear, _, claw = done
        path = paint.WEB / f"skin.mrs-alvarez.lod{lod}.webp"
        paint.tiers(path, lod, used, where, kind, calm, fear, claw)
        print("   ", [path.with_suffix(s).stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")
        owner = [NAMES.index(held_by(row, part)) for row, part in zip(b.w, b.part)]
        drape(b)
        flat = [(i, NAMES.index(name), w) for i, row in enumerate(b.w) for name, w in row]
        up = uv * [0.5, -1] + [0, 1]
        np.savez(paint.CACHE / f"mrs-alvarez.lod{lod}.npz", owner=owner, v=v, f=b.f, uv=up.reshape(-1, 2), w=np.array(flat), role=b.role, n=n)


if __name__ == "__main__":
    main()
