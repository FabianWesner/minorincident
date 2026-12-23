"""Mr. Okafor in his flat cap and wine-red slipover, on the body of the old man in the beret (skin.civilian-elderly):
only what differs from him is modelled and painted here.

    sh tools/blender/figures/reuse/stage.sh mr-okafor.aftermath civilian-elderly

Trunk, arms, hands, trousers, boots, unwrapping and the paint and tier pipeline are the other man's own functions. New are
the cap with its peak, white curls round a bare forehead, brows and moustache, a heavier face, thin round spectacles, sleeves
that keep their volume when an arm reaches out, and the wounds. All of it is drawn on the other man's joints; `refit` moves the
finished body onto Mr. Okafor's own rig, which stands 14 % lower and carries a larger head, larger hands and larger boots.
"""

import json
from pathlib import Path
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [str(ROOT / "assets/skin.civilian-elderly"), str(ROOT / "tools/blender/figures")]
import paint  # noqa: E402
import sculpt as body  # noqa: E402
from paint import flesh, line, linen, mix, noise, ribs, seam, stitches, stroke  # noqa: E402
from reuse.sheets import between, curve, rigid, side_of, step, unit  # noqa: E402

J, from_head, on_hair, tube = body.J, body.from_head, body.on_hair, body.tube
NAME = "mr-okafor.aftermath"
# Sizes on his own rig, against the other man's: head, hands, boots.
HEAD, HAND, BOOT = 1.04, 1.12, 1.13

# ---------------------------------------------------------------- shape: tables
# Round, wide open eyes; brow, lid and mouth keep the places the living-face shader draws them at.
body.EYE_RW = paint.EYE_RW = 0.0320
body.EYE_RV = paint.EYE_RV = 0.0325
body.TRUNK = [(y, w * k, f * k, b * k) for (y, w, f, b), k in zip(body.TRUNK, (1.03, 1.15, 1.15, 1.14, 1.15, 1.15, 1.14, 1.12, 1.08, 1.05, 1.03, 1.0, 1.0))]
body.LEG = [(y, x, z * 1.03, w * 1.10, d * 1.08) for y, x, z, w, d in body.LEG]
body.FACE = [
    # height, half width, front, back: broad jowls over a square chin
    (0.030, 0.066, 0.146, -0.050), (0.037, 0.098, 0.174, -0.080), (0.050, 0.126, 0.192, -0.100), (0.072, 0.146, 0.203, -0.115), (0.100, 0.153, 0.207, -0.125),
    (0.135, 0.151, 0.205, -0.130), (0.178, 0.145, 0.201, -0.130), (0.218, 0.141, 0.197, -0.130), (0.258, 0.135, 0.190, -0.130), (0.300, 0.122, 0.172, -0.120),
]
body.RING_W, body.RING_V, body.RING_RW, body.RING_RV = 0.0610, body.EYE_V - 0.003, 0.0475, 0.0475
MOUTH = (0.0930, 0.0190, 0.0125)  # middle, half width, half height of the open lips under the moustache

# A flat cap: low, wide, drawn forward over its peak. Radius, height over the band, shift forward.
body.HAT = np.array([0.012, 0.268, 0.0])
body.LEAN = 0.115
body.CROWN = [(0.166, -0.006, 0.0), (0.178, -0.003, 0.0), (0.182, 0.008, 0.0), (0.208, 0.006, 0.004), (0.226, 0.018, 0.008), (0.232, 0.036, 0.010), (0.226, 0.058, 0.008), (0.203, 0.082, 0.002), (0.152, 0.106, -0.006), (0.082, 0.122, -0.010)]

# Bearing, height and stand-off along each lock; half width; layer. The other man's hair without his fringe, in shorter waves.
body.FRINGE = []
body.TEMPLE = [
    # waves swept back from the bare temple over the ear
    ([(60, 0.284, 0.000), (66, 0.258, 0.018), (78, 0.236, 0.034), (92, 0.240, 0.040)], 0.032, 0),
    ([(60, 0.256, 0.000), (66, 0.230, 0.018), (78, 0.206, 0.034), (94, 0.212, 0.044)], 0.032, 0),
    ([(74, 0.282, 0.002), (86, 0.262, 0.026), (100, 0.242, 0.040), (113, 0.250, 0.052)], 0.034, 0),
    ([(88, 0.246, 0.002), (100, 0.224, 0.026), (113, 0.202, 0.040), (125, 0.212, 0.056)], 0.034, 0),
    ([(98, 0.280, 0.004), (112, 0.254, 0.026), (126, 0.226, 0.040), (138, 0.234, 0.062)], 0.036, 0),
    ([(108, 0.216, 0.000), (121, 0.186, 0.024), (133, 0.162, 0.038), (144, 0.172, 0.064)], 0.036, 0),
    # sideburn in front of the ear
    ([(61, 0.226, 0.000), (65, 0.196, 0.018), (66, 0.156, 0.020), (62, 0.116, 0.006)], 0.027, 0),
    # behind the ear and down the nape, tips flicked up and out
    ([(108, 0.134, 0.000), (120, 0.094, 0.012), (133, 0.068, 0.022), (143, 0.076, 0.050)], 0.031, 1),
    ([(126, 0.250, 0.000), (142, 0.214, 0.026), (157, 0.180, 0.040), (168, 0.190, 0.066)], 0.037, 0),
    ([(132, 0.192, 0.000), (147, 0.150, 0.020), (160, 0.120, 0.032), (171, 0.132, 0.062)], 0.036, 0),
    ([(136, 0.138, 0.000), (148, 0.096, 0.014), (160, 0.066, 0.022), (170, 0.070, 0.046)], 0.033, 1),
    ([(150, 0.292, 0.000), (162, 0.262, 0.024), (173, 0.226, 0.036), (182, 0.214, 0.056)], 0.041, 0),
    ([(150, 0.228, 0.000), (162, 0.196, 0.022), (173, 0.164, 0.034), (181, 0.160, 0.050)], 0.036, 0),
    ([(162, 0.128, 0.000), (171, 0.086, 0.014), (177, 0.054, 0.020), (180, 0.050, 0.040)], 0.030, 0),
]


