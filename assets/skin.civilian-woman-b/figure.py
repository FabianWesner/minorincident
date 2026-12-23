"""The woman with the round glasses, on the depot clerk's body: only what differs from her is modelled and painted here.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.civilian-woman-b/figure.py

Face, ears, hands, arms, sleeves, the combed hair, the weights and the whole paint and tier pipeline are the
clerk's own functions. All of it is drawn and painted on the clerk's joints; `refit` then moves the finished body
onto this woman's own rig, which has narrower shoulders and longer legs. tools/blender/figures/reuse/stage.sh runs every step.
"""

import json
from pathlib import Path
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "assets/skin.depot-clerk"), str(ROOT / "tools/blender/figures")]
import paint  # noqa: E402
import sculpt as body  # noqa: E402
from authored import between, line, mix, noise, rigid, spline, step, stroke, tube, unit  # noqa: E402

J, from_head = body.J, body.from_head
KHAKI, KNIT, LILAC, PLUM = np.array([0.530, 0.475, 0.375]), np.array([0.365, 0.345, 0.335]), np.array([0.430, 0.390, 0.540]), np.array([0.225, 0.145, 0.255])
BADGE, HIDE = np.array([0.510, 0.190, 0.150]), np.array([0.150, 0.110, 0.100])

# ---------------------------------------------------------------- shape: tables
body.TRUNK = [
    (0.628, 0.150, 0.120, -0.126), (0.636, 0.168, 0.138, -0.142), (0.660, 0.182, 0.152, -0.154), (0.695, 0.174, 0.146, -0.142), (0.745, 0.160, 0.130, -0.122), (0.790, 0.154, 0.122, -0.115), (0.860, 0.154, 0.117, -0.114),
    (0.920, 0.153, 0.111, -0.113), (0.965, 0.142, 0.098, -0.106), (1.000, 0.120, 0.080, -0.094), (1.026, 0.092, 0.062, -0.076), (1.044, 0.066, 0.050, -0.058),
]
body.LEG = [
    (0.672, -0.002, 0.064, 0.060, 0.104), (0.622, 0.000, 0.074, 0.069, 0.106), (0.490, 0.002, 0.104, 0.079, 0.100), (0.430, 0.004, 0.121, 0.079, 0.094), (0.385, 0.006, 0.133, 0.080, 0.091), (0.340, 0.006, 0.144, 0.077, 0.088), (0.290, 0.003, 0.154, 0.078, 0.089), (0.246, 0.000, 0.161, 0.075, 0.086),
    (0.240, -0.002, 0.162, 0.084, 0.093), (0.232, -0.003, 0.164, 0.087, 0.095), (0.187, -0.005, 0.169, 0.086, 0.094), (0.180, -0.006, 0.170, 0.076, 0.086), (0.235, -0.004, 0.164, 0.050, 0.058),
]
body.BUN, body.BUN_R = np.array([-0.122, 0.362, 0.0]), np.array([0.104, 0.096, 0.112])
body.WOUND += [([(130, -62), (180, -46), (-130, -62)], 0.040), ([(165, -20), (-165, -34), (-110, -40)], 0.034)]
# Tendrils before the ears, then a wavy tail that falls out behind the bun: bearing, height, distance; half width.
body.LOOSE = [
    ([(50, 0.214, 0.008), (57, 0.172, 0.022), (62, 0.130, 0.014), (57, 0.090, 0.022), (63, 0.054, 0.013), (58, 0.026, 0.032)], 0.0175),
    ([(62, 0.200, 0.006), (68, 0.160, 0.012), (72, 0.124, 0.010), (66, 0.096, 0.020)], 0.0130),
    ([(-54, 0.224, 0.012), (-62, 0.178, 0.024), (-68, 0.134, 0.016), (-62, 0.092, 0.026), (-69, 0.054, 0.017), (-63, 0.024, 0.036)], 0.0175),
    ([(180, 0.330, 0.030), (182, 0.290, 0.112), (185, 0.218, 0.136), (177, 0.150, 0.112), (184, 0.082, 0.150), (177, 0.020, 0.122), (183, -0.022, 0.166)], 0.050),
    ([(172, 0.330, 0.026), (167, 0.288, 0.096), (161, 0.216, 0.112), (169, 0.150, 0.092), (160, 0.086, 0.128), (167, 0.036, 0.104), (158, 0.004, 0.142)], 0.052),
    ([(-172, 0.330, 0.026), (-166, 0.284, 0.098), (-162, 0.206, 0.116), (-170, 0.136, 0.096), (-160, 0.070, 0.132), (-168, 0.010, 0.108), (-159, -0.024, 0.146)], 0.052),
    ([(177, 0.316, 0.050), (173, 0.258, 0.140), (178, 0.186, 0.164), (170, 0.128, 0.146), (174, 0.082, 0.190), (166, 0.066, 0.226)], 0.040),
    ([(-176, 0.316, 0.050), (-171, 0.250, 0.142), (-177, 0.172, 0.162), (-169, 0.106, 0.150), (-176, 0.050, 0.196), (-168, 0.040, 0.236)], 0.042),
    ([(160, 0.312, 0.024), (152, 0.258, 0.070), (146, 0.196, 0.064), (153, 0.140, 0.082), (145, 0.092, 0.066), (139, 0.074, 0.108)], 0.040),
    ([(-160, 0.312, 0.024), (-151, 0.250, 0.074), (-146, 0.180, 0.064), (-154, 0.118, 0.086), (-145, 0.066, 0.070), (-138, 0.048, 0.114)], 0.040),
]
TAIL = (23, 40)  # seeds of the tail in the paint


