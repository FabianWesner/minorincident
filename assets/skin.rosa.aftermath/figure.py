"""Rosa, on the paramedic's body: only what differs from her is modelled and painted here.

    sh tools/blender/figures/reuse/stage.sh rosa.aftermath paramedic

Face, ears, arms, gloves, sleeves, shirt, pack, belt, trousers and pockets, their weights and the paint and tier pipeline are
the paramedic's own functions. New are the tousled copper bob, the plaster and the look of the face, the open pointed collar,
the plain straps with stitched patches, the cap-toed boots and the raw ends. All of it is drawn on the paramedic's joints;
`refit` then moves the finished body onto Rosa's own rig, which stands wider and has a longer trunk.
"""

import json
from pathlib import Path
import sys
from types import SimpleNamespace

import numpy as np
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "assets/skin.paramedic"), str(ROOT / "tools/blender/figures")]
import paint  # noqa: E402
import sculpt as body  # noqa: E402
from authored import between, line, mix, noise, rigid, step, stroke, tube, unit  # noqa: E402

medic, brush = SimpleNamespace(**vars(body)), SimpleNamespace(**vars(paint))
NAME = "rosa.aftermath"
J, from_head = body.J, body.from_head

# ---------------------------------------------------------------- shape: tables
body.FACE = [
    # height, half width, front, back: a slim jaw under wide cheekbones
    (0.028, 0.026, 0.116, -0.050), (0.034, 0.043, 0.140, -0.080), (0.044, 0.060, 0.156, -0.095), (0.062, 0.081, 0.168, -0.105), (0.088, 0.103, 0.175, -0.115),
    (0.118, 0.118, 0.178, -0.125), (0.150, 0.123, 0.176, -0.130), (0.188, 0.123, 0.173, -0.135), (0.230, 0.117, 0.164, -0.130), (0.280, 0.102, 0.146, -0.115),
]
body.HEEL, body.TOE = -0.094, 0.186
UP = 0.208


def smile(w):
    """A small closed smile, pulled up at her right corner."""
    q = np.asarray(w) / body.MOUTH_W
    return body.MOUTH_V - 0.005 + 0.0065 * q**2 + 0.0032 * q


# ---------------------------------------------------------------- hair
def rim_v(turn):
    a = np.degrees(np.abs((turn + np.pi) % (2 * np.pi) - np.pi))
    return np.interp(a, [0, 30, 52, 66, 80, 100, 112, 130, 180], [0.240, 0.232, 0.210, 0.190, 0.194, 0.188, 0.110, 0.050, 0.026])


def radius(turn, v):
    c = np.cos(turn)
    r = np.sqrt(np.clip(1 - ((v - body.HAIR_V) / np.where(np.asarray(v) > body.HAIR_V, UP, 0.330)) ** 2, 0.0, 1))
    return body.spow(r, 0.90), np.where(c > 0, 0.196, 0.178), 0.146


# Bearing (0 ahead, positive to her right), height, distance from the scalp; then half width.
# Everything springs from a whorl on the crown, swings out in an S and flicks its tip.
FRINGE = [
    ([(-46, 0.360, -0.006), (-16, 0.362, 0.026), (14, 0.336, 0.044), (38, 0.292, 0.046), (56, 0.246, 0.038), (65, 0.206, 0.040), (58, 0.180, 0.054)], 0.044),
    ([(-40, 0.352, -0.006), (-14, 0.340, 0.028), (8, 0.300, 0.040), (27, 0.254, 0.038), (39, 0.216, 0.032), (35, 0.190, 0.032), (22, 0.180, 0.038)], 0.040),
    ([(-34, 0.344, -0.006), (-19, 0.318, 0.026), (-6, 0.276, 0.034), (6, 0.236, 0.030), (12, 0.204, 0.025), (7, 0.176, 0.025), (-3, 0.163, 0.031)], 0.028),
    ([(-38, 0.350, -0.006), (-30, 0.316, 0.030), (-22, 0.270, 0.036), (-13, 0.230, 0.032), (-12, 0.202, 0.026), (-21, 0.182, 0.032)], 0.030),
    ([(-48, 0.358, -0.006), (-46, 0.324, 0.034), (-44, 0.272, 0.044), (-35, 0.228, 0.038), (-34, 0.196, 0.032), (-46, 0.172, 0.040)], 0.038),
    ([(-60, 0.362, -0.006), (-70, 0.334, 0.034), (-74, 0.280, 0.050), (-62, 0.222, 0.046), (-57, 0.168, 0.036), (-62, 0.122, 0.036), (-73, 0.100, 0.044)], 0.043),
    ([(58, 0.330, -0.006), (68, 0.300, 0.034), (78, 0.250, 0.046), (69, 0.200, 0.036), (70, 0.150, 0.032), (80, 0.106, 0.040), (74, 0.076, 0.056)], 0.036),
    ([(56, 0.240, 0.004), (62, 0.200, 0.026), (66, 0.160, 0.022), (59, 0.122, 0.018), (54, 0.098, 0.026)], 0.0165),
    ([(-54, 0.240, 0.004), (-60, 0.190, 0.026), (-68, 0.140, 0.022), (-62, 0.092, 0.020), (-68, 0.058, 0.030)], 0.0175),
]


def around():
    """Three layers behind the ears, the upper ones shorter; neighbours lean apart and no two tips sit level."""
    out, dice = [], np.random.default_rng(11)
    for first, last, count, heights, offs, sway, width in (
        (100, 260, 4, (0.150, 0.095, 0.045, 0.012, 0.004), (-0.004, 0.030, 0.026, 0.036, 0.062), 9, 0.050),
        (92, 268, 6, (0.300, 0.232, 0.160, 0.110, 0.088, 0.098), (-0.004, 0.050, 0.062, 0.052, 0.064, 0.092), 8, 0.062),
        (76, 296, 7, (0.362, 0.336, 0.284, 0.232, 0.190, 0.172, 0.186), (-0.012, 0.034, 0.066, 0.070, 0.062, 0.070, 0.090), 9, 0.066),
    ):
        for i, turn in enumerate(np.linspace(first, last, count)):
            # The outermost turn back, away from the face.
            lean = 1 if i % 2 or i == count - 1 else -1
            turn, lift = turn + dice.uniform(-4, 4), dice.uniform(-0.016, 0.014)
            shape = np.array([-0.5, -0.6, 0.2, 0.7, 0.2, -0.8, -1.7])[-len(heights):] if len(heights) > 5 else np.array([0, 0.7, 0.2, -0.8, -1.9])
            path = [(turn + sway * lean * s, v + lift * (k > 0), o) for k, (s, v, o) in enumerate(zip(shape, heights, offs))]
            out.append((path, width * dice.uniform(0.92, 1.08)))
    return out