def rim_v(turn):
    """Down to the brow under the cap; there it is painted as his bare forehead (near_tier), hair starts behind the temples."""
    a = np.degrees(np.abs((turn + np.pi) % (2 * np.pi) - np.pi))
    return np.interp(a, [0, 57, 65, 71, 82, 98, 112, 135, 180], [0.258, 0.258, 0.214, 0.170, 0.166, 0.172, 0.085, 0.048, 0.042])


# ---------------------------------------------------------------- shape: sheets
def face_at(turn, v, base=body.face_at):
    """A bulbous nose, pouches under the eyes and a chin set lower."""
    p = base(turn, v)
    a, ahead = np.abs(p[..., 2]), step(0.0, 0.45, np.cos(turn))
    bump = lambda cw, cv, rw, rv: np.exp(-(((a - cw) / rw) ** 2) - ((v - cv) / rv) ** 2)
    # The other man's button gives way to a ball with two wings below a broad bridge.
    p[..., 0] -= ahead * 0.068 * np.exp(-((a / 0.0250) ** 2.4) - (np.abs((v - 0.151) / 0.0220) ** 2.4))
    ball = np.sqrt(np.clip(1 - (a / 0.0310) ** 2 - ((v - 0.1490) / 0.0245) ** 2, 0, 1))
    p[..., 0] += ahead * np.maximum(0.054 * ball**0.75, 0.030 * np.exp(-((a / 0.0150) ** 2) - ((v - 0.174) / 0.018) ** 2))
    p[..., 0] += ahead * (0.007 * bump(0.026, 0.1390, 0.008, 0.009) + 0.004 * bump(body.EYE_W, 0.136, 0.026, 0.008))
    # No smile: the lips of the open mouth lie flat under the moustache.
    p[..., 0] += ahead * (0.005 * bump(0, MOUTH[0] - 0.020, 0.024, 0.007) - 0.010 * bump(0, MOUTH[0] - 0.001, 0.016, 0.009))
    low = step(0.088, 0.032, v)
    p[..., 1] = p[..., 1] - 0.020 * low
    p[..., 0] += 0.007 * low * ahead
    return p


def on_face(w, v, off):
    p = face_at(body.turn_of(np.array(w), np.array(v)), np.array(v, float))
    return p + unit(np.array([1.0, 0.0, 1.1 * w / 0.10 if abs(w) < 0.10 else np.sign(w) * 1.1])) * off


# The moustache sweeps out from under the nose and droops past the lip; the brows are two tufts each.
MOUSTACHE = [
    ([(0.002, 0.1290, 0.010), (0.014, 0.1250, 0.019), (0.030, 0.1130, 0.018), (0.046, 0.0990, 0.010)], 0.0190, 0),
    ([(0.004, 0.1240, 0.012), (0.011, 0.1180, 0.020), (0.020, 0.1080, 0.018), (0.028, 0.0970, 0.010)], 0.0155, 0),
    ([(0.010, 0.1260, 0.006), (0.026, 0.1200, 0.015), (0.044, 0.1090, 0.015), (0.062, 0.0970, 0.009)], 0.0150, 0),
]
BROWS = [
    ([(0.017, 0.2370, 0.004), (0.031, 0.2470, 0.015), (0.050, 0.2490, 0.017), (0.068, 0.2440, 0.012)], 0.0160, 0),
    ([(0.042, 0.2420, 0.004), (0.060, 0.2480, 0.015), (0.078, 0.2410, 0.016), (0.096, 0.2250, 0.012)], 0.0145, 0),
]


def lock(g, path, width, shade, steps=6, whole=False, side=1, part="lock"):
    """A soft wave of hair: full to its last third and rounded into its point, four-sided where its back can be seen."""
    p = np.asarray(path, float)
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1) ** 0.5)])
    t = 1 - (1 - np.linspace(0, 1, steps)) ** 1.2
    p = body.CubicSpline(far / far[-1], p)(t)
    size = width * np.interp(t, [0, 0.20, 0.45, 0.72, 0.90, 1], [0.78, 1.0, 1.0, 0.80, 0.46, 0.05])
    out = unit(p - [body.HAIR_U, body.HAIR_V - 0.03, 0])
    ups = from_head(out) - from_head(np.zeros(3))
    rings = tube(np.column_stack([from_head(p), size, size * 0.52]), 3, up=ups)
    around = np.array([1 / 6, 0.5, 5 / 6])
    local = np.column_stack([np.tile(around, steps) + 2 * shade + whole, np.repeat(t, 3)])
    g.grid(part, rings[:, [2, 0, 1]] * [1, 1, side], rigid("head"), closed=whole, local=local, like=(part, steps, shade, whole), out=from_head(np.repeat(p - out * 0.02, 3, 0) * [1, 1, side]))