# ---------------------------------------------------------------- shape: pieces
def lock(g, path, width, seed, steps=9, base=body.lock, **how):
    n = round(seed * 100)
    if n >= 60:
        return  # Single stray hairs read as spikes.
    if TAIL[0] <= n < TAIL[1]:
        # The curls round off away from the middle of the tail, not from the head.
        path = np.asarray(path).copy()
        path[1:-1] = 0.25 * path[:-2] + 0.50 * path[1:-1] + 0.25 * path[2:]
        p = spline(path, 10)
        steps, how = 10, how | {"mid": np.column_stack([np.full(10, -0.265), p[:, 1] - 0.02, 0 * p[:, 2]]), "high": 0.46, "ends": (0.50, 0.02), "belly": (0.25, 0.68)}
    elif n >= 40:
        how |= {"high": 0.42}
    base(g, path, width, seed, steps, **how)


def wound(g, at, way, r, hold, long=1.0, tip=None, base=body.wound):
    """Raw ends that follow the cloth round them, so they stay inside a whole limb, and stand out once it is gone."""
    side = body.side_of(at[2])
    deep = 0.30
    if hold == rigid("hip"):
        at = np.array([0.030, 0.510, 0.107 * np.sign(at[2])])
        r, long, deep, hold = 0.050, 1.00, 0.35, between("hip", "leg" + side, 0.35)
    elif hold == rigid("torso") and tip is None:
        # A stub that reaches into the sleeve, so the high game camera sees it over the folded cloth.
        at, r = np.array([-0.003, 0.912, 0.168 * np.sign(at[2])]), 0.037
        tip = at + [0, -0.006, 0.025 * np.sign(at[2])]
        hold = between("torso", "arm" + side, 0.27)
    elif hold == rigid("arm" + side):
        r, hold = r * 0.68, between("arm" + side, "foreArm" + side, 0.20)
    elif hold == rigid("leg" + side):
        r *= 0.72
        at, deep, hold = at - [0, 0.006, 0], 0.20, between("leg" + side, "shin" + side, 0.20)
    base(g, at, way, r, hold, long, at + way * r * deep if tip is None else tip)


def shirt(g, base=body.shirt):
    base(g)
    # Longer collar points.
    for i, (part, (s, v)) in enumerate(zip(g.part, g.local)):
        if part == "collar" and v == 1:
            tip = np.exp(-((min(s, 1 - s) / 0.075) ** 2))
            g.v[i] = [g.v[i][0] + 0.012 * tip, g.v[i][1] - 0.030 * tip, g.v[i][2]]
    if g.lod == 2:
        return
    neck = [(-0.002, 0.985, 0, 0.068, 0.066), (0.000, 1.030, 0, 0.0605, 0.0605), (0.003, 1.070, 0, 0.0600, 0.0590), (0.003, 1.0735, 0, 0.0560, 0.0550)]
    g.grid("knit", tube(neck if g.lod == 0 else neck[:3:2], [14, 5][g.lod]), body.throat)
    if g.lod == 0:
        # The shirt's dark inner side round the waist.
        t = np.arange(16) * np.pi / 8
        rows = [body.trunk_at(t, np.full(16, 0.555), -0.004), np.column_stack([0.10 * np.cos(t), np.full(16, 0.670), 0.12 * np.sin(t)])]
        g.grid("hem", rows, body.trunk_weights, out=np.vstack(rows) * [2, 1, 2] + [0, 0.1, 0])


