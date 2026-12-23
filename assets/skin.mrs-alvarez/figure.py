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
_spec = importlib.util.spec_from_file_location("glasses_figure", ROOT / "assets/skin.civilian-woman-b/figure.py")
friend = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(friend)

J, from_head = body.J, body.from_head
PURPLE, GREEN, LACE = np.array([0.475, 0.325, 0.490]), np.array([0.310, 0.365, 0.265]), np.array([0.790, 0.725, 0.640])
JEANS, TURNUP, HIDE = np.array([0.225, 0.235, 0.325]), np.array([0.410, 0.440, 0.520]), np.array([0.315, 0.205, 0.145])
WHITE, YOLK, POPPY = np.array([0.900, 0.860, 0.790]), np.array([0.850, 0.560, 0.120]), np.array([0.640, 0.075, 0.070])

# ---------------------------------------------------------------- shape: tables
body.HEAD = 1.14
body.HAND = 1.12
body.FACE = [
    # height, half width, front, back: a round face with full cheeks over a soft chin
    (0.028, 0.040, 0.112, -0.050), (0.034, 0.064, 0.137, -0.080), (0.044, 0.087, 0.153, -0.095), (0.062, 0.109, 0.165, -0.105), (0.088, 0.127, 0.174, -0.115),
    (0.118, 0.134, 0.177, -0.125), (0.150, 0.134, 0.175, -0.130), (0.188, 0.130, 0.172, -0.135), (0.230, 0.121, 0.163, -0.130), (0.280, 0.104, 0.146, -0.115),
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
    ([(10, 0.338, 0.000), (50, 0.330, 0.038), (84, 0.300, 0.036), (116, 0.296, 0.040), (148, 0.322, 0.010)], 0.056),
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
    ([(60, 0.196, 0.012), (66, 0.158, 0.030), (62, 0.126, 0.018), (70, 0.102, 0.036)], 0.0200),
    ([(98, 0.140, 0.006), (110, 0.102, 0.046), (102, 0.066, 0.034), (112, 0.044, 0.062)], 0.0360),
    ([(118, 0.134, 0.006), (131, 0.092, 0.050), (121, 0.052, 0.036), (131, 0.024, 0.068)], 0.0390),
    ([(146, 0.128, 0.006), (136, 0.084, 0.050), (148, 0.042, 0.038), (140, 0.012, 0.070)], 0.0390),
    ([(164, 0.132, 0.008), (174, 0.086, 0.052), (162, 0.040, 0.038), (171, 0.010, 0.072)], 0.0400),
    ([(106, 0.190, 0.020), (118, 0.154, 0.064), (130, 0.126, 0.060), (122, 0.100, 0.088)], 0.0310),
]
body.LOOSE = _curls + [([(-a - 3, v - 0.004, d) for a, v, d in rows], w) for rows, w in _curls]
body.BUN, body.BUN_R, body.LEAN = np.array([-0.222, 0.296, 0.0]), np.array([0.122, 0.112, 0.128]), 0.80
body.WOUND = [
    ([(150, -40), (100, -20), (50, 0), (0, 10), (-50, 4), (-96, -14)], 0.040),
    ([(-150, -34), (-100, 4), (-50, 28), (0, 40), (60, 36), (112, 10)], 0.040),
    ([(60, -44), (20, -26), (-26, -20), (-70, -26), (-112, -38)], 0.036),
    ([(-60, 52), (-120, 38), (180, 24), (130, 4), (90, -20)], 0.042),
    ([(100, 30), (100, 60), (100, 90), (100, 118), (100, 150)], 0.050),
    ([(120, 44), (60, 68), (-40, 66), (-110, 40), (-150, 4)], 0.038),
    ([(130, -62), (180, -44), (-130, -62)], 0.044), ([(165, -18), (-165, -32), (-110, -40)], 0.038),
    # Ends that work loose from the knot.
    ([(-70, 20), (-100, 6), (-124, -22), (-116, -52)], 0.026), ([(80, 24), (106, 4), (128, -24), (118, -54)], 0.026),
]
body.HEEL, body.TOE = -0.112, 0.194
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
    """The parted hair leaves her brow free."""
    a = np.degrees(np.abs((turn + np.pi) % (2 * np.pi) - np.pi))
    return clerk.rim_v(turn) + np.interp(a, [0, 34, 62, 84], [0.022, 0.020, 0.008, 0])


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
        steps, how = 7, how | {"high": 0.55, "ends": (0.55, 0.04), "belly": (0.25, 0.70)}
    else:
        steps, how = 7 if n < 7 else 6, how | {"high": 0.34}
    clerk.lock(g, path, width, seed, steps, **how)