def hair(g, base=body.hair):
    base(g)

    def one(side):
        for path, width, shade in (*MOUSTACHE, *BROWS):
            p = np.array([on_face(*q) for q in path])
            if g.lod == 0:
                lock(g, p, width, shade, 5, side=side, part="whisker")
        if g.lod == 1:
            # From afar one tuft; brows, and in the farthest tier the moustache too, are painted.
            p = np.array([[0.232, 0.112, 0.0], [0.226, 0.134, 0.0], on_face(0.034, 0.128, 0.014), on_face(0.056, 0.098, 0.008)])
            g.add("hair", from_head(p * [1, 1, side]), [(0, 1, 2), (0, 2, 3)], rigid("head"), out=from_head([0.05, 0.13, 0]))

    g.both(one)


def hat_at(t, r, h, shift=0.0, base=body.hat_at):
    """The crown falls forward onto the peak and sits a little fuller behind."""
    front = step(0.1, 1.0, np.cos(t)) * step(0.175, 0.215, r)
    h = np.where(np.asarray(r) < 1e-6, np.minimum(h, 0.1285), h)  # A round crown, no point.
    return base(t, r, h - 0.030 * front * step(0.10, 0.02, h) - 0.014 * front, shift + 0.016 * front)


def cap(g, base=body.beret):
    grid, crown = g.grid, body.CROWN
    g.grid = lambda part, *rest, **more: None if part == "nib" else grid(part, *rest, **more)
    if g.lod:
        # No gap to the plainer hair behind.
        body.CROWN = [crown[0], (0.176, -0.030, 0.0), *crown[2:]]
    base(g)
    g.grid, body.CROWN = grid, crown
    n = [7, 3, 3][g.lod]
    t = np.linspace(0, np.radians(74), n)

    def one(side):
        # The peak: a stiff crescent under the crown, bent down at its sides.
        reach = np.cos(t / np.radians(74) * np.pi / 2) ** 0.55
        edge = lambda r, h: base_hat(t, 0.172 + r * reach, h - 0.010 * np.sin(t) ** 2 - 0.016 * (r > 0) * reach)
        rows = [edge(0.0, 0.006), edge(0.086, 0.009), edge(0.090, 0.001), edge(0.084, -0.004), edge(0.0, -0.004)] if g.lod == 0 else [edge(0.0, 0.004), edge(0.088, 0.002), edge(0.0, -0.004)]
        middle = edge(0.045, 0.0)
        u, v = np.meshgrid(t, np.linspace(0, 1, len(rows)))
        g.grid("peak", from_head(rows) * [1, 1, side], rigid("head"), closed=False, out=from_head(np.tile(middle, (len(rows), 1))) * [1, 1, side], local=np.column_stack([u.ravel(), v.ravel()]))

    g.both(one)


base_hat = body.hat_at


def spectacles(g, base=body.spectacles):
    """Thin round wire; hinges, arms and bridge are the other man's."""
    grid = g.grid

    def wire(part, rings, *rest, **more):
        if part != "frame":
            return grid(part, rings, *rest, **more)
        side = np.sign(np.asarray(body.to_head(np.asarray(rings[0])))[:, 2].mean())
        n = 20
        a = np.arange(n) * 2 * np.pi / n
        at = lambda r, d: np.column_stack([body.frame_front(body.RING_W + np.cos(a) * body.RING_RW) + d, body.RING_V + np.sin(a) * (body.RING_RV + r), (body.RING_W + np.cos(a) * (body.RING_RW + r)) * side])
        rows = [at(0.0052, 0.0005), at(-0.0030, 0.0048), at(-0.0030, -0.0042), at(0.0052, 0.0005)]
        u, v = np.meshgrid(a, np.linspace(0, 1, 4))
        grid("frame", from_head(rows), rigid("head"), out=from_head(np.tile(at(0.0003, 0.0003), (4, 1))), local=np.column_stack([u.ravel(), v.ravel()]))

    g.grid = wire
    base(g)
    g.grid = grid


def vest(g, base=body.vest):
    """The raw neck fills the collar, and is hidden until the head is off."""
    base(g)
    for i, part in enumerate(g.part):
        if part == "plug":
            g.v[i], g.role[i] = (np.array(g.v[i]) + [0.004, 0.030, 0]).tolist(), CAP


def ear(g, side, base=body.ear):
    """An old man's ears are larger."""
    first = len(g.v)
    base(g, side)
    for i in range(first, len(g.v)):
        q = body.to_head(np.array(g.v[i])) - body.EAR * [1, 1, side]
        g.v[i] = from_head(body.EAR * [1, 1, side] + [-0.003, -0.004, 0.007 * side] + q * [1.12, 1.12, 1.06]).tolist()