def trunk_at(turn, y, off=0.0, base=body.trunk_at):
    # The blouse's rings, moved up to a hem over the trousers.
    return base(turn, np.interp(y, [0.555, 0.575, 0.600, 0.650, 0.740, 2], [0.632, 0.633, 0.634, 0.664, 0.738, 2]), off)


def block(g, part, centre, half, outline, layers):
    """A soft block on the belly: layers of (size, height)."""
    o = np.array([1.0, 0.0, 0.0])
    at = lambda x, y, k, h: centre + [h - 0.020 * x * x, y * half[1] * k, x * half[0] * k]
    rows = [[at(x, y, k, h) for x, y in outline] for k, h in layers]
    flat = np.array(outline, float)
    hold = body.trunk_weights([centre])[0]
    g.grid(part, rows, hold, normal=body.pillow(rows, centre, o, 0.6), caps=(False, True), out=centre - o * 0.05, local=np.vstack([np.vstack([flat * k for k, _ in layers]), [[0, 0]]]))


def belongings(g):
    """In place of the apron: pouch, spectacles and watch."""
    if g.lod == 2:
        return
    dome = [(-1, -0.70), (-0.72, -1), (0.72, -1), (1, -0.70), (1.0, 0.10), (0.80, 0.60), (0.36, 0.95), (-0.36, 0.95), (-0.80, 0.60), (-1.0, 0.10)]
    centre = np.array([0.148, 0.686, 0.0])
    if g.lod:
        block(g, "pouch", centre, (0.066, 0.072), [(-1, -1), (1, -1), (0.9, 0.5), (0, 1), (-0.9, 0.5)], [(1.0, -0.010), (0.9, 0.034)])
        spectacles(g, 6)
        return
    block(g, "pouch", centre, (0.070, 0.074), dome, [(1.0, -0.014), (1.02, 0.010), (0.78, 0.027)])
    block(g, "flap", centre - [0, 0.026, 0], (0.045, 0.036), [(-1, -0.8), (-0.85, -1), (0.85, -1), (1, -0.8), (1, 0.85), (0.9, 1), (-0.9, 1), (-1, 0.85)], [(1.0, 0.014), (1.0, 0.036), (0.88, 0.041)])
    spectacles(g, 16)
    # A watch on her left wrist.
    elbow, wrist, _, thumb, back = body.hand_frame(-1)
    fore = unit(wrist - elbow)
    at = lambda t: elbow + (wrist - elbow) * t
    hold = lambda points: [between("foreArmL", "handL", step(-0.050, 0.030, (p - wrist) @ fore)) for p in points]
    g.grid("watch", tube([(*at(t), r, r + 0.004) for t, r in ((0.80, 0.030), (0.805, 0.0385), (0.905, 0.0375), (0.91, 0.029))], 10, up=thumb, side=-1), hold)
    a = np.arange(10) * np.pi / 5
    face = lambda r, h: at(0.855) + back * h + (np.cos(a)[:, None] * fore + np.sin(a)[:, None] * np.cross(fore, back)) * r
    g.grid("dial", [face(0.0195, 0.028), face(0.0215, 0.044), face(0.0165, 0.046)], hold, caps=(False, True), out=at(0.855))


RIM_W, RIM_V, RIM_R = body.EYE_W + 0.0025, body.EYE_V + 0.001, 0.0410


def spectacles(g, n):
    a = np.arange(n) * 2 * np.pi / n
    w, v = RIM_W + np.cos(a) * RIM_R, RIM_V + np.sin(a) * RIM_R
    fine = np.arange(32) * np.pi / 16
    fw, fv = RIM_W + np.cos(fine) * RIM_R, RIM_V + np.sin(fine) * RIM_R
    skin = body.face_at(body.turn_of(fw, fv), fv)[:, 0]
    # The lens plane follows the face outwards and clears it all round.
    slope = np.polyfit(fw, skin, 1)[0]
    lift = (skin - slope * fw).max() + 0.007
    front = lambda x: slope * x + lift

    def one(side):
        ring = lambda r, d: from_head(np.column_stack([front(w) + d, RIM_V + np.sin(a) * r, side * (RIM_W + np.cos(a) * r)]))
        core = from_head(np.column_stack([front(w), v, side * w]))
        if g.lod:
            g.grid("glasses", [ring(RIM_R - 0.006, 0), ring(RIM_R + 0.005, 0)], rigid("head"), out=np.tile(from_head([0, RIM_V, 0]), (2 * n, 1)))
            return
        t = 0.0046
        g.grid("glasses", [ring(RIM_R - t, 0), ring(RIM_R, t), ring(RIM_R + t, 0), ring(RIM_R, -t), ring(RIM_R - t, 0)], rigid("head"), out=np.tile(core, (5, 1)))
        # The arm runs back over the ear.
        x = RIM_W + RIM_R
        path = from_head([(front(x), RIM_V + 0.012, side * x), (front(x) - 0.030, RIM_V + 0.014, side * 0.1260), (0.030, RIM_V + 0.016, side * 0.1350), (-0.010, RIM_V + 0.022, side * 0.1380)])
        g.grid("glasses", tube(np.column_stack([path, np.full(4, 0.0040), [0.0085, 0.0060, 0.0050, 0.0050]]), 4, start=np.pi / 4, up=(0, 1, 0)), rigid("head"), caps=(True, True), out=np.vstack([path.repeat(4, 0), path[1:2], path[-2:-1]]))

    g.both(one)
    if g.lod == 0:
        x = RIM_W - RIM_R
        path = from_head([(front(x), RIM_V + 0.006, -x), (front(0) + 0.004, RIM_V + 0.014, 0), (front(x), RIM_V + 0.006, x)])
        g.grid("glasses", tube(np.column_stack([path, np.full(3, 0.0042), np.full(3, 0.0042)]), 4, up=(1, 0, 0)), rigid("head"))