# Fat curls that spring off the crown, roll over its edge and flick up.
TUFTS = [
    ([(a - 26 * k, 0.356, 0.000), (a - 14 * k, 0.348, 0.052), (a, 0.318, 0.078), (a + 16 * k, 0.284, 0.084), (a + 30 * k, 0.272, 0.096), (a + 38 * k, 0.284, 0.118)], w)
    for a, k, w in ((28, 1, 0.044), (112, -1, 0.046), (-150, 1, 0.046), (-62, -1, 0.046))
]


# Thin strands that part from the big locks and break their outline.
WISPS = [
    [(-20, 0.300, 0.046), (0, 0.262, 0.054), (15, 0.226, 0.048), (19, 0.200, 0.048), (10, 0.184, 0.058)],
    [(20, 0.300, 0.056), (44, 0.260, 0.064), (58, 0.222, 0.054), (74, 0.202, 0.068)],
    [(-44, 0.290, 0.052), (-57, 0.250, 0.062), (-53, 0.205, 0.056), (-64, 0.176, 0.066)],
    [(70, 0.262, 0.056), (84, 0.200, 0.068), (81, 0.150, 0.054), (92, 0.118, 0.066), (104, 0.122, 0.088)],
    [(-78, 0.262, 0.056), (-92, 0.200, 0.070), (-88, 0.150, 0.056), (-98, 0.112, 0.066), (-110, 0.116, 0.088)],
    [(20, 0.340, 0.050), (52, 0.322, 0.082), (76, 0.292, 0.094), (90, 0.282, 0.112)],
    [(-110, 0.340, 0.050), (-78, 0.322, 0.082), (-52, 0.294, 0.092), (-38, 0.284, 0.110)],
    [(-170, 0.340, 0.050), (152, 0.322, 0.084), (128, 0.292, 0.094), (114, 0.284, 0.114)],
]


def swept(rows):
    """As the paramedic's, with a higher crown."""
    r = np.array(rows, float)
    return medic.on_hair(r[:, 0], r[:, 1] + 0.024 * step(0.25, 0.35, r[:, 1]), r[:, 2])


def lock(g, path, width, seed):
    """A full wave with a rounded back; it narrows late, into a bent point."""
    n, big = round(seed * 100), width > 0.02
    medic.lock(g, swept(path), width, seed, steps=6 if n in (7, 8) or 9 <= n < 13 else 7 if n < 19 and n > 12 else 8, cols=4 if big else 3, high=0.46, ends=(0.60, 0.03), belly=(0.24, 0.56))


def hair(g):
    inside = from_head([body.HAIR_U, 0.15, 0])
    if g.lod:
        far_hair(g, inside)
        return
    n, ks = 14, (-0.02, 0.22, 0.50, 0.78)
    t = np.arange(n) * 2 * np.pi / n
    rows = []
    for k in ks:
        low = rim_v(t)
        v = low + (0.384 - low) * np.sin(np.clip(k, 0, 1) * np.pi / 2)
        rows.append(medic.on_hair(np.degrees(t), v, np.full(n, 0.006 if k > 0 else -0.022)))
    g.grid("hair", from_head(rows), rigid("head"), caps=(False, True), out=inside, local=np.column_stack([np.tile(t, len(ks)), np.repeat(np.array(ks, float), n)]))
    # A combed mass fills the locks behind the ears; it shows between them.
    b = np.array([98, 122, 150, 180, 210, 238, 262.0])
    vs = (0.330, 0.190, 0.030)
    mass = np.array([medic.on_hair(b, v, np.interp(np.abs(b - 180), [0, 60, 82], off)) for v, off in zip(vs, ((0.026, 0.026, 0.012), (0.046, 0.050, 0.016), (0.012, 0.012, 0.002)))])
    core = np.array([[body.HAIR_U, v, 0] for v in vs for _ in b])
    points = from_head(mass)
    g.grid("hair", points, rigid("head"), closed=False, out=from_head(core), normal=unit(points.reshape(-1, 3) - from_head(core)), local=np.column_stack([np.tile(np.radians(b), 3), np.repeat([0.9, 0.5, 0.1], 7)]))
    # Its dark inner side, towards the neck.
    b = np.array([98, 135, 180, 225, 262.0])
    inner = from_head([medic.on_hair(b, v, off) for v, off in ((0.190, -0.008), (0.012, 0.004))])
    middle = np.tile(from_head([[body.HAIR_U, 0.08, 0]]), (10, 1))
    g.grid("under", inner, rigid("head"), closed=False, out=2 * inner.reshape(-1, 3) - middle, normal=unit(middle - inner.reshape(-1, 3)))
    for i, (path, w) in enumerate(FRINGE + around() + TUFTS):
        lock(g, path, w, 0.01 * i)
    for i, path in enumerate(WISPS):
        medic.lock(g, swept(path), 0.0165, 0.01 * (i + 50), steps=5, cols=3, high=0.62, ends=(0.40, 0.03), belly=(0.30, 0.60))