def sleeve(g, base=body.sleeve):
    """Between armhole and upper arm the cloth gives way ring by ring, so a raised arm keeps a round shoulder."""
    first = len(g.v)
    base(g)
    if g.lod:
        return
    n = 10
    for i in range(first, len(g.v)):
        ring, k = (i - first) % (12 * n) // n, side_of(g.v[i][2])
        share = (0, 0.10, 0.50, 0.92)
        if ring < 4:
            g.w[i] = between("torso", "arm" + k, share[ring])
        # Fuller where it leaves the armhole.
        if ring in (2, 3):
            mid = np.array([(-0.030, 1.004, 0.198), (-0.030, 0.944, 0.231)][ring - 2]) * [1, 1, np.sign(g.v[i][2])]
            g.v[i] = (mid + (np.array(g.v[i]) - mid) * 1.07).tolist()


# Roles that name a raw end (assets/crowdParts.ts): the head's, then one per joint. The game draws it only once that part is gone.
CAP = -100
CUTS = {k: CAP - 11 - i for i, k in enumerate(("armL", "armR", "foreArmL", "foreArmR", "legL", "legR", "shinL", "shinR", "handL", "handR"))}
BELOW = {"foreArm": "hand", "arm": "foreArm", "leg": "shin", "hip": "leg"}


def wound(g, at, way, r, hold, base=body.wound):
    """The other man hides his raw ends inside the limb; these are drawn at the cut only, so they fill it."""
    cut = BELOW[hold[0][0].rstrip("LR")] + side_of(at[2])
    first = len(g.v)
    base(g, at + way * (0.008 if cut.startswith("hand") else 0.004), way, r * {"hand": 1.42, "foreArm": 1.24, "leg": 1.12, "shin": 1.12}[cut[:-1]], hold)
    # Its rim reaches far back into the cloth or skin that is left.
    for i in range(first + 6, first + 12):
        g.v[i] = (np.array(g.v[i]) - way * 0.050).tolist()
    g.role[first:] = [CUTS[cut]] * (len(g.v) - first)


def shoulder(g, side):
    """The shirt rounds out of the armhole, so nobody looks past a raised arm into it. On it lies the raw end that the
    game hides until the arm is gone (cap codes of assets/crowdParts.ts)."""
    mirror, hold = [1, 1, side], rigid("torso")
    a = np.arange(8) * 2 * np.pi / 8
    rows = [body.armhole(a, 0.93, -0.012), body.armhole(a, 0.72, 0.018)]
    tip = body.HOLE + body.HOLE_WAY * 0.036
    g.grid("gusset", np.array(rows) * mirror, hold, caps=(False, True), out=(body.HOLE - body.HOLE_WAY * 0.1) * mirror)
    g.v[-1] = (tip * mirror).tolist()
    a = np.arange(6) * 2 * np.pi / 6
    disc = np.vstack([body.armhole(a, 0.70, 0.046), [body.HOLE + body.HOLE_WAY * 0.070]])
    g.add("wound", disc * mirror, [(i, (i + 1) % 6, 6) for i in range(6)], hold, np.vstack([np.column_stack([np.cos(a), np.sin(a)]), [[0, 0]]]), out=(body.HOLE - body.HOLE_WAY) * mirror, role=CUTS["arm" + side_of(side)])


def arms(g, base=body.arms):
    """Heavier forearms."""
    first = len(g.v)
    add = g.add
    g.add = lambda part, *rest, **more: None if part == "gusset" else add(part, *rest, **more)
    base(g)
    g.add = add
    if g.lod:
        return
    g.both(lambda side: shoulder(g, side))
    path = np.array([(0.690, 0.022, 0.306), (0.730, 0.016, 0.299), (0.775, 0.008, 0.285), (0.825, -0.002, 0.268), (0.870, -0.012, 0.252), (0.920, -0.022, 0.232)])
    for i in range(first, len(g.v)):
        x, y, z = g.v[i]
        if g.part[i] == "arm" and 0.695 < y < 0.86:
            c = np.array([np.interp(y, path[:, 0], path[:, 1]), y, np.sign(z) * np.interp(y, path[:, 0], path[:, 2])])
            g.v[i] = (c + (np.array(g.v[i]) - c) * (1 + 0.09 * step(0.695, 0.75, y) * step(0.86, 0.83, y))).tolist()


body.rim_v, body.face_at, body.lock, body.hair, body.hat_at, body.beret, body.spectacles, body.ear, body.sleeve, body.arms, body.vest, body.wound = rim_v, face_at, lock, hair, hat_at, cap, spectacles, ear, sleeve, arms, vest, wound


# ---------------------------------------------------------------- onto his own rig
OWN = {b["name"]: np.array(b["point"], float) for b in json.loads((paint.CACHE / f"{NAME}.lod0.json").read_text())["bones"]}
SIZE = OWN["legR"][1] / J["legR"][1]
SKULL = ("face", "ear", "hair", "lock", "whisker", "beret", "peak", "frame", "temple")