def face_at(turn, v):
    """Her nose is a ball, her cheeks stand out over the smile."""
    p = clerk.face_at(turn, v)
    a = np.abs(p[..., 2])
    lift = 0.0095 * np.exp(-((a / 0.0215) ** 2.2) - (np.abs(np.asarray(v) - 0.1060) / 0.0165) ** 2.2)
    lift = lift + 0.0060 * np.exp(-(((a - 0.076) / 0.030) ** 2) - ((np.asarray(v) - 0.090) / 0.022) ** 2)
    return p + np.stack([lift * step(0.0, 0.45, np.cos(turn)), 0 * lift, 0 * lift], -1)


def wound(g, at, way, r, hold, long=1.0, tip=None):
    """Neck and wrist caps a little smaller, so no edge of them breaks through the skin."""
    if tip is None and hold[0][0] == "torso":
        # The shoulder's raw end sits high, behind the puffed blouse, or raised arms would bare its lower edge.
        side = np.sign(at[2])
        clerk.wound(g, np.array([-0.002, 0.984, 0.1555 * side]), np.array([0.0, 0.0, side]), 0.029, hold)
        return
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


def shirt(g):
    clerk.shirt(g)
    for i, (part, (s, v)) in enumerate(zip(g.part, g.local)):
        if part == "collar" and v == 1:
            # Broad leaves with long points, open at the throat.
            tip = np.exp(-((min(s, 1 - s) / 0.10) ** 2))
            x, y, z = g.v[i]
            g.v[i] = [x * 1.05 + 0.014 * tip, y + 0.007 - 0.034 * tip, z * (1.05 + 0.10 * tip)]


def higher(y):
    """The clerk's bib by height, cut lower."""
    y = np.asarray(y, float)
    return np.where(y > 0.69, 0.69 + (y - 0.69) * (BIB - 0.69) / (0.954 - 0.69), y)


def apron_reach(y):
    return np.interp(higher(y), SIDES[1], SIDES[0])


def apron_at(t, y, off=0.0):
    return clerk.apron_at(t, higher(y), off)


def apron_weights(points):
    """Seated, the clerk's longer thighs carry this much cloth forward; here a part of it stays with the leg."""
    out = []
    for p, row in zip(points, clerk.apron_weights(points)):
        w = dict(row)
        held = 0.5 * w.pop("backpackSocket", 0.0)
        if held:
            leg = "legR" if p[2] > 0 else "legL"
            w["backpackSocket"], w[leg] = held, w.get(leg, 0.0) + held
            w = dict(sorted(w.items(), key=lambda q: -q[1])[:4])
            whole = sum(w.values())
            w = {name: k / whole for name, k in w.items()}
        out.append(list(w.items()))
    return out


POCKET = (0.398, 0.550, 1.16)  # foot, mouth, bearing of its sides


def pocket_foot(a):
    """Its lower edge, by share of the half width: round corners."""
    return POCKET[0] + 0.060 * np.clip((np.abs(a) - 0.62) / 0.38, 0, 1) ** 2.4