def legs(g, base=body.legs):
    base(g)
    # Bare ankles reach down into the slip-ons.
    for i, part in enumerate(g.part):
        if part == "sock" and g.v[i][1] < 0.16:
            g.v[i] = [g.v[i][0] - 0.014, 0.092, g.v[i][2]]
        elif part == "pelvis" and g.v[i][1] > 0.605:
            g.v[i] = [g.v[i][0], g.v[i][1] + 0.062, g.v[i][2]]
        elif part == "pelvis" and g.v[i][1] < 0.510:
            # A narrow seat leaves the raw ends of the legs in sight.
            g.v[i] = [g.v[i][0], g.v[i][1] + 0.015, g.v[i][2] * 0.60]


def shoes(g):
    n = [14, 6, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / 4 if g.lod == 2 else 0)
    H, T = body.HEEL, body.TOE

    def one(side):
        ring = lambda *r, **m: body.boot_ring(t, *r, side=side, **m)
        at = lambda a, h: body.boot_point(np.array(float(a)), float(h), np.array(0.0), side)
        foot = rigid("foot" + body.side_of(side))
        if g.lod:
            rows = [ring(0.0, H, T, 0.071), ring(0.078, H + 0.004, T - 0.010, 0.068), ring(0.250, H + 0.042, 0.022, 0.040)]
            g.grid("upper", rows if g.lod == 1 else [rows[0], rows[2]], foot, caps=(True, g.lod == 2), out=at(0.03, 0.05))
            return
        g.grid("sole", [ring(0.0, H + 0.003, T - 0.003, 0.070), ring(0.005, H, T + 0.002, 0.0745), ring(0.024, H - 0.001, T + 0.003, 0.0750), ring(0.029, H + 0.006, T - 0.006, 0.066)], foot, caps=(True, False), out=at(0.03, 0.05))
        rows = [ring(0.026, H + 0.006, T - 0.006, 0.066), ring(0.050, H + 0.001, T - 0.001, 0.0695), ring(0.072, H + 0.001, T - 0.012, 0.0670, waist=0.06), ring(0.090, H + 0.003, T - 0.040, 0.060, waist=0.03),
                ring(0.102, H + 0.005, 0.098, 0.0560, 0.006, waist=0.0), ring(0.112, H + 0.008, 0.070, 0.0520, 0.022, waist=0.0), ring(0.116, H + 0.014, 0.060, 0.0460, 0.026, waist=0.0), ring(0.088, H + 0.024, 0.052, 0.0400, waist=0.0)]
        g.grid("upper", rows, foot, out=np.vstack([np.tile(at(0.02, 0.06), (6 * n, 1)), np.tile(at(-0.01, 0.09), (n, 1)), rows[7] + (rows[7] - at(-0.012, 0.100))]))

    g.both(one)


def pencil(g):
    """In place of the clerk's pencil: the body of the tail, which the curls lie on."""
    if g.lod:
        return
    path = [(-0.170, 0.325, 0, 0.050, 0.036), (-0.235, 0.290, 0, 0.070, 0.044), (-0.285, 0.220, 0, 0.076, 0.046), (-0.290, 0.150, 0, 0.066, 0.040), (-0.280, 0.085, 0, 0.040, 0.026), (-0.272, 0.045, 0, 0.010, 0.008)]
    p = tube(path, 10, up=(-1, 0, 0))
    g.grid("knot", from_head(p), rigid("head"), out=from_head(np.array(path)[:, :3]).repeat(10, 0), local=np.column_stack([np.tile(np.arange(10) * np.pi / 5, 6), np.repeat(np.linspace(0.0, 1.0, 6), 10)]))