def refit(b):
    """Everything shrinks with the rig; head, hands and boots grow back about their own joints."""
    v = b.v * SIZE
    skull = np.isin(b.part, SKULL)
    v[skull] = OWN["head"] + (b.v[skull] - J["head"]) * HEAD
    neck = b.part == "neck"
    grow = step(1.09, 1.20, b.v[neck][:, 1])[:, None]
    v[neck] *= 1 + (0.10 + 0.36 * step(1.12, 1.085, b.v[neck][:, 1]))[:, None] * [1, 0, 1]  # It fills the collar.
    v[neck] += (OWN["head"] + (b.v[neck] - J["head"]) * HEAD * [0.95, 1, 0.95] - v[neck]) * grow
    for side, k in ((-1, "L"), (1, "R")):
        mine = np.sign(b.v[:, 2]) == side
        wrist = body.WRIST * [1, 1, side] * SIZE
        hand = np.isin(b.part, ("arm", "finger", "thumb")) & mine
        v[hand] += (v[hand] - wrist) * ((HAND - 1) * step(0.735, 0.690, b.v[hand][:, 1]))[:, None]
        boot = np.isin(b.part, ("sole", "upper", "lace")) & mine
        middle = np.array([J["foot" + k][0] + 0.004, 0.0, J["foot" + k][2]]) * SIZE
        v[boot] = middle + (v[boot] - middle) * BOOT
    return v


# ---------------------------------------------------------------- paint
WINE, TWEED, WOOL = np.array([0.350, 0.084, 0.092]), np.array([0.350, 0.240, 0.165]), np.array([0.330, 0.225, 0.150])
paint.WOOL, paint.TWEED, paint.LINEN = WINE, WOOL, np.array([0.690, 0.605, 0.490])
paint.FLESH = np.array([0.770, 0.510, 0.375])
paint.GAIN.update(peak=1.4, whisker=2.6, neck=1.1)  # A small neck patch drew in the collar beside it from afar.
paint.FAMILY.update(peak="beret", whisker="none")
paint.HAIR = ("hair", "lock", "whisker")
paint.SHARED = (*paint.SHARED, "peak")


def hair_paint(h, local, kind, normal, base=paint.hair_paint):
    """White with warm grey depths."""
    tuft = kind == "whisker"
    c = base(h, local, np.where(tuft, "lock", kind), normal)
    c = np.clip((c - 0.60) * 1.30 + [0.640, 0.610, 0.560], 0.10, 0.96)
    c[kind == "hair"] += 0.10
    c[tuft] = np.clip(c[tuft] * [1.14, 1.12, 1.06] + 0.05, 0, 1)
    return c