def apron(g):
    without(clerk.apron, "strap", "pouch")(g)
    if g.lod:
        if g.lod == 1:
            friend.spectacles(g, 5)
        return
    friend.spectacles(g, 12)
    # The wide pocket stands off the skirt and moves with it.
    a = np.array([-1, -0.985, -0.90, -0.70, 0, 0.70, 0.90, 0.985, 1])
    foot = pocket_foot(a)
    rows, local = [], []
    for k, off in ((0.0, -0.004), (0.03, 0.0130), (0.50, 0.0165), (0.97, 0.0200), (1.0, 0.0165), (0.93, 0.004)):
        y = foot + (POCKET[1] - foot) * k
        rim = np.where(np.abs(a) == 1, -0.004, off)
        rows.append([apron_at(np.array(q * POCKET[2]), np.array(h), o) for q, h, o in zip(a, y, rim)])
        local += [(q, k) for q in a]
    rows = np.array(rows)
    out = rows.reshape(-1, 3) * [0, 1, 0]
    out[-len(a):] = rows[-1] * 2 - rows[-1] * [0.5, 1, 0.5] + [0, -0.03, 0]
    g.grid("pouch", rows, apron_weights, closed=False, out=out, local=np.array(local))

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
        rows = [p + across * 0.0190 * q + up * h for q, h in ((-1, -0.006), (-0.90, 0.0045), (0.90, 0.0045), (1, -0.006))]
        m = len(p)
        g.grid("strap", np.array(rows), clerk.trunk_weights, closed=False, out=np.tile(p - up * 0.03, (4, 1)), local=np.column_stack([np.repeat([0, 0.06, 0.94, 1], m), np.tile(np.linspace(0, 1, m), 4)]))
        middle = (p[0] + p[1]) / 2 - [0, 0.010, 0]
        o = unit(np.array([0.90, 0.10, 0.42 * side]))
        u = unit(np.cross([0, 1, 0], o))
        q = np.arange(7) * 2 * np.pi / 7
        ring = lambda r, h: middle + o * h + (np.cos(q)[:, None] * u + np.sin(q)[:, None] * np.cross(o, u)) * r
        rows = [ring(0.0205, 0.000), ring(0.0215, 0.009), ring(0.0160, 0.0130)]
        g.grid("button", rows, clerk.trunk_weights, caps=(False, True), out=middle - o * 0.03, local=np.vstack([np.column_stack([np.tile(q, 3), np.repeat([1.0, 0.95, 0.72], 7)]), [[0, 0]]]))

    g.both(strap)


def legs(g):
    """No socks, and a flatter seat: it would come through the apron behind her when she sits."""
    without(clerk.legs, "sock")(g)
    for i, part in enumerate(g.part):
        x, y, _ = p = np.asarray(g.v[i], float)
        if part == "pelvis" and x < 0:
            g.v[i] = p * [0.86, 1, 1]
        elif part == "leg" and g.lod and y > 0.36:
            g.v[i] = p * [0.92 if g.lod == 1 else 0.80, 1, 0.88]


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
            rows = [ring(0.0, H, T, 0.084), ring(0.104, H + 0.004, T - 0.006, 0.083), ring(0.245, H + 0.030, 0.050, 0.054)]
            g.grid("upper", rows if g.lod == 1 else [rows[0], rows[2]], foot, caps=(True, g.lod == 2), out=at(0.03, 0.05))
            return
        g.grid("sole", [ring(0.0, H, T, 0.0845), ring(0.040, H - 0.003, T + 0.003, 0.0875), ring(0.047, H + 0.005, T - 0.006, 0.079)], foot, caps=(True, False), out=at(0.03, 0.05))
        upper = [ring(0.044, H + 0.006, T - 0.006, 0.078), ring(0.074, H + 0.001, T + 0.003, 0.0850), ring(0.106, H + 0.002, T - 0.003, 0.0830), ring(0.134, H + 0.004, T - 0.026, 0.0720), ring(0.152, H + 0.006, 0.124, 0.0620, waist=0.02),
                 ring(0.170, H + 0.024, 0.090, 0.0580, waist=0.0), ring(0.252, H + 0.042, 0.054, 0.0560, waist=0.0)]
        g.grid("upper", upper, foot, out=np.vstack([np.tile(at(0.02, 0.07), (5 * n, 1)), np.tile(at(-0.02, 0.18), (2 * n, 1))]))
        front = lambda h: np.interp(h, [0.134, 0.152, 0.170, 0.252], [0.150, 0.118, 0.089, 0.055])
        for i, h in enumerate((0.146, 0.165, 0.184, 0.203)):
            # Crossed cords, then the knot under the turn-up.
            for sign in (-1, 1) if i < 3 else (1,):
                w = 0.038 - 0.002 * i
                path = [(*at(front(h - 0.008) - 0.008, h - 0.007, -w * sign), 0.0062, 0.0058), (*at(front(h) + 0.0055, h + 0.004 + 0.001 * sign, 0.0), 0.0066, 0.0062), (*at(front(h + 0.012) - 0.008, h + 0.015, w * sign), 0.0062, 0.0058)]
                g.grid("lace", tube(path, 3, up=(0.75, 0.66, 0)), foot)

    g.both(one)