def far_hair(g, base=body.far_hair):
    base(g)
    p = from_head([(-0.200, 0.330, 0), (-0.315, 0.215, 0), (-0.315, 0.020, 0)])
    r = [0.045, 0.074, 0.030]
    g.grid("hair", tube(np.column_stack([p, r, np.array(r) * 0.8]), 3, up=(-1, 0, 0)), rigid("head"), caps=(False, True), out=np.vstack([p.repeat(3, 0), p[1:2]]))


def blouse_fold(t, y):
    """Loose cloth, gathered at the hem."""
    return 0.0085 * np.sin(t * 7 + y * 26) * step(0.84, 0.70, y)


body.shirt, body.trunk_at, body.apron, body.legs, body.shoes, body.far_hair, body.pencil = shirt, trunk_at, belongings, legs, shoes, far_hair, pencil
body.lock, body.wound, body.blouse_fold = lock, wound, blouse_fold


# ---------------------------------------------------------------- her own rig
OWN = json.loads((paint.CACHE / "civilian-woman-b.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in OWN]
K = {b["name"]: np.array(b["point"], float) for b in OWN}
# Trunk by the clerk's height: height, depth and width on her.
RISE = np.array([
    (0.000, 0.155, 0.92, 0.88), (0.500, 0.655, 0.92, 0.88), (0.566, 0.692, 0.92, 0.88), (0.632, 0.726, 0.93, 0.90), (0.700, 0.776, 0.94, 0.92), (0.800, 0.856, 0.94, 0.89), (0.900, 0.938, 0.95, 0.85), (1.000, 1.022, 0.97, 0.88),
    (1.0607, 1.0828, 1.0, 1.0), (1.3, 1.3221, 1.0, 1.0),
])


# Size across each limb; the hand grows about the wrist, the boot in depth and width.
WIDE = {"arm": 0.90, "foreArm": 0.92, "leg": 0.90, "shin": 0.92, "hand": 0.97, "foot": (0.98, 0.96)}


def aligned(a, b):
    """The smallest turn that takes direction a to b."""
    v, c = np.cross(a, b), a @ b
    x = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + x + x @ x / (1 + c)


def bone(name, wide):
    """Along the bone to her length, across it by `wide`; the ends of the clerk's bone land on hers."""
    side = name[-1]
    end = {"arm": "foreArm", "foreArm": "hand", "leg": "shin", "shin": "foot"}[name[:-1]] + side
    a, b = J[end] - J[name], K[end] - K[name]
    along = unit(a)
    m = aligned(along, unit(b)) @ (wide * np.eye(3) + (np.linalg.norm(b) / np.linalg.norm(a) - wide) * np.outer(along, along))
    return m, K[name] - m @ J[name]


def refit(b):
    """The finished body on her joints: places and normals."""
    v, n = np.zeros_like(b.v), np.zeros_like(b.n)
    y = b.v[:, 1]
    rise, deep, broad = (np.interp(y, RISE[:, 0], RISE[:, k]) for k in (1, 2, 3))
    slope = (np.interp(y + 0.004, RISE[:, 0], RISE[:, 1]) - np.interp(y - 0.004, RISE[:, 0], RISE[:, 1])) / 0.008
    trunk = np.column_stack([b.v[:, 0] * deep, rise, b.v[:, 2] * broad])
    limbs = {}
    for side in "LR":
        for name in ("arm", "foreArm", "leg", "shin"):
            limbs[name + side] = bone(name + side, WIDE[name])
        limbs["hand" + side] = WIDE["hand"] * np.eye(3), K["hand" + side] - WIDE["hand"] * J["hand" + side]
        m = np.diag([WIDE["foot"][0], K["foot" + side][1] / J["foot" + side][1], WIDE["foot"][1]])
        limbs["foot" + side] = m, (K["foot" + side] - m @ J["foot" + side]) * [1, 0, 1]
    limbs["head"] = np.eye(3), K["head"] - J["head"]
    for i, row in enumerate(b.w):
        m = np.zeros((3, 3))
        for name, w in row:
            if name in ("hip", "torso", "root", "backpackSocket"):
                v[i] += w * trunk[i]
                m += w * np.diag([deep[i], slope[i], broad[i]])
            else:
                turn, move = limbs[name]
                v[i] += w * (turn @ b.v[i] + move)
                m += w * turn
        n[i] = np.linalg.solve(m.T, b.n[i])
    return v, unit(n)


# ---------------------------------------------------------------- paint
paint.GAIN |= {"shirt": 1.25, "knit": 1.0, "hem": 0.2, "pouch": 2.0, "flap": 2.0, "glasses": 1.0, "watch": 1.1, "dial": 1.6}
paint.FAMILY |= {"pouch": "pouch", "flap": "pouch", "sock": "upper", "hem": "none", "watch": "arm", "dial": "none"}
paint.SHARED += ("sock",)
paint.SKIN += ("sock",)  # Bare ankles, which turn with the rest of her skin.
paint.CREAM, paint.STRIPE, paint.RED, paint.DENIM = KHAKI, KHAKI * 0.96, KHAKI, np.array([0.142, 0.122, 0.128])
paint.TORN.pop("apron")
paint.stripes = lambda *a, **k: None
body.apron_reach = lambda y: 0 * np.asarray(y)


def hair_paint(target, h, local, kind, normal, base=paint.hair_paint):
    c = base(target, h, local, kind, normal)
    grey = (c @ paint.LUMA)[:, None]
    c = grey * [1.32, 0.90, 0.75] * 0.80
    seed, t = np.floor(local[:, 0]), local[:, 1]
    tail = (kind == "lock") * (seed >= TAIL[0]) * (seed < TAIL[1]) + 0.55 * (kind == "lock") * (seed >= 20) * (seed < TAIL[0])
    # The body of the tail is hair like the curls on it, never a dark gap between them.
    inner = (kind == "knot") & (h[:, 0] < -0.17) & (h[:, 1] < 0.30)
    tail, t = np.where(inner, 1, tail), np.where(inner, np.maximum(0.5, step(0.30, 0.02, h[:, 1])), t)
    c += (np.maximum(grey, 0.24 * inner[:, None]) * [1.44, 0.93, 0.66] * 0.95 - c) * (tail * (0.10 + 0.90 * step(0.10, 0.80, t)))[:, None]
    return c


def face_paint(h, fear, lod, base=paint.face_paint):
    c = base(h, fear, lod)
    v, w = h[:, 1], h[:, 2]
    front = step(0.03, 0.08, h[:, 0])
    iris = front * step(0.0205, 0.0185, np.hypot(np.abs(w + 0.0065) - body.EYE_W + 0.0, v - body.EYE_V)) * (c.max(1) < 0.80)
    mix(c, [0.150, 0.115, 0.110], 0.55 * iris)
    for side in (-1, 1):
        x, y, up = w * side - body.EYE_W, v - body.EYE_V, (0.009 if fear else 0.0) + 0.003 * (side < 0)
        mix(c, [0.095, 0.050, 0.045], front * stroke(x, y, [(-0.030, 0.0430 + up + 0.010 * fear, 0.0046), (-0.012, 0.0480 + up, 0.0070), (0.010, 0.0490 + up, 0.0060), (0.031, 0.0415 + up, 0.0022)]))
        if lod == 2:
            mix(c, [0.36, 0.26, 0.20], front * line(np.hypot(x - 0.0025, y), RIM_R, 0.0060))
    return c


def sewn_edge(c, edge, along):
    paint.sewn(c, edge, along, (0.66, 0.50, 0.34), half=0.0010, pitch=0.0085)


def dress_paint(target, where, normal, kind, local, base=paint.dress_paint):
    out = base(target, where, normal, kind, local)
    rows_of = lambda part: np.flatnonzero(kind == part)
    # ---- shirt: a placket open over the knitted polo neck, edged with a zigzag ribbon
    rows = rows_of("shirt")
    p = where[rows]
    turn, y, z = np.arctan2(p[:, 2], p[:, 0]), p[:, 1], np.abs(p[:, 2])
    c = paint.linen(target, p, turn * 0.15, y)
    fold = np.sin(turn * 7 + 18 * y + 3 * noise(p, 5, 46)) * step(0.82, 0.70, y)
    c *= (1 - 0.24 * step(0.1, 1, -fold) + 0.10 * step(0.1, 1, fold))[:, None]
    for path in ([(0.030, 0.815, 0.001), (0.070, 0.765, 0.006), (0.120, 0.735, 0.001)],):
        c *= (1 - 0.22 * stroke(z, y, path) + 0.12 * stroke(z, y - 0.010, path))[:, None]
    front = p[:, 0] > 0.02
    half = np.interp(y, [0.765, 0.810, 0.900, 0.985, 1.040], [0.0, 0.008, 0.024, 0.038, 0.046])
    tooth = np.abs((y / 0.034) % 1 - 0.5) * 2 * 0.0170
    opened = front & (y > 0.760)
    ribbon = opened * step(0.0008, -0.0008, z - half - 0.0110 - tooth)
    c *= paint.dark(z - half - 0.0125 - tooth, 0.0030, 0.45, opened)
    mix(c, BADGE, ribbon)
    c *= (1 + ribbon * (0.20 * noise(p, 60, 151) + 0.14 * noise(p, 150, 152)))[:, None]
    inner = opened & (z < half)
    c[inner] = (KNIT * (0.80 + 0.13 * np.sin(p[:, 2:] * 2 * np.pi / 0.0075)))[inner]
    c *= paint.dark(z - half, 0.0026, 0.60, opened)
    c *= paint.dark(z, 0.0012, 0.45, front & (y < 0.762))
    sewn_edge(c, y - 0.648, turn * 0.16)
    c *= paint.dark(y - 0.632, 0.0060, 0.35)
    out[rows] = c
    rows = rows_of("knit")
    p = where[rows]
    turn = np.arctan2(p[:, 2], p[:, 0])
    out[rows] = KNIT * (0.92 + 0.16 * np.sin(turn * 46) - 0.35 * np.exp(-(((p[:, 1] - 1.040) / 0.004) ** 2)) * 0.6)[:, None]
    out[rows_of("hem")] = KHAKI * 0.25
    # ---- rolled cuffs show the lining
    rows = rows_of("sleeve")
    v = local[rows, 1] * (len(body.SLEEVE) - 1)
    c, on = out[rows], (v > 5.95) & (v < 9.6)
    c[on] = (c @ paint.LUMA)[on, None] / 0.44 * LILAC
    out[rows] = c
    rows = rows_of("leg")
    p, v = where[rows], local[rows, 1] * (len(body.LEG) - 1)
    c, on = out[rows], v > body.CUFF - 0.5
    c[on] = (PLUM * (1 + 0.30 * noise(p, 16, 153) + 0.16 * noise(p, 70, 154))[:, None])[on]
    c *= paint.dark(v - (body.CUFF - 0.5), 0.35, 0.55)
    c *= np.where(v > body.CUFF + 3.4, 0.35, 1)[:, None]
    sewn_edge(c, np.where(on, p[:, 1] - 0.196, 1), np.arctan2(p[:, 2] - 0.16, p[:, 0]) * 0.09)
    out[rows] = c
    out[rows_of("sock")] = paint.flesh(where[rows_of("sock")], 0.10) * (0.72 + 0.28 * step(0.200, 0.165, where[rows_of("sock"), 1]))[:, None]
    # ---- pouch: a dark bag between two gathered cheeks, a stitched pocket in front
    rows = rows_of("pouch")
    p, (x, y) = where[rows], local[rows].T
    c = paint.linen(target, p, p[:, 2], p[:, 1], 7) * 0.94
    r = np.hypot(x / 0.66, (y + 0.25) / 0.98)
    c *= (1 - 0.16 * step(0.0, 1, np.sin(np.arctan2(y, x) * 14 + 2 * noise(p, 20, 155))))[:, None]
    mix(c, [0.135, 0.115, 0.108], step(1.03, 0.97, r))
    sewn_edge(c, (r - 1.10) * 0.050, np.arctan2(y, x) * 0.06)
    out[rows] = c
    rows = rows_of("flap")
    p, (x, y) = where[rows], local[rows].T
    c = paint.linen(target, p, p[:, 2], p[:, 1], 9) * 1.04
    edge = np.minimum((1 - np.abs(x)) * 0.045, (1 - np.abs(y)) * 0.036)
    sewn_edge(c, edge - 0.0055, p[:, 2] + p[:, 1])
    sewn_edge(c, y * 0.036 - 0.012, p[:, 2])
    c *= paint.dark(edge, 0.0020, 0.35) * paint.dark(y * 0.036 - 0.009, 0.0022, 0.40)
    out[rows] = c
    # ---- small things
    rows = rows_of("glasses")
    out[rows] = np.array([0.470, 0.350, 0.275]) * (1 + 0.22 * noise(where[rows], 40, 156) + 0.30 * step(0.2, 0.9, normal[rows, 1]))[:, None]
    out[rows_of("hoop")] *= [0.52, 0.62, 1.10]
    rows = rows_of("watch")
    out[rows] = np.array([0.210, 0.110, 0.085]) * (1 + 0.4 * noise(where[rows], 50, 157))[:, None]
    rows = rows_of("dial")
    elbow, wrist, *_, back = body.hand_frame(-1)
    q = where[rows] - (elbow + (wrist - elbow) * 0.855)
    r = np.linalg.norm(q - np.outer(q @ back, back), axis=1)
    out[rows] = np.where(r[:, None] < 0.0150, [0.780, 0.740, 0.660], [0.300, 0.220, 0.170])
    return out


def shoe_paint(target, out, where, normal, kind):
    """Dark leather slip-ons: worn toe, stitched apron seam, brown welt."""
    rows = np.flatnonzero(np.isin(kind, ("upper", "sole")))
    p, k = where[rows], kind[rows]
    c0, s0 = np.cos(body.YAW), np.sin(body.YAW)
    x, z, y = p[:, 0] - J["footR"][0], p[:, 2] - J["footR"][2], p[:, 1]
    a, w = x * c0 + z * s0, -x * s0 + z * c0
    c = np.tile(HIDE, (len(rows), 1)) * (1 + 0.24 * noise(p, 14, 91) + 0.14 * noise(p, 60, 92))[:, None]
    mix(c, [0.300, 0.225, 0.190], 0.55 * step(0.0, 0.5, noise(p, 20, 95) + 0.6 * noise(p, 70, 96)) * step(0.05, 0.12, a) + 0.22 * step(0.4, 0.9, normal[rows, 1]))
    crease = np.sin((a * 1.0 + 0.6 * w * w / 0.05) * 2 * np.pi / 0.020 + 2 * noise(p, 20, 97)) * step(0.05, 0.075, a) * step(0.120, 0.095, a) * step(0.070, 0.085, y)
    c *= (1 - 0.30 * step(0.2, 1, -crease) + 0.16 * step(0.2, 1, crease))[:, None]
    seam = np.where((a > 0.0) & (y > 0.05), y - np.interp(a, [0.0, 0.060, 0.110, 0.150], [0.108, 0.094, 0.082, 0.070]), 1)
    sewn_edge(c, seam, a)
    sewn_edge(c, np.where(a < 0.055, y - np.interp(a, [body.HEEL, 0.05], [0.104, 0.124]), 1), a + w)
    c *= paint.dark(y - 0.030, 0.0040, 0.55, k == "upper")
    sole = k == "sole"
    q = np.tile([0.180, 0.118, 0.090], (len(rows), 1)) * (1 + 0.25 * noise(p, 26, 98))[:, None] * paint.dark(y - 0.016, 0.0016, 0.45)
    c[sole] = q[sole]
    out[rows] = c


def far_tier(b, uv, near, base=paint.far_tier):
    done = base(b, uv, near)
    kind, out, fear = done[3], done[4], done[5]
    where = done[1]
    for c in (out, fear):
        c[kind == "pelvis"] = paint.grade(paint.DENIM)
        c[kind == "under"] *= 0.6
        # The pouch is drawn anew: its dark opening would swallow the whole block.
        rows = np.flatnonzero(kind == "pouch")
        y, z = where[rows, 1] - 0.690, where[rows, 2]
        q = np.tile(KHAKI * 0.92, (len(rows), 1))
        mix(q, [0.170, 0.145, 0.130], 0.85 * step(1.05, 0.85, np.hypot(z / 0.036, (y - 0.018) / 0.024)) * (y > 0.012))
        q *= (1 - 0.35 * line(y, 0.010, 0.0035) * (np.abs(z) < 0.045))[:, None]
        c[rows] = paint.grade(q)
    return done


paint.hair_paint, paint.face_paint, paint.dress_paint, paint.shoe_paint, paint.far_tier = hair_paint, face_paint, dress_paint, shoe_paint, far_tier



def main():
    near = None
    for lod in range(3):
        b = body.sculpt(lod)
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())))
        v, n = refit(b)
        if "--shape" in sys.argv:
            continue
        uv = paint.unwrap(b, paint.SIZE[lod])
        done = paint.near_tier(b, uv) if lod == 0 else paint.far_tier(b, uv, near)
        near = near or done
        used, where, _, kind, calm, fear, _, claw = done
        paint.tiers(paint.WEB / f"skin.civilian-woman-b.lod{lod}.webp", lod, used, where, kind, calm, fear, claw)
        flat = [(i, NAMES.index(name), w) for i, row in enumerate(b.w) for name, w in row]
        up = uv * [0.5, -1] + [0, 1]
        np.savez(paint.CACHE / f"civilian-woman-b.lod{lod}.npz", v=v, f=b.f, uv=up.reshape(-1, 2), w=np.array(flat), role=b.role, n=n)


if __name__ == "__main__":
    main()