def face_paint(h, fear, lod):
    """The living face in head-frame metres."""
    v, w = h[:, 1], h[:, 2]
    a = np.abs(w)
    front = step(0.03, 0.08, h[:, 0])
    big = [1.0, 1.10, 1.22][lod]
    glow = lambda cw, cv, rw, rv: np.exp(-(((a - cw) / rw) ** 2) - ((v - cv) / rv) ** 2)
    c = flesh(h)
    mix(c, [0.76, 0.36, 0.25], front * 0.46 * glow(0.082, 0.112, 0.034, 0.028))
    mix(c, [0.60, 0.34, 0.22], 0.40 * step(0.045, 0.010, v) + 0.35 * step(0.10, 0.145, a) * front)
    mix(c, [0.79, 0.37, 0.27], front * 0.62 * np.exp(-((a / 0.029) ** 4) - ((v - 0.146) / 0.018) ** 4))
    mix(c, [0.93, 0.66, 0.51], front * 0.55 * np.exp(-(((w - 0.007) / 0.010) ** 2) - ((v - 0.159) / 0.006) ** 2))
    mix(c, [0.40, 0.17, 0.11], front * 0.75 * glow(0.013, 0.1325, 0.0055, 0.0030))
    mix(c, [0.55, 0.27, 0.18], front * 0.50 * line(np.hypot((a - 0.026) / 0.012, (v - 0.142) / 0.013), 1.0, 0.13) * (a > 0.026))
    if lod == 0:
        # Seventy years: lines across the forehead, folds beside nose and mouth, crow's feet, liver spots.
        crease = 0
        for at, bow, half in ((0.2620, 0.9, 0.0011), (0.2720, 0.7, 0.0011), (0.2810, 0.6, 0.0010)):
            crease = np.maximum(crease, line(v - at + bow * (a - 0.035) ** 2 * 2.4 - 0.0015 * np.sin(w * 90), 0, half) * step(0.085, 0.060, a) * 0.55)
        fold = stroke(a, v, [(0.030, 0.140, 0.0012), (0.047, 0.127, 0.0020), (0.060, 0.106, 0.0019), (0.062, 0.084, 0.0009)])
        frown = stroke(a, v, [(0.0075, 0.2320, 0.0010), (0.0095, 0.2440, 0.0016), (0.0080, 0.2560, 0.0008)])
        feet = np.zeros(len(h))
        for dv, tilt in ((0.012, 0.35), (0.000, 0.02), (-0.012, -0.30)):
            feet = np.maximum(feet, stroke(a, v, [(0.093, body.EYE_V + dv, 0.0011), (0.106, body.EYE_V + dv + tilt * 0.013, 0.0013), (0.117, body.EYE_V + dv + tilt * 0.026, 0.0005)]))
        lines = np.maximum.reduce([crease, fold * 0.40, frown * 0.8, feet * 0.6])
        mix(c, [0.47, 0.235, 0.155], front * lines * 0.80)
        mix(c, [0.92, 0.64, 0.49], front * 0.28 * line(v - 0.2670 + 1.8 * (a - 0.035) ** 2, 0, 0.0022) * step(0.085, 0.060, a))
        mix(c, [0.53, 0.29, 0.18], front * 0.20 * step(0.27, 0.36, noise(h, 85, 81)) * step(0.050, 0.085, a))
        mix(c, [0.55, 0.30, 0.19], front * 0.40 * step(0.24, 0.34, noise(h, 95, 82)) * step(0.250, 0.262, v))
    # Pouches under the eyes.
    pouch = np.hypot((a - body.EYE_W) / 0.040, (v - body.EYE_V - 0.004) / 0.050)
    mix(c, [0.56, 0.29, 0.20], front * 0.60 * line(pouch, 1.0, 0.055) * step(-0.012, -0.030, v - body.EYE_V))
    mix(c, [0.72, 0.41, 0.31], front * 0.50 * step(1.0, 0.8, pouch) * step(-0.010, -0.030, v - body.EYE_V))
    # The hollow under the brows.
    mix(c, [0.55, 0.29, 0.20], front * 0.45 * glow(body.EYE_W, 0.224, 0.040, 0.010))
    for side in (-1, 1):
        x, y = w * side - body.EYE_W, v - body.EYE_V
        rw, rv = body.EYE_RW * 0.96 * big, body.EYE_RV * 1.0 * big * (1.05 if fear else 1.0)
        e = np.hypot(x / rw, y / rv)
        mix(c, [0.52, 0.26, 0.18], front * 0.50 * step(1.34, 1.05, e))
        mix(c, [0.24, 0.11, 0.075], front * step(1.09, 1.03, e))
        white = front * step(1.03, 0.96, e)
        mix(c, [0.93, 0.905, 0.865], white)
        mix(c, [0.62, 0.56, 0.54], white * 0.70 * step(0.35, 0.95, y / rv))
        mix(c, [0.80, 0.60, 0.54], white * 0.45 * step(0.72, 1.0, e))
        # He looks a little to his left, as in the picture; both sides alike so no squint.
        ix, iy = w + 0.0060 - side * (body.EYE_W - 0.004), y + 0.000
        rx = (0.0145 if fear else 0.0180) * big
        r = np.hypot(ix, iy) / rx
        iris = white * step(1.05, 0.96, r)
        ray = np.arctan2(iy, ix)
        mix(c, [0.13, 0.060, 0.035], iris)
        k = iris * step(0.94, 0.80, r)
        amber = np.array([0.66, 0.330, 0.085]) * (1 + 0.30 * np.sin(ray * 19) + 0.18 * np.sin(ray * 37 + 1))[:, None]
        c += (np.clip(amber, 0, 1) - c) * k[:, None]
        mix(c, [0.93, 0.62, 0.20], k * 0.75 * step(0.05, 0.75, -iy / rx) * step(0.42, 0.62, r))
        mix(c, [0.25, 0.11, 0.050], k * 0.65 * step(0.10, 0.80, iy / rx))
        mix(c, [0.025, 0.018, 0.020], iris * step(0.54, 0.45, r))
        mix(c, [1, 1, 1], front * step(1.15, 0.85, np.hypot(ix - 0.0060, iy - 0.0078) / (0.0046 * big)))
        mix(c, [0.90, 0.86, 0.80], front * 0.75 * step(1.3, 0.7, np.hypot(ix + 0.0065, iy + 0.0075) / (0.0021 * big)))
        # A heavy upper lid with its crease, a thin lower one.
        mix(c, [0.16, 0.075, 0.055], front * stroke(x, y, [(-rw * 1.04, 0.002, 0.0010), (-rw * 0.72, rv * 0.72, 0.0024), (0, rv * 1.03, 0.0031), (rw * 0.74, rv * 0.72, 0.0030), (rw * 1.10, rv * 0.04, 0.0014)]))
        if lod == 0:
            mix(c, [0.50, 0.25, 0.17], front * 0.65 * stroke(x, y, [(-rw * 0.95, rv * 0.72, 0.0008), (-rw * 0.4, rv * 1.22, 0.0015), (rw * 0.45, rv * 1.24, 0.0015), (rw * 1.10, rv * 0.70, 0.0008)]))
        else:
            # Brows that are no longer modelled.
            mix(c, [0.86, 0.83, 0.78], front * stroke(w * side, v, [(0.018, 0.232 + 0.004 * fear, 0.006), (0.040, 0.244, 0.0095), (0.066, 0.244, 0.0090), (0.092, 0.232, 0.005)]))
    # The open mouth: upper teeth under the moustache, the tongue behind the lower lip.
    at, half, tall = MOUTH
    if fear:
        at, tall = at - 0.004, tall * 1.45
    m = np.hypot(w / (half * big), (v - at) / (tall * big))
    mix(c, [0.68, 0.33, 0.25], front * step(1.55, 1.15, m) * step(at + 0.004, at - 0.004, v) * 0.85)
    mix(c, [0.86, 0.52, 0.41], front * 0.45 * np.exp(-((w / 0.012) ** 2) - ((v - at + tall * 1.30) / 0.0030) ** 2))
    mix(c, [0.44, 0.20, 0.13], front * 0.45 * np.exp(-((w / 0.018) ** 2) - ((v - at + tall * 2.05) / 0.0035) ** 2))
    mix(c, [0.17, 0.040, 0.040], front * step(1.06, 0.94, m))
    mix(c, [0.62, 0.235, 0.215], front * step(0.95, 0.80, np.hypot(w / (half * 0.72), (v - at + tall * 0.62) / (tall * 0.42))))
    tooth = 1 - 0.30 * np.exp(-((((w / 0.0072) % 1 - 0.5) / 0.09) ** 2))
    teeth = front * step(0.97, 0.88, m) * step(at + tall * 0.22, at + tall * 0.34, v)
    c += (np.array([0.93, 0.87, 0.76]) * tooth[:, None] - c) * teeth[:, None]
    if lod:
        rim = np.zeros(len(h))
        for side in (-1, 1):
            rim = np.maximum(rim, line(np.hypot((w * side - body.RING_W) / body.RING_RW, (v - body.RING_V) / body.RING_RV), 1.0, 0.085 if lod == 1 else 0.12))
        rim = np.maximum(rim, line(v, body.RING_V + 0.006, 0.0040 * lod) * (a < 0.014))
        rim = np.maximum(rim, line(v, body.RING_V + 0.008, 0.0060) * (a > 0.108))
        mix(c, [0.27, 0.135, 0.080], np.where(a > 0.10, 1.0, front) * rim * (h[:, 0] > -0.02))
        if lod == 2:
            mix(c, [0.86, 0.83, 0.78], front * stroke(a, v, [(0.0, 0.123, 0.008), (0.022, 0.118, 0.009), (0.050, 0.104, 0.005)]))
    return c