fitted = body.wound
vars(body).update(wound=wound, ball=lambda g, n, lifts, grow=1.0, sink=0.0: clerk.ball(g, n, lifts, grow * 1.07, sink), radius=radius, rim_v=rim_v, face_at=face_at, ear=ear, lock=lock, shirt=shirt, apron_at=apron_at, apron_reach=apron_reach, apron_weights=apron_weights, apron=apron, shoes=shoes)
# Slimmer above the thigh, or the seat of the jeans would come through the apron when she sits.
vars(body).update(LEG=[(y, x + 0.010 * (y > 0.45), z - 0.006, w * 1.09, d * (0.92 if y > 0.45 else 1.05)) for y, x, z, w, d in clerk.LEG], trunk_at=clerk.trunk_at, blouse_fold=clerk.blouse_fold, far_hair=clerk.far_hair, legs=legs, hair=without(clerk.hair, "hoop"), shell=lambda g, n, rows, relief: clerk.shell(g, 15, rows, relief), pencil=lambda g: None)

# ---------------------------------------------------------------- her own rig
OWN = json.loads((paint.CACHE / "mrs-alvarez.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in OWN]
friend.K = {b["name"]: np.array(b["point"], float) for b in OWN}
# Trunk by the clerk's height: height, depth and width on her. Below the hips it follows the legs.
friend.RISE = np.array([
    (0.000, 0.053, 1.04, 1.02), (0.353, 0.406, 1.04, 1.02), (0.566, 0.624, 1.06, 1.05), (0.640, 0.704, 1.08, 1.10), (0.720, 0.785, 1.10, 1.10), (0.800, 0.862, 1.10, 1.08), (0.900, 0.958, 1.08, 1.03), (1.000, 1.054, 1.04, 0.98),
    (1.061, 1.117, 1.04, 1.02), (1.300, 1.356, 1.04, 1.02),
])
friend.WIDE = {"arm": 1.04, "foreArm": 1.16, "leg": 1.02, "shin": 1.02, "hand": 1.10, "foot": (1.0, 1.0)}

# ---------------------------------------------------------------- paint
paint.GAIN |= {"pouch": 1.35, "button": 1.6, "shirt": 1.15, "glasses": 1.0, "lace": 0.6}
paint.FAMILY |= {"pouch": "apron", "button": "none"}
paint.CREAM, paint.STRIPE, paint.RED, paint.DENIM = PURPLE, PURPLE * 0.97, GREEN, JEANS
paint.FLESH = np.array([0.830, 0.565, 0.430])
paint.QUALITY = {"mid": 32, "low": 76}
paint.TORN = brush.TORN | {"apron": [((1, 0.470, -0.150), (0.030, 0.020), 0.0075), ((1, 0.690, 0.040), (-0.012, 0.030), 0.0060), ((-1, 0.480, 0.110), (0.030, 0.014), 0.0080)]}
THREAD = (0.660, 0.560, 0.400)


def hair_paint(target, h, local, kind, normal):
    """The clerk's combed strands in silver: lilac shade between them, warm light at the free ends."""
    c = brush.hair_paint(target, h, local, kind, normal)
    grey = np.clip((c @ paint.LUMA) / 0.225, 0.05, 2.2)[:, None] ** 0.90
    seed, t = np.floor(local[:, 0]), local[:, 1]
    lock_ = kind == "lock"
    free = lock_ * ((seed >= 20) & (seed < 40) | (seed >= 48)) * step(0.35, 1.0, t)
    c = grey * [0.565, 0.520, 0.535]
    c += (grey * [0.640, 0.555, 0.510] - c) * free[:, None]
    # Every roll is several strands: grooves that wander along it, single pale and dark hairs between them.
    across = np.where(lock_, (local[:, 0] % 1) * 4 / 3, np.where(kind == "hair", local[:, 0] * 1.6 + 0.6 * t, t * 2.2))
    along = np.where(kind == "knot", local[:, 0], t)
    x = across * 3.4 + 0.30 * np.sin(along * 5 + seed) + seed * 0.37
    groove = np.exp(-(((x % 1 - 0.5) / 0.13) ** 2))
    q = np.column_stack([across * 26 + seed, along * 1.5, 0 * t])
    hairs = noise(q, 1, 181) + 0.8 * noise(q * [2.3, 1.4, 1], 1, 182)
    c *= (1 - 0.40 * groove + 0.32 * hairs)[:, None]
    mix(c, [0.780, 0.735, 0.720], 0.55 * step(0.22, 0.50, hairs) * (1 - groove))
    mix(c, [0.215, 0.165, 0.195], 0.80 * step(0.60, 0.25, grey[:, 0]))
    # The hairline under the parted hair is hair, not a dark band.
    root = (kind == "hair") * step(0.30, 0.10, t) * (h[:, 0] > 0.02)
    mix(c, [0.470, 0.415, 0.425], 0.75 * root)
    c[kind == "under"] = [0.360, 0.310, 0.325]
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
            old = np.maximum(old, 0.75 * stroke(w * side, v, [(0.024, 0.104, 0.0008), (0.038, 0.090, 0.0016), (0.043, 0.074, 0.0006)]))
        for path in ([(-0.036, 0.211, 0.0005), (0.0, 0.2145, 0.0013), (0.036, 0.211, 0.0005)], [(-0.026, 0.2215, 0.0005), (0.0, 0.2245, 0.0012), (0.026, 0.2215, 0.0005)]):
            old = np.maximum(old, 0.55 * stroke(w, v, path))
        mix(c, [0.560, 0.280, 0.185], front * old)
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
    half = np.interp(y, [0.905, 0.925, 0.985, 1.040], [0.0, 0.010, 0.034, 0.050])
    fall = np.sin(np.arctan2(p[:, 2], p[:, 0]) * 9 + 9 * y + 3 * noise(p, 6, 171)) * step(0.80, 0.70, y)
    c *= (1 + 0.16 * step(0.1, 1, fall) - 0.26 * step(0.1, 1, -fall))[:, None]
    for path in ([(0.060, 0.900, 0.001), (0.095, 0.850, 0.006), (0.130, 0.830, 0.001)], [(0.110, 0.940, 0.001), (0.125, 0.880, 0.006), (0.150, 0.800, 0.001)]):
        c *= (1 - 0.22 * stroke(z, y, path) + 0.14 * stroke(z, y - 0.011, path))[:, None]
    inner = front & (y > 0.905)
    c *= paint.dark(z - half - 0.0160, 0.0022, 0.40, inner)
    mix(c, paint.FLESH * [0.84, 0.72, 0.68], inner * step(0.0025, -0.0025, z - half))
    c *= paint.dark(z - half, 0.0022, 0.35, inner)
    # Tucked in: what a bend bares under the waist looks like the apron.
    mix(c, GREEN * 0.7, step(0.640, 0.632, y))
    out[rows] = c
    for part in ("collar", "sleeve"):
        rows = rows_of(part)
        out[rows] *= (1 + 0.10 * np.sin(where[rows] @ [900.0, 0, 500]) * np.sin(where[rows, 1] * 900))[:, None]
    # ---- jeans with pale turn-ups
    rows = rows_of("leg")
    p, v, c = where[rows], local[rows, 1] * (len(body.LEG) - 1), out[rows]
    on = v > body.CUFF - 0.5
    twill = np.sin((p[:, 1] + 0.7 * p[:, 2]) * 2 * np.pi / 0.0075)
    c *= (1 + 0.07 * twill)[:, None]
    q = np.tile(TURNUP, (len(rows), 1)) * (1 + 0.20 * noise(p, 12, 172) + 0.12 * noise(p, 60, 173) + 0.07 * twill)[:, None]
    sewn_edge(q, p[:, 1] - 0.216, np.arctan2(p[:, 2] - 0.165, p[:, 0]) * 0.10)
    c[on] = q[on]
    c *= paint.dark(v - (body.CUFF - 0.55), 0.35, 0.55) * np.where(v > body.CUFF + 3.4, 0.35, 1)[:, None]
    out[rows] = c
    # ---- apron
    rows = rows_of("apron")
    p, (a, y) = where[rows], local[rows].T
    y = higher(y)
    x = a * 0.158
    c = paint.apron_cloth(target, p, x, y)
    mix(c, GREEN * [1.35, 1.22, 1.05], 0.45 * step(0.1, 0.6, noise(p, 10, 174) + 0.5 * noise(p, 40, 175)))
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
    out[rows] = GREEN * 0.62 * (1 + 0.15 * noise(where[rows], 40, 179))[:, None]
    # ---- its pocket
    rows = rows_of("pouch")
    p, (q, k) = where[rows], local[rows].T
    x = q * POCKET[2] * 0.170
    foot = pocket_foot(q)
    y = foot + (POCKET[1] - foot) * np.clip(k, 0, 1)
    c = paint.apron_cloth(target, p, x, y) * 1.04
    mix(c, GREEN * [1.35, 1.22, 1.05], 0.45 * step(0.1, 0.6, noise(p, 10, 176) + 0.5 * noise(p, 40, 177)))
    everywhere = np.ones(len(rows))
    leaves(c, everywhere, x, y, [[(0.060, 0.440, 0.0010), (0.040, 0.452, 0.0034), (0.030, 0.475, 0.0010)], [(-0.060, 0.450, 0.0010), (-0.042, 0.462, 0.0034), (-0.034, 0.484, 0.0010)], [(0.004, 0.436, 0.0010), (-0.006, 0.456, 0.0028), (-0.002, 0.480, 0.0010)],
                                         [(0.140, 0.470, 0.0010), (0.128, 0.492, 0.0040), (0.132, 0.520, 0.0010)], [(-0.148, 0.470, 0.0010), (-0.138, 0.494, 0.0036), (-0.146, 0.520, 0.0010)]], [0.105, 0.165, 0.095])
    flower(c, everywhere, x - 0.088, y - 0.486, 0.0385, 0.3, WHITE, 11, seed=6)
    flower(c, everywhere, x + 0.094, y - 0.486, 0.0375, 0.0, WHITE, 10, seed=7)
    flower(c, everywhere, x + 0.002, y - 0.500, 0.0220, 0.4, POPPY, 6, [0.330, 0.030, 0.035], seed=8)
    under = np.minimum((1 - np.abs(q)) * POCKET[2] * 0.170, y - foot)
    crochet(c, np.where(k < 0.97, np.minimum(under, POCKET[1] - y), 1), np.where((1 - np.abs(q)) * 0.19 < np.minimum(y - foot, POCKET[1] - y), y, x))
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
    out[rows] = np.array([0.400, 0.205, 0.125]) * (1 + 0.22 * noise(where[rows], 40, 156) + 0.45 * step(0.2, 0.9, normal[rows, 1]))[:, None]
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
    mix(c, [0.530, 0.375, 0.270], 0.65 * toe * step(-0.15, 0.45, noise(p, 16, 95) + 0.5 * noise(p, 60, 96) + 0.4 * (normal[rows, 1] - 0.3)))
    for sx in ((0.112, 0.020, 0.016), (0.140, -0.018, 0.020), (0.150, 0.030, 0.012), (0.124, -0.040, 0.014)):
        scratch = [(sx[0] - sx[2], sx[1] - 0.008, 0.0006), (sx[0], sx[1], 0.0015), (sx[0] + sx[2], sx[1] + 0.006, 0.0005)]
        mix(c, [0.180, 0.090, 0.055], 0.8 * (y > 0.09) * stroke(a, w, scratch))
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
    lug = (y < 0.022) * step(0.0055, 0.0042, np.abs((round_ % 0.0230) - 0.0115))
    q *= (1 - 0.62 * lug)[:, None]
    q *= paint.dark(y - 0.0240, 0.0018, 0.50)
    mix(q, [0.780, 0.570, 0.330], step(0.0024, 0.0014, np.abs(y - 0.0400)) * ((round_ % 0.0110) < 0.0072) * 0.85)
    c[sole] = q[sole]
    lace = k == "lace"
    c[lace] = (np.array([0.640, 0.500, 0.340]) * (1 + 0.30 * noise(p, 120, 99) + 0.14 * np.sin((a + w) * 2 * np.pi / 0.006))[:, None])[lace]
    out[rows] = c


def far_tier(b, uv, near):
    done = brush.far_tier(b, uv, near)
    kind = done[3]
    for c in (done[4], done[5]):
        c[kind == "hair"] = 0.60 * c[kind == "hair"] + 0.40 * c[kind == "hair"].mean(0)
        c[kind == "under"] = paint.grade(np.array([0.430, 0.375, 0.390]))
        c[kind == "glasses"] = paint.grade(np.array([0.400, 0.215, 0.135]))
        if b.lod == 2:
            # Its few columns leave the back open: what shows there is apron too.
            c[np.isin(kind, ("pelvis", "shirt", "leg")) & (done[1][:, 1] < 0.655) & (done[1][:, 1] > 0.44)] = paint.grade(GREEN * 0.85)
    # Out here the pocket is paint on the apron: its own colours, not the shaded cloth behind it.
    pocket = near[6] == "pouch"
    rows = np.flatnonzero((kind == "apron") & (done[1][:, 1] < POCKET[1] + 0.02))
    far, i = cKDTree(near[1][pocket]).query(done[1][rows], k=6)
    on = far[:, 0] < 0.026
    for c in (done[4], done[5]):
        c[rows[on]] = near[4][pocket][i[on]].mean(1)
    return done


def turned(colour, where, kind, near, claw):
    """Her hair takes on a rusty pink and the blouse a fouler red once she has turned."""
    colour = colour.copy()
    colour[np.isin(kind, paint.HAIR)] *= [1.03, 0.95, 0.93]
    colour[np.isin(kind, ("shirt", "sleeve", "collar"))] *= [1.18, 0.92, 0.88]
    return brush.turned(colour, where, kind, near, claw)


vars(paint).update(hair_paint=hair_paint, face_paint=face_paint, dress_paint=dress_paint, shoe_paint=shoe_paint, far_tier=far_tier, turned=turned, stripes=lambda *a, **k: None)


def main():
    near = None
    for lod in range(3):
        b = body.sculpt(lod)
        # A stout neck, fullest under the chin.
        neck = b.part == "neck"
        b.v[neck] *= np.column_stack([1 + 0.20 * step(0.99, 1.05, b.v[neck, 1])] * 3) * [1, 0, 1] + [0, 1, 0]
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())))
        v, n = friend.refit(b)
        print("   ", v.min(0).round(3), v.max(0).round(3))
        if "--shape" in sys.argv:
            continue
        uv = paint.unwrap(b, paint.SIZE[lod])
        done = paint.near_tier(b, uv) if lod == 0 else paint.far_tier(b, uv, near)
        near = near or done
        used, where, _, kind, calm, fear, _, claw = done
        path = paint.WEB / f"skin.mrs-alvarez.lod{lod}.webp"
        paint.tiers(path, lod, used, where, kind, calm, fear, claw)
        print("   ", [path.with_suffix(s).stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")
        flat = [(i, NAMES.index(name), w) for i, row in enumerate(b.w) for name, w in row]
        # The shin carries the apron's hem, but a cut shin leaves the cloth with the thigh.
        cloth = ("apron", "lining", "pouch")
        owner = [NAMES.index(max(row, key=lambda q: q[1] * (part not in cloth or not q[0].startswith("shin")))[0]) for row, part in zip(b.w, b.part)]
        up = uv * [0.5, -1] + [0, 1]
        np.savez(paint.CACHE / f"mrs-alvarez.lod{lod}.npz", owner=owner, v=v, f=b.f, uv=up.reshape(-1, 2), w=np.array(flat), role=b.role, n=n)


if __name__ == "__main__":
    main()