def far_hair(g, inside):
    """The outline of the locks in one shell: fringe over the brow, uneven tips round the neck."""
    if g.lod == 1:
        turns = [-6, 34, 70, 94, 120, 146, 172, -156, -128, -98, -72, -38]
        rows = [medic.on_hair(turns, [0.196, 0.202, 0.110, 0.196, 0.020, 0.070, 0.014, 0.070, 0.016, 0.190, 0.110, 0.192], [0.018, 0.030, 0.034, 0.024, 0.066, 0.040, 0.064, 0.040, 0.066, 0.024, 0.036, 0.026]),
                medic.on_hair(turns, [0.300, 0.290, 0.266, 0.262, 0.200, 0.206, 0.190, 0.206, 0.200, 0.262, 0.262, 0.290], [0.034, 0.044, 0.052, 0.054, 0.076, 0.064, 0.080, 0.064, 0.076, 0.056, 0.054, 0.044]),
                medic.on_hair(turns, np.full(12, 0.352), 0.034)]
    else:
        turns = [0, 58, 94, 124, 180, -124, -94, -58]
        rows = [medic.on_hair(turns, [0.190, 0.140, 0.196, 0.018, 0.030, 0.018, 0.196, 0.140], [0.020, 0.032, 0.022, 0.062, 0.050, 0.062, 0.022, 0.032]),
                medic.on_hair(turns, [0.296, 0.272, 0.260, 0.200, 0.196, 0.200, 0.260, 0.268], [0.038, 0.050, 0.052, 0.076, 0.080, 0.076, 0.052, 0.050]),
                medic.on_hair(turns, np.full(8, 0.350), 0.034)]
    n = len(turns)
    t = np.radians(turns)
    first = len(g.v)
    g.grid("hair", from_head(rows), rigid("head"), caps=(False, True), out=inside, local=np.column_stack([np.tile(t, 3), np.repeat([0.1, 0.5, 0.9], n)]))
    g.v[first + 3 * n] = (np.array(g.v[first + 3 * n]) + from_head([0, 0.030, 0]) - from_head(np.zeros(3))).tolist()
    under = np.vstack([from_head(rows[0]), from_head([[0.03, 0.150, 0]])])
    g.add("under", under, [(i, (i + 1) % n, n) for i in range(n) if 100 < abs(turns[i]) and 100 < abs(turns[(i + 1) % n])], rigid("head"), out=from_head([0, 0.34, 0]), normal=np.tile(unit(np.array([0.8, -0.6, 0])), (n + 1, 1)))
    if g.lod == 1:
        for i, k in ((0, 0.040), (len(FRINGE) + 5, 0.050), (len(FRINGE) + 8, 0.050)):
            medic.lock(g, swept((FRINGE + around() + TUFTS)[i][0]), k, 0.01 * i, steps=3, cols=3, ends=(0.7, 0.12))


# ---------------------------------------------------------------- clothes and boots
def without(build, *parts):
    """One of the paramedic's builders that leaves some of its sheets out."""
    def built(g, *rest):
        grid = g.grid
        g.grid = lambda part, *a, **k: None if part in parts else grid(part, *a, **k)
        build(g, *rest)
        del g.grid
    return built


def shirt(g):
    without(medic.shirt, "plug")(g)
    for i, (part, (s, v)) in enumerate(zip(g.part, g.local)):
        if part == "collar" and v == 1:
            # Broad leaves with long points, open at the throat.
            tip = np.exp(-((min(s, 1 - s) / 0.105) ** 2))
            x, y, z = g.v[i]
            g.v[i] = [x * 1.06 + 0.014 * tip, y - 0.004 - 0.003 * tip, z * (1.10 + 0.12 * tip)]
            if g.lod == 0:
                # The leaves lie on the shirt, never under it.
                around_ = np.linspace(-np.pi, np.pi, 361)
                chest = medic.trunk_at(around_, np.full(361, g.v[i][1]), 0.020)[:, [0, 2]]
                p = np.array(g.v[i])[[0, 2]]
                near = chest[np.argmin(np.linalg.norm(unit(chest) - unit(p), axis=1))]
                if np.linalg.norm(near) > np.linalg.norm(p):
                    g.v[i][0], g.v[i][2] = near.tolist()
    # The colour of the raw ends: stumps() lays it over every cut and main() takes this sheet off again.
    n = [6, 4, 3][g.lod]
    a = np.arange(n) * 2 * np.pi / n
    points = np.column_stack([np.cos(a) * 0.05, np.full(n, 0.90), np.sin(a) * 0.05])
    g.add("wound", np.vstack([points, [[0, 0.90, 0]]]), [(i, (i + 1) % n, n) for i in range(n)], rigid("torso"), np.vstack([np.column_stack([np.cos(a), np.sin(a)]), [[0, 0]]]), out=[0, 0, 0])


def belt(g):
    medic.belt(g)
    if g.lod:
        return
    # The loose end of the strap hangs from the buckle to her left.
    p = np.array([(0.166, 0.727, -0.030), (0.164, 0.722, -0.062), (0.154, 0.710, -0.094), (0.146, 0.694, -0.112)])
    out = np.array([1.0, 0, -0.35])
    rows = [p + np.array([0, h, 0]) * 0.0155 + unit(out) * d for h, d in ((-1, 0.0), (-0.9, 0.007), (0.9, 0.007), (1, 0.0))]
    g.grid("belt", rows, rigid("hip"), closed=False, out=np.tile(p - out * 0.05, (4, 1)))


def boots(g):
    """Work boots: a round scuffed cap on a thick lugged sole, laced up into the trousers."""
    n = [14, 5, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / 4 if g.lod == 2 else 0)
    H, T = body.HEEL, body.TOE

    def one(side):
        ring = lambda *r, **m: medic.boot_ring(t, *r, side=side, **m)
        at = lambda a, h, w=0.0: medic.boot_point(np.array(float(a)), float(h), np.array(float(w)), side)
        foot = rigid("foot" + body.side_of(side))
        if g.lod:
            rows = [ring(0.0, H, T, 0.076), ring(0.090, H + 0.004, T - 0.006, 0.075), ring(0.216, H + 0.022, 0.062, 0.056)]
            g.grid("upper", rows if g.lod == 1 else [ring(0.0, H - 0.006, T + 0.010, 0.080), ring(0.208, H + 0.01, 0.075, 0.062)], foot, caps=(True, True), out=at(0.03, 0.05))
            return
        g.grid("sole", [ring(0.0, H + 0.002, T - 0.001, 0.0755), ring(0.040, H - 0.002, T + 0.003, 0.0785), ring(0.046, H + 0.006, T - 0.006, 0.0700)], foot, caps=(True, False), out=at(0.03, 0.05))
        upper = [ring(0.043, H + 0.007, T - 0.007, 0.0700), ring(0.070, H + 0.003, T + 0.001, 0.0755), ring(0.098, H + 0.005, T - 0.005, 0.0725, waist=0.06), ring(0.120, H + 0.008, T - 0.034, 0.0620, waist=0.02),
                 ring(0.133, H + 0.011, 0.108, 0.0540, 0.004, waist=0.0), ring(0.154, H + 0.015, 0.079, 0.0530, waist=0.0), ring(0.216, H + 0.020, 0.062, 0.0540, waist=0.0)]
        g.grid("upper", upper, foot, caps=(False, True), out=at(0.0, 0.08))
        front = lambda h: np.interp(h, [0.120, 0.133, 0.154, 0.216], [0.150, 0.113, 0.082, 0.064])
        for i, h in enumerate((0.137, 0.160, 0.183)):
            for q in (-1, 1) if i < 2 else (1,):
                w = 0.031 - 0.001 * i
                path = [(*at(front(h) - 0.009, h + 0.001, -q * w), 0.0044, 0.0044), (*at(front(h + 0.008) + 0.0035, h + 0.009, 0.0), 0.0050, 0.0050), (*at(front(h + 0.015) - 0.008, h + 0.017, q * w), 0.0044, 0.0044)]
                g.grid("lace", tube(path, 3, up=(0.5, 1, 0)), foot)

    g.both(one)