def knit(arc, y, p, seed=0):
    """Fine cable knit: slanting stitches lean against each other from rib to rib."""
    pitch = 0.0215
    rib = arc / pitch
    lean = np.where(rib % 2 < 1, 1.0, -1.0)
    slant = np.sin((y + lean * (rib % 1 - 0.5) * pitch * 0.95) * 2 * np.pi / 0.0098)
    groove = np.abs(rib % 1 - 0.5) * 2
    return 1 + 0.26 * slant - 0.34 * step(0.74, 1.0, groove) + 0.12 * step(0.5, 0.0, groove) + 0.30 * noise(p, 120, 44 + seed) + 0.16 * noise(p, 14, 43 + seed)


def herringbone(p, across, along, tint, seed):
    pitch = 0.0165
    lean = np.where((across / pitch) % 2 < 1, 1.0, -1.0)
    weave = np.sin((along + lean * ((across % pitch) - pitch / 2)) * 2 * np.pi / 0.0092)
    return tint * (1 + 0.30 * weave + 0.34 * noise(p, 130, seed) + 0.16 * noise(p, 15, seed + 1))[:, None]


def dress_paint(where, normal, kind, local, base=paint.dress_paint):
    out = base(where, normal, kind, local)
    # ---- one colour of wool without the other man's diamonds (what shows in the neck opening is painted already)
    rows = np.flatnonzero(kind == "vest")
    p, turn, y = where[rows], local[rows, 0], local[rows, 1]
    arc = np.where(p[:, 0] < -0.02, np.pi - turn, turn) * 0.205
    c = WINE * knit(arc, y, p)[:, None]
    c *= (1 + 14 * body.shirt_fold(turn, y))[:, None]
    hem = step(0.7125, 0.7085, y)
    c += (WINE * 1.06 * ribs(arc, 0.0150, p)[:, None] - c) * hem[:, None]
    c *= (1 - 0.50 * np.exp(-(((y - 0.711) / 0.0045) ** 2)))[:, None]
    gap = np.abs(p[:, 2]) - body.vee(y) - 0.06 * step(1.058, 1.080, y)
    c *= (1 - 0.40 * step(0.030, 0.012, gap - 0.004) * (p[:, 0] > 0) * (y > 0.92) - 0.35 * step(1.075, 1.095, y))[:, None]
    # Dust of the street on the lower half.
    dust = step(0.06, 0.30, noise(p, 9, 61) + 0.5 * noise(p, 40, 62)) * step(0.95, 0.75, y)
    mix(c, [0.430, 0.255, 0.215], 0.24 * dust)
    out[rows] = c
    # ---- the cap: herringbone tweed in panels, stitched round the band and the peak
    rows = np.flatnonzero(np.isin(kind, ("beret", "peak")))
    p, turn, v, brim = where[rows], local[rows, 0], local[rows, 1], kind[rows] == "peak"
    c = herringbone(p, turn * 0.215, np.where(brim, v * 0.17, v * 0.26), TWEED, 64)
    flat = step(0.80, 0.86, v)[:, None] * ~brim[:, None]
    c += (herringbone(p, p[:, 2], p[:, 0], TWEED, 64) - c) * flat
    mix(c, [0.455, 0.325, 0.225], 0.50 * step(0.55, 0.95, v) * ~brim * (0.7 + 0.9 * noise(p, 22, 66)))
    mix(c, [0.150, 0.095, 0.062], 0.75 * step(0.62, 0.38, v) * step(0.20, 0.34, v) * ~brim)
    c *= (1 - 0.55 * np.exp(-(((v - 0.265) / 0.040) ** 2)) * ~brim)[:, None]
    h = body.to_head(p)
    top = ~brim & (v > 0.36)
    thread = [0.560, 0.400, 0.260]
    # Seams: over the crown from ear to ear, and one from the back to it.
    cross = h[:, 0] + 0.012 - 0.9 * h[:, 2] ** 2
    seam(c, np.where(top, cross, 1), 0.0042, 0.60)
    stitches(c, np.where(top, cross - 0.0085, 1), h[:, 2] + h[:, 1], thread, 0.0019)
    back = np.where(top & (cross < -0.004), h[:, 2], 1)
    seam(c, back, 0.0036, 0.55)
    stitches(c, np.where(top & (cross < -0.004), np.abs(h[:, 2]) - 0.0075, 1), h[:, 0], thread, 0.0019)
    stitches(c, np.where(brim, (v - 0.185) * 0.14, 1), turn * 0.22, thread, 0.0017)
    c *= np.where(brim, 1 - 0.55 * step(0.12, 0.0, v) - 0.50 * step(0.55, 0.72, v), 1)[:, None]
    out[rows] = c
    # ---- spectacles of brown metal
    for part in ("frame", "temple"):
        rows = np.flatnonzero(kind == part)
        p = where[rows]
        c = np.array([0.330, 0.190, 0.115]) * (1 + 0.40 * noise(p, 45, 71) + 0.3 * noise(p, 110, 72))[:, None]
        mix(c, [0.640, 0.430, 0.290], 0.30 * step(0.05, 0.35, noise(p, 30, 73)))
        out[rows] = c
    return out


def shoe_paint(p, local, kind, normal, base=paint.shoe_paint):
    """Darker, well-worn leather with dust in the welt."""
    c = base(p, local, kind, normal) * [0.72, 0.72, 0.70]
    dust = step(0.05, 0.30, noise(p, 16, 37) + 0.5 * noise(p, 70, 38)) * step(0.13, 0.05, p[:, 1])
    mix(c, [0.420, 0.320, 0.235], 0.35 * dust)
    return c


def near_tier(b, uv, base=paint.near_tier):
    done = base(b, uv)
    where, kind = done[1], done[3]
    # Sun, age and hair on the backs of his arms and hands.
    rows = np.flatnonzero(np.isin(kind, ("arm", "finger", "thumb")))
    p = where[rows]
    spot = step(0.26, 0.36, noise(p, 46, 83)) * step(0.62, 0.70, p[:, 1])
    fleck = step(0.24, 0.36, noise(p, 120, 84))
    for c in (done[4], done[5]):
        q = c[rows]
        mix(q, [0.50, 0.26, 0.16], 0.14 * spot + 0.24 * fleck)
        c[rows] = q
    # The forehead goes on under the cap.
    h = body.to_head(where)
    rows = np.flatnonzero((kind == "hair") & (np.abs(np.arctan2(h[:, 2], h[:, 0] - body.HAIR_U)) < np.radians(58)))
    for c in (done[4], done[5]):
        c[rows] = paint.grade(flesh(where[rows], 0.10) * 0.86)
    kind[rows] = "neck"
    # The round of the shoulder is as bright as the sleeve that hides it.
    rows = np.flatnonzero(kind == "gusset")
    for c in (done[4], done[5]):
        c[rows] = paint.grade(linen(where[rows], 5) * 0.93)
    return done


paint.hair_paint, paint.face_paint, paint.knit, paint.dress_paint, paint.shoe_paint, paint.near_tier = hair_paint, face_paint, knit, dress_paint, shoe_paint, near_tier


def turned(colour, where, kind, local, base=paint.turned):
    sick, eyes = base(colour, where, kind, local)
    hat = kind == "peak"
    sick[hat] = colour[hat] * [0.88, 0.84, 0.79]
    # On red wool the pale threads of the tears would glow.
    wool = np.isin(kind, ("vest", "neckrib", "armrib"))
    sick[wool] = np.minimum(sick[wool], colour[wool] * 0.9 + 0.05)
    cloth = np.isin(kind, ("leg", "seat"))
    sick[cloth] = np.minimum(sick[cloth], np.maximum(colour[cloth] * 0.9 + 0.06, [0.42, 0.08, 0.08]))
    # The shirt round a bitten shoulder is soaked like the sleeve above it.
    rows = np.flatnonzero(kind == "gusset")
    mix_in = sick[rows]
    mix(mix_in, [0.36, 0.035, 0.045], 0.75 * step(-0.15, 0.10, noise(where[rows], 24, 92)))
    sick[rows] = mix_in
    return sick, eyes


paint.turned = turned


def main():
    near = None
    for lod in range(3):
        b = body.sculpt(lod)
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())))
        if "--shape" in sys.argv:
            continue
        uv = paint.unwrap(b, paint.SIZE[lod])
        done = paint.near_tier(b, uv) if lod == 0 else paint.far_tier(b, uv, near)
        near = near or done
        used, where, _, kind, calm, fear, _, local = done
        path = paint.WEB / f"skin.{NAME}.lod{lod}.webp"
        paint.tiers(path, lod, used, where, kind, calm, fear, local)
        flat = [(i, body.NAMES.index(n), w) for i, row in enumerate(b.w) for n, w in row]
        up = uv * [0.5, -1] + [0, 1]
        v = refit(b)
        np.savez(paint.CACHE / f"{NAME}.lod{lod}.npz", v=v, f=b.f, uv=up.reshape(-1, 2), w=np.array(flat), role=b.role, n=b.n)
        print("  ", v.min(0).round(3), v.max(0).round(3), [Path(f"{path.with_suffix('')}{s}").stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")


if __name__ == "__main__":
    main()