def legs(g):
    first = len(g.v)
    medic.legs(g)
    if g.lod == 2:
        # The single sheet that stands for a pocket lies against the thigh.
        for i in range(first, len(g.v)):
            if g.part[i] == "cargo":
                g.v[i] = (np.array(g.v[i]) - [0.010, 0, 0.034 * np.sign(g.v[i][2])]).tolist()


# The cloth piles up over the boots.
body.LEG = [*body.LEG[:11], (0.244, 0.002, 0.119, 0.083, 0.089), (0.222, 0.000, 0.121, 0.098, 0.106), (0.194, -0.001, 0.123, 0.092, 0.100), *body.LEG[14:]]
vars(body).update(legs=legs, smile=smile, rim_v=rim_v, radius=radius, hair=hair, shirt=shirt, harness=without(medic.harness, "clip"), belt=belt, boots=boots)
paint.smile = smile

# ---------------------------------------------------------------- her own rig
OWN = json.loads((paint.CACHE / f"{NAME}.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in OWN]
K = {b["name"]: np.array(b["point"], float) for b in OWN}
# Trunk by the paramedic's height: height, depth and width on her.
RISE = np.array([
    (0.000, -0.042, 1.00, 1.10), (0.628, 0.586, 1.00, 1.10), (0.730, 0.690, 1.00, 1.06), (0.800, 0.767, 1.00, 1.05), (0.900, 0.890, 1.01, 1.07), (1.000, 1.020, 1.02, 1.12), (1.035, 1.060, 1.02, 1.10), (1.083, 1.107, 1.0, 1.0), (1.300, 1.324, 1.0, 1.0),
])
# Size across each limb; the boot in depth and width.
WIDE = {"arm": 1.02, "foreArm": 1.02, "leg": 1.02, "shin": 1.02, "hand": 1.03, "foot": (1.03, 1.04)}


def aligned(a, b):
    """The smallest turn that takes direction a to b."""
    v, c = np.cross(a, b), a @ b
    x = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + x + x @ x / (1 + c)


def bone(name, wide):
    """Along the bone to her length, across it by `wide`; the ends of the paramedic's bone land on hers."""
    end = {"arm": "foreArm", "foreArm": "hand", "leg": "shin", "shin": "foot"}[name[:-1]] + name[-1]
    a, b = J[end] - J[name], K[end] - K[name]
    along = unit(a)
    m = aligned(along, unit(b)) @ (wide * np.eye(3) + (np.linalg.norm(b) / np.linalg.norm(a) - wide) * np.outer(along, along))
    return m, K[name] - m @ J[name]


def refit(b):
    """The finished body on her joints: places and normals."""
    v, n = np.zeros_like(b.v), np.zeros_like(b.n)
    y = b.v[:, 1]
    at = lambda q, k: np.interp(q, RISE[:, 0], RISE[:, k])
    rise, deep, broad = (at(y, k) for k in (1, 2, 3))
    slope = (at(y + 0.004, 1) - at(y - 0.004, 1)) / 0.008
    trunk = np.column_stack([b.v[:, 0] * deep, rise, b.v[:, 2] * broad])
    limbs = {"head": (np.eye(3), K["head"] - J["head"])}
    for side in "LR":
        for name in ("arm", "foreArm", "leg", "shin"):
            limbs[name + side] = bone(name + side, WIDE[name])
        limbs["hand" + side] = WIDE["hand"] * np.eye(3), K["hand" + side] - WIDE["hand"] * J["hand" + side]
        m = np.diag([WIDE["foot"][0], K["foot" + side][1] / J["foot" + side][1], WIDE["foot"][1]])
        limbs["foot" + side] = m, (K["foot" + side] - m @ J["foot" + side]) * [1, 0, 1]
    for i, row in enumerate(b.w):
        m = np.zeros((3, 3))
        for name, w in row:
            if name in limbs:
                turn, move = limbs[name]
                v[i] += w * (turn @ b.v[i] + move)
                m += w * turn
            else:
                v[i] += w * trunk[i]
                m += w * np.diag([deep[i], slope[i], broad[i]])
        n[i] = np.linalg.solve(m.T, b.n[i])
    return v, unit(n)


# ---------------------------------------------------------------- raw ends
def stumps(lod, flesh):
    """The raw end behind every cut, in the game's cap codes (assets/crowdParts.ts), on her own rig. The game hides them until the
    cut. `flesh`: map places of the painted one."""
    codes = {name: 11 + i for i, name in enumerate(("armL", "armR", "foreArmL", "foreArmR", "legL", "legR", "shinL", "shinR", "handL", "handR"))}
    n = [6, 4, 3][lod]
    # Place of the severed face, the way it looks, its radii, how far its rim reaches back, and the joint that keeps it.
    table = [("head", (0.002, 1.106, 0.0), (0.12, 1.0, 0.0), 0.062, 0.060, 0.040, "torso")]
    for k, side in (("L", -1), ("R", 1)):
        table += [
            ("arm" + k, (0.000, 1.020, 0.196 * side), (0.0, 0.10, side), 0.074, 0.066, 0.055, "torso"),
            ("foreArm" + k, (0.016, 0.872, 0.284 * side), (0.05, -0.86, 0.45 * side), 0.078, 0.066, 0.045, "arm" + k),
            ("hand" + k, (0.024, 0.746, 0.3180 * side), (0.04, -0.98, 0.20 * side), 0.0470, 0.0450, 0.034, "foreArm" + k),
            ("leg" + k, (0.010, 0.560, 0.1200 * side), (0.0, -1.0, 0.0), 0.114, 0.094, 0.050, "hip"),
            ("shin" + k, (0.010, 0.448, 0.1300 * side), (0.0, -1.0, 0.0), 0.092, 0.084, 0.048, "leg" + k),
        ]
    v_, f_, rgb, role, n_, w_, uv = [], [], [], [], [], [], []
    a = np.arange(n) * 2 * np.pi / n
    red = [[0.20, 0.008, 0.010], [0.11, 0.004, 0.006], [0.26, 0.012, 0.014]]
    for name, at, way, fore, wide, back, joint in table:
        at, way = np.array(at), unit(np.array(way, float))
        u = unit(np.array([1.0, 0, 0]) - way * way[0])
        v = np.cross(way, u)
        ring = lambda k, d: at + way * d + (np.cos(a) * fore * k)[:, None] * u + (np.sin(a) * wide * k)[:, None] * v
        rings, colors = [ring(1.0, 0) + (0 if lod else 0.006 * np.sin(a * 3 + 1)[:, None] * way)], [red]
        if lod == 0:
            rings, colors = [*rings, [at + way * 0.012]], [*colors, [[0.42, 0.20, 0.13]]]
            if name[:3] not in ("hea", "leg"):
                rings, colors = [ring(1.0, -back), *rings], [[[0.075, 0.006, 0.008]], *colors]
        first = len(v_)
        for j, (points, tints) in enumerate(zip(rings, colors)):
            spot = lambda r, i: first + r * n + i % n
            if j and len(points) > 1:
                f_ += [t for i in range(n) for t in ((spot(j - 1, i), spot(j - 1, i + 1), spot(j, i + 1)), (spot(j - 1, i), spot(j, i + 1), spot(j, i)))]
            elif j:
                f_ += [(spot(j - 1, i), spot(j - 1, i + 1), spot(j, 0)) for i in range(n)]
            v_ += [np.asarray(p).tolist() for p in points]
            uv += [flesh[i if len(points) > 1 else n] for i in range(len(points))]
            rgb += [tints[i % len(tints)] for i in range(len(points))]
        if lod:
            f_ += [(first, first + i, first + i + 1) for i in range(1, n - 1)]
        points = np.array(v_[first:])
        # The rim is lit as the round limb it closes, the face as a flat cut.
        away = points - at - np.outer((points - at) @ way, way)
        behind = ((points - at) @ way < -0.02)[:, None]
        n_ += unit(np.where(behind, away * 40, way + away * 6)).tolist()
        role += [-100 - codes.get(name, 0)] * len(points)
        w_ += [NAMES.index(joint)] * len(points)
    return np.array(v_), np.array(f_), np.array(rgb), np.array(role), np.array(n_), np.array(w_), np.array(uv)[np.array(f_)]


# ---------------------------------------------------------------- paint
paint.GAIN |= {"wound": 0.5, "lock": 0.70, "shirt": 1.1}
paint.FAMILY |= {"wound": "none"}
paint.FLESH = np.array([0.860, 0.590, 0.440])
paint.SHIRT = np.array([0.625, 0.588, 0.565])
paint.NAVY, paint.RED = np.array([0.205, 0.180, 0.262]), np.array([0.480, 0.105, 0.085])
paint.PURPLE, paint.LEATHER = np.array([0.262, 0.190, 0.390]), np.array([0.225, 0.176, 0.138])
paint.TAPE, paint.IRIS, paint.GOLD = (), [0.350, 0.300, 0.215], [0.720, 0.590, 0.360]
paint.BROW = [(-0.031, 0.0345, 0.0046), (-0.014, 0.0408, 0.0074), (0.010, 0.0462, 0.0062), (0.032, 0.0410, 0.0020)]
paint.KNEE, paint.YELLOW = 9.0, [0.800, 0.665, 0.085]
paint.QUALITY = {"mid": 42, "low": 76}
VIOLET = np.array([0.175, 0.130, 0.420])


def hair_paint(h, local, kind, normal):
    """Copper locks: long strands down each wave, light on its back, deep brown where it turns under."""
    c = np.zeros((len(h), 3))
    base, deep, light_, shine = [0.400, 0.200, 0.138], [0.120, 0.054, 0.044], [0.590, 0.325, 0.232], [0.820, 0.530, 0.390]
    for part in ("hair", "lock"):
        rows = np.flatnonzero(kind == part)
        if part == "lock":
            around_, t, seed = local[rows, 0] % 1, local[rows, 1], np.floor(local[rows, 0])
            lane = np.column_stack([around_ * 5 + seed * 3.7, t * 0.55, seed * 1.3])
            rim = np.abs(around_ - 0.5) * 2
            belly = 0.75 * np.exp(-((rim / 0.60) ** 2)) - 0.95 * step(0.62, 1.0, rim)
            glow = 0.50 * np.exp(-(((t - 0.36) / 0.20) ** 2)) + 0.30 * step(0.70, 0.95, t)
            root = step(0.18, 0.0, t)
        else:
            turn, k = np.arctan2(h[rows, 2], h[rows, 0] - body.HAIR_U), local[rows, 1]
            lane = np.column_stack([(turn + 0.9 * k) * 9, k * 0.8, 0 * k])
            belly, glow, root = 0 * k - 0.45, 0 * k, 0.4 + 0 * k
        strand = 1.1 * noise(lane, 1, 181) + 1.7 * noise(lane * [2.0, 0.8, 1], 1, 182) + 0.6 * noise(lane * [3.6, 0.8, 1], 1, 183)
        q = np.tile(np.array(base), (len(rows), 1))
        mix(q, light_, step(0.0, 0.9, 0.8 * strand + belly * 0.6 + glow))
        mix(q, shine, 0.75 * step(0.60, 1.30, 0.9 * strand + belly * 0.5 + glow))
        mix(q, deep, 0.90 * step(-0.15, -1.05, 0.8 * strand + belly))
        mix(q, deep, 0.55 * root)
        if part == "lock":
            # Partings between the strands of a lock, wandering with its wave.
            for k, at in enumerate((0.24, 0.43, 0.60, 0.79)):
                way = at + 0.055 * np.sin(t * 5 + seed * 1.7 + k * 2.1)
                mix(q, deep, 0.62 * np.exp(-(((around_ - way) / 0.030) ** 2)) * step(0.03, 0.2, t) * (0.55 + 0.45 * np.sin(t * 7 + seed + k * 1.3)))
                mix(q, shine, 0.34 * np.exp(-(((around_ - way - 0.062) / 0.030) ** 2)) * step(0.05, 0.25, t))
        q *= (0.80 + 0.34 * step(-0.5, 0.8, normal[rows, 1]))[:, None]
        c[rows] = q
    c[kind == "under"] = [0.190, 0.080, 0.054]
    return c


def face_paint(h, fear, lod):
    c = brush.face_paint(h, fear, lod)
    v, w = h[:, 1], h[:, 2]
    front = step(0.03, 0.08, h[:, 0])
    # Less red on her cheeks than on the paramedic's.
    cheek = front * step(0.128, 0.118, v) * step(0.030, 0.042, np.abs(w)) * step(0.078, 0.090, v)
    mix(c, paint.FLESH, 0.34 * cheek)
    # A plaster across the bridge of her nose.
    x, y = w - 0.001, v - 0.1220 - 0.16 * (w - 0.001)
    edge = np.hypot(np.maximum(np.abs(x) - 0.0150, 0), y) - 0.0074
    much = front * step(0.0008, -0.0008, edge)
    mix(c, c.mean(0) * 0.55, front * 0.45 * np.exp(-((edge / 0.0018) ** 2)))
    c += (np.array([0.570, 0.420, 0.305]) * (1 + 0.14 * noise(h, 60, 171) + 0.10 * step(0.0, 0.006, y))[:, None] - c) * much[:, None]
    mix(c, [0.330, 0.205, 0.140], 0.60 * much * step(0.0011, 0.0004, np.abs(np.abs(x) - 0.0075)))
    if lod == 0:
        dots = np.hypot((np.abs(x) % 0.0044) - 0.0022, (y % 0.0044) - 0.0022)
        mix(c, [0.350, 0.220, 0.150], 0.55 * much * (np.abs(x) > 0.0100) * step(0.0009, 0.0004, dots))
    return c


def badge(p):
    """The violet crescent on the shoulder: 0 to 1 inside it."""
    o = unit(np.array([0.50, 0.42, 0.76]))
    q = p - np.array([0.030, 0.978, 0.215])
    up = unit(np.array([0, 1.0, 0]) - o * o[1])
    a, b = q @ np.cross(up, o), q @ up
    return step(0.0600, 0.0580, np.hypot(a, b / 0.94)) * step(0.0285, 0.0305, np.hypot(a - 0.012, b - 0.024)) * (p[:, 0] > -0.045)


def dress_paint(target, where, normal, kind, local):
    out = brush.dress_paint(target, where, normal, kind, local)
    rows_of = lambda *parts: np.flatnonzero(np.isin(kind, parts))
    # ---- shirt, open at the throat
    rows = rows_of("shirt")
    p, c = where[rows], out[rows]
    y, z = p[:, 1], np.abs(p[:, 2])
    front = (p[:, 0] > 0.03) & (y > 0.960)
    half = np.interp(y, [0.975, 0.990, 1.020, 1.070], [0.0, 0.008, 0.026, 0.046])
    mix(c, paint.SHIRT * 1.14, front * (y < 1.05) * step(0.0150, 0.0130, z - half) * 0.55)
    c *= (1 - 0.32 * front * np.exp(-(((z - half - 0.0150) / 0.0016) ** 2)))[:, None]
    skin = front * step(0.0015, -0.0015, z - half) * (y > 0.965)
    c += (paint.flesh(p, 0.10) * (0.94 - 0.30 * step(1.045, 1.075, y))[:, None] - c) * skin[:, None]
    # The hollow between her collarbones.
    c *= (1 - 0.22 * skin * np.exp(-(((np.abs(p[:, 2]) - 0.016 - 0.5 * np.clip(y - 1.020, 0, 1)) / 0.005) ** 2)) * step(1.005, 1.030, y))[:, None]
    c *= (1 - 0.40 * front * np.exp(-(((z - half) / 0.0020) ** 2)))[:, None]
    out[rows] = c
    # Her collar throws a shade on the shirt.
    rim = np.minimum(local[:, 0], 1 - local[:, 0])
    leaf = (kind == "collar") & ((local[:, 1] > 0.94) | ((rim < 0.03) & (local[:, 1] > 0.67)))
    if leaf.any():
        far, _ = cKDTree(where[leaf]).query(p)
        c *= (1 - 0.34 * (1 - 0.6 * skin) * np.exp(-((far / 0.0110) ** 2)))[:, None]
        out[rows] = c
        rows = rows_of("collar")
        s, v = local[rows].T
        out[rows] *= (1.06 - 0.34 * (v > 0.67) * np.exp(-((np.minimum((1 - v) * 0.16, np.minimum(s, 1 - s) * 0.42) / 0.0030) ** 2)))[:, None]
    # ---- straps: plain red, stitched, with a black patch and its crossed seam at the chest strap
    rows = rows_of("strap")
    p = where[rows]
    u, v = local[rows].T
    e = np.abs(u - 0.5) * 0.054
    c = np.tile(paint.RED, (len(rows), 1)) * (1 + 0.26 * noise(p, 14, 61) + 0.20 * noise(p, 50, 62) + 0.14 * noise(p, 130, 63))[:, None]
    along = v * 0.45
    paint.sewn(c, e - 0.0205, along, (0.300, 0.050, 0.045), half=0.0012, pitch=0.0090, groove=0.42)
    c *= (1 - 0.45 * step(0.0235, 0.0268, e))[:, None]
    x, y = (u - 0.5) * 0.054, p[:, 1] - 0.957
    box = np.maximum(np.abs(x) - 0.0165, np.abs(y) - 0.0370)
    patch = (p[:, 0] > 0.05) * step(0.0006, -0.0006, box)
    c *= (1 - 0.40 * (p[:, 0] > 0.05) * np.exp(-((box / 0.0022) ** 2)))[:, None]
    black = paint.BLACK * (1.75 + 0.30 * noise(p, 40, 64) + 0.14 * np.sin(y * 2 * np.pi / 0.0050))[:, None]
    c += (black - c) * patch[:, None]
    for q in (box + 0.0030, np.where(box < -0.003, x - y * 0.40, 1), np.where(box < -0.003, x + y * 0.40, 1)):
        mix(c, [0.420, 0.370, 0.360], 0.85 * (patch > 0.5) * step(0.0017, 0.0008, np.abs(q)))
    c += (black - c) * step(0.060, 0.050, v)[:, None]
    out[rows] = c
    # ---- her pockets are of the trousers' cloth
    out[rows_of("cargo", "flap", "small")] *= 1.16
    # ---- two pale bars on the back of the glove
    rows = rows_of("pad")
    x, y = local[rows].T
    p, c = where[rows], out[rows]
    # The crossed patch above is drawn on whole sheets only; the bars run along the hand.
    bar = step(0.05, -0.05, np.maximum((np.abs(np.abs(x) - 0.34) - 0.17) * 1.0, (np.abs(y + 0.10) - 0.62) * 0.8))
    c += (np.array([0.720, 0.680, 0.720]) * (1 + 0.20 * noise(p, 60, 65))[:, None] - c) * bar[:, None]
    out[rows] = c
    # ---- the belt's loose end is one strip of leather
    rows = rows_of("wound")
    out[rows] = [0.42, 0.045, 0.050]
    return out


def boot_paint(target, out, where, normal, kind):
    """Dark brown leather, rubbed pale on the round cap; a stitched welt over a deeply lugged sole."""
    rows = np.flatnonzero(np.isin(kind, ("upper", "sole", "lace")))
    p, k = where[rows], kind[rows]
    c0, s0 = np.cos(body.YAW), np.sin(body.YAW)
    x, z, y = p[:, 0] - J["footR"][0], p[:, 2] - J["footR"][2] + 0.004, p[:, 1]
    a, w = x * c0 + z * s0, -x * s0 + z * c0
    c = np.tile(paint.LEATHER, (len(rows), 1)) * (1 + 0.36 * noise(p, 13, 91) + 0.26 * noise(p, 46, 92) + 0.16 * noise(p, 130, 93))[:, None]
    dark = lambda q, half, much, on=1.0: (1 - much * on * np.exp(-((q / half) ** 2)))[:, None]
    seam = lambda q, along: paint.sewn(c, q, along, (0.560, 0.410, 0.280), half=0.0011, pitch=0.0090)
    up = k == "upper"
    cap = a - 0.096 - 2.4 * w**2 + 0.30 * np.clip(0.10 - y, 0, 1)
    low = up & (y < 0.142)
    worn = step(-0.20, 0.42, noise(p, 15, 94) + 0.6 * noise(p, 55, 95) + 0.8 * (normal[rows, 1] - 0.35))
    mix(c, [0.530, 0.455, 0.385], 0.85 * low * step(0.0, 0.012, cap) * worn)
    mix(c, [0.390, 0.290, 0.215], 0.40 * up * (cap < 0) * step(0.05, 0.5, noise(p, 22, 96) + 0.5 * noise(p, 70, 97)))
    for sx, sw, long in ((0.128, 0.020, 0.014), (0.152, -0.016, 0.018), (0.160, 0.026, 0.010), (0.140, -0.038, 0.012)):
        path = [(sx - long, sw - 0.007, 0.0005), (sx, sw, 0.0013), (sx + long, sw + 0.006, 0.0004)]
        mix(c, [0.120, 0.075, 0.055], 0.75 * up * (y > 0.08) * stroke(a, w, path))
    c *= dark(cap, 0.0044, 0.78, low)
    seam(np.where(low, cap - 0.0075, 1), w + y)
    stay = up & (cap < 0) & (a > 0.0) & (y > 0.120)
    c *= (1 - 0.42 * stay * step(0.0250, 0.0220, np.abs(w)))[:, None]
    c *= dark(np.abs(w) - 0.0245, 0.0024, 0.55, stay)
    seam(np.where(stay, np.abs(w) - 0.0430, 1), y + a)
    for h in (0.138, 0.161, 0.184):
        r = np.hypot(np.abs(w) - 0.0335, y - h)
        mix(c, [0.560, 0.500, 0.440], stay * np.exp(-(((r - 0.0044) / 0.0014) ** 2)))
        mix(c, [0.060, 0.042, 0.035], stay * step(0.0034, 0.0022, r))
    heel = up & (y < 0.160)
    seam(np.where(heel, a + 0.044 + 0.35 * (y - 0.10), 1), y)
    side = up & (cap < 0) & (a > -0.044) & (np.abs(w) > 0.030)
    seam(np.where(side, y - 0.100 - 0.22 * np.clip(a, 0, 1), 1), a)
    c *= dark(y - 0.049, 0.0042, 0.58, up)
    c *= (0.66 + 0.34 * step(0.222, 0.186, y))[:, None]
    q = np.tile([0.275, 0.218, 0.180], (len(rows), 1)) * (1 + 0.35 * noise(p, 26, 98) + 0.24 * noise(p, 80, 99))[:, None]
    round_ = np.arctan2(w / 0.078, (a - 0.046) / 0.140) * 0.118
    lug = (y < 0.027) * step(0.0082, 0.0068, np.abs((round_ % 0.0360) - 0.0180))
    q *= (1 - 0.80 * lug)[:, None] * dark(y - 0.0275, 0.0018, 0.45)
    mix(q, [0.520, 0.390, 0.280], step(0.0022, 0.0012, np.abs(y - 0.0390)) * ((round_ % 0.0105) < 0.0068) * 0.80)
    c = np.where((k == "sole")[:, None], q, c)
    lace = k == "lace"
    c[lace] = (np.array([0.390, 0.300, 0.225]) * (1 + 0.45 * noise(p, 150, 90))[:, None])[lace]
    out[rows] = c


def near_tier(b, uv):
    done = brush.near_tier(b, uv)
    for c in (done[4], done[5]):
        c[done[3] == "wound"] = paint.grade(np.array([0.42, 0.045, 0.050]))
    return done


def far_tier(b, uv, near):
    done = brush.far_tier(b, uv, near)
    where, kind = done[1], done[3]
    for c in (done[4], done[5]):
        hair_ = kind == "hair"
        c[hair_] = 0.65 * c[hair_] + 0.35 * c[hair_].mean(0)
        # Clean bands in her yellow; boots without the stripes of the lugs.
        t = (where[:, 1] - 0.254) / 0.096
        c[(kind == "leg") & (np.abs(t - 0.5) < 0.52) & (np.abs(t - 0.5) >= 0.17)] = paint.grade(np.array(paint.YELLOW))
        boot = np.isin(kind, ("upper", "sole"))
        c[boot] = (0.45 * c[boot] + 0.55 * c[boot].mean(0)) * 1.2
        c[kind == "under"] = paint.grade(np.array([0.215, 0.095, 0.062]))
        c[kind == "wound"] = paint.grade(np.array([0.42, 0.045, 0.050]))
        c[(kind == "strap") & (np.abs(where[:, 1] - 0.957) < 0.034) & (where[:, 0] > 0.05)] = paint.grade(paint.BLACK * 1.2)
    return done


def turned(colour, where, kind, near):
    """Hair fouled to a green at the ends, no black mask round the eyes, and the bare throat rots with the face."""
    colour = colour.copy()
    hair_ = np.isin(kind, paint.HAIR)
    v = body.to_head(where)[:, 1]
    grey = (colour @ paint.LUMA)[:, None]
    foul = grey * [0.92, 1.18, 0.62]
    colour[hair_] += ((foul - colour) * (0.16 + 0.74 * step(0.24, 0.09, v + 0.03 * noise(where, 18, 189)))[:, None])[hair_]
    throat = (kind == "shirt") & (where[:, 0] > 0.03) & (where[:, 1] > 0.955) & (np.abs(where[:, 2]) < 0.06) & (colour[:, 0] > colour[:, 2] * 1.45)
    colour[throat] = np.array([0.360, 0.410, 0.330]) * (1 + 0.4 * noise(where[throat], 30, 190))[:, None]
    sick, eyes = brush.turned(colour, where, kind, near)
    rows = np.flatnonzero(kind == "face")
    q, h = sick[rows], body.to_head(where[rows])
    v, w = h[:, 1], h[:, 2]
    a, front, lit = np.abs(w), h[:, 0] > 0.03, eyes[rows]
    skin = np.array([0.420, 0.500, 0.385]) * (1 + 0.16 * noise(where[rows], 40, 191) + 0.16 * noise(where[rows], 14, 192))[:, None]
    # Bruised hollows that die away over the cheek.
    r = np.hypot((a - body.EYE_W) / 1.15, v - body.EYE_V)
    socket = front & (r < 0.047) & (q.max(1) < 0.30) & ~lit
    bruise = skin.copy()
    mix(bruise, [0.300, 0.170, 0.190], step(0.044, 0.026, r))
    mix(bruise, [0.090, 0.035, 0.045], step(0.029, 0.020, r))
    q[socket] = bruise[socket]
    # The blood round her mouth is smeared, not a painted ring.
    reach = np.hypot(w / 0.050, (v - 0.070) / 0.034)
    red = front & (q[:, 0] > q[:, 1] * 2.2) & ~lit & (r > 0.030)
    keep = step(-0.10, 0.30, 0.9 - reach + 1.1 * noise(where[rows], 30, 193) + 0.7 * noise(where[rows], 90, 194))
    q[red] = (skin + (q * [0.80, 1, 1] - skin) * (0.15 + 0.85 * keep)[:, None])[red]
    sick[rows] = q
    # Hard gear keeps its colours: old dark blood on it, no bright flesh or bone.
    gear = np.isin(kind, ("strap", "web", "clasp", "belt", "buckle", "pack", "pocket", "upper", "sole", "lace", "shirt", "sleeve", "collar", "leg", "pelvis", "cargo", "flap", "small")) & ~throat
    glare = gear & (sick.max(1) > colour.max(1) + 0.08)
    sick[glare] = colour[glare] * [0.70, 0.50, 0.48]
    fresh = gear & (sick[:, 0] > 0.30) & (sick[:, 0] > sick[:, 1] * 2.4) & (colour[:, 0] < colour[:, 1] * 1.9)
    sick[fresh] = np.array([0.290, 0.040, 0.040]) * (1 + 0.6 * noise(where[fresh], 40, 196))[:, None]
    sick[throat] = np.array([0.420, 0.500, 0.385]) * (0.86 + 0.2 * noise(where[throat], 30, 190))[:, None]
    return sick, eyes


vars(paint).update(turned=turned, hair_paint=hair_paint, face_paint=face_paint, badge=badge, dress_paint=dress_paint, boot_paint=boot_paint, near_tier=near_tier, far_tier=far_tier)


def main():
    near = None
    for lod in range(3):
        b = body.sculpt(lod)
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())))
        # The folds of the trousers are painted; lit too steeply they shine like foil.
        cloth = np.isin(b.part, ("leg", "pelvis"))
        b.n[cloth] = unit(b.n[cloth] * [1, 0.45, 1])
        v, n = refit(b)
        print("  ", v.min(0).round(3), v.max(0).round(3))
        if "--shape" in sys.argv:
            continue
        uv = paint.unwrap(b, paint.SIZE[lod])
        done = paint.near_tier(b, uv) if lod == 0 else paint.far_tier(b, uv, near)
        near = near or done
        used, where, _, kind, calm, fear, _ = done
        path = paint.WEB / f"skin.{NAME}.lod{lod}.webp"
        paint.tiers(path, lod, used, where, kind, calm, fear)
        flat = [(i, NAMES.index(name), w) for i, row in enumerate(b.w) for name, w in row]
        up = uv * [0.5, -1] + [0, 1]
        raw = b.part[b.f[:, 0]] == "wound"
        corner = dict(zip(b.f[raw].ravel().tolist(), up[raw].reshape(-1, 2).tolist()))
        cv, cf, rgb, role, cn, joint, flesh = stumps(lod, [corner[i] for i in sorted(corner)])
        held = np.column_stack([np.arange(len(cv)) + len(v), joint, np.ones(len(cv))])
        np.savez(paint.CACHE / f"{NAME}.lod{lod}.npz", v=np.vstack([v, cv]), f=np.vstack([b.f[~raw], cf + len(v)]), uv=np.vstack([up[~raw].reshape(-1, 2), flesh.reshape(-1, 2)]),
                 rgb=np.vstack([np.ones((len(v), 3)), rgb]), w=np.vstack([flat, held]), role=np.concatenate([b.role, role]), n=np.vstack([n, cn]))
        print("  ", (~raw).sum() + len(cf), "triangles with the raw ends,", [Path(f"{path.with_suffix('')}{s}").stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")


if __name__ == "__main__":
    main()
