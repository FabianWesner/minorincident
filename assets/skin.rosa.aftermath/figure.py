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
    return body.MOUTH_V - 0.006 + 0.0085 * q**2 + 0.0036 * q


# ---------------------------------------------------------------- hair
def rim_v(turn):
    a = np.degrees(np.abs((turn + np.pi) % (2 * np.pi) - np.pi))
    return np.interp(a, [0, 30, 52, 66, 80, 100, 112, 130, 180], [0.240, 0.232, 0.210, 0.190, 0.194, 0.188, 0.110, 0.050, 0.026])


def radius(turn, v):
    c = np.cos(turn)
    r = np.sqrt(np.clip(1 - ((v - body.HAIR_V) / np.where(np.asarray(v) > body.HAIR_V, UP, 0.330)) ** 2, 0.0, 1))
    return body.spow(r, 0.90), np.where(c > 0, 0.196, 0.178), 0.146


# Bearing (0 ahead, positive to her right), height, distance from the scalp; then half width.
FRINGE = [
    ([(-44, 0.352, -0.004), (-16, 0.366, 0.030), (16, 0.344, 0.052), (42, 0.300, 0.054), (60, 0.250, 0.044), (70, 0.216, 0.052), (62, 0.206, 0.078)], 0.045),
    ([(-36, 0.348, -0.004), (-12, 0.342, 0.030), (10, 0.304, 0.044), (30, 0.258, 0.040), (42, 0.226, 0.034), (37, 0.202, 0.036), (24, 0.198, 0.050)], 0.039),
    ([(-34, 0.344, -0.004), (-18, 0.318, 0.026), (-4, 0.278, 0.036), (9, 0.240, 0.031), (15, 0.212, 0.027), (9, 0.190, 0.030), (-2, 0.184, 0.042)], 0.028),
    ([(-38, 0.350, -0.004), (-30, 0.316, 0.030), (-22, 0.272, 0.036), (-12, 0.232, 0.031), (-11, 0.202, 0.026), (-19, 0.178, 0.032)], 0.029),
    ([(-48, 0.354, -0.004), (-46, 0.324, 0.036), (-45, 0.274, 0.046), (-36, 0.234, 0.040), (-35, 0.206, 0.036), (-46, 0.190, 0.054)], 0.036),
    ([(-60, 0.356, -0.004), (-70, 0.330, 0.036), (-75, 0.276, 0.054), (-64, 0.222, 0.048), (-59, 0.172, 0.040), (-66, 0.136, 0.046), (-80, 0.130, 0.068)], 0.042),
    ([(58, 0.330, -0.004), (70, 0.300, 0.036), (80, 0.250, 0.050), (71, 0.200, 0.040), (71, 0.156, 0.036), (82, 0.122, 0.050), (94, 0.126, 0.076)], 0.038),
    ([(56, 0.240, 0.004), (62, 0.200, 0.026), (66, 0.160, 0.022), (60, 0.122, 0.018), (52, 0.104, 0.030)], 0.0165),
    ([(-54, 0.240, 0.004), (-60, 0.190, 0.026), (-68, 0.140, 0.022), (-63, 0.096, 0.020), (-70, 0.072, 0.034)], 0.0175),
]


def around():
    """Curls in layers from the crown to the nape. Each swings out in one bow, then turns its tip round and up; big and small ones
    alternate, and the ones at the sides stand off furthest."""
    out, dice = [], np.random.default_rng(7)
    # Fall, swing and distance: at the root, along the bow, round the tip. One curl turns its tip up, the next lets it fall in a wave.
    curl = np.array([(0, 0.3, -0.1), (0.14, -0.35, 0.70), (0.38, -0.95, 1.00), (0.64, -0.85, 0.98), (0.86, -0.15, 0.94), (0.99, 0.75, 1.06), (1.01, 1.50, 1.30), (0.93, 2.05, 1.60)])
    wave = np.array([(0, 0.4, -0.1), (0.14, 0.10, 0.70), (0.34, -0.60, 1.02), (0.54, -0.70, 1.00), (0.74, 0.05, 0.90), (0.92, 0.75, 0.92), (1.06, 0.65, 1.06), (1.14, 0.15, 1.24)])
    for first, last, count, root, tip, off, sway, width in (
        (112, 248, 5, 0.190, 0.030, 0.034, 11, 0.047),
        (98, 262, 7, 0.268, 0.094, 0.056, 11, 0.051),
        (86, 274, 7, 0.330, 0.166, 0.068, 12, 0.053),
        (74, 286, 7, 0.366, 0.240, 0.066, 13, 0.052),
    ):
        for i, turn in enumerate(np.linspace(first, last, count)):
            lean = 1 if i % 2 else -1
            # The outermost turn back, away from the face.
            lean = 1 if i == 0 else -1 if i == count - 1 else lean
            turn, low, far, bow = turn + dice.uniform(-5, 5), tip + dice.uniform(-0.020, 0.020), dice.uniform(0.85, 1.20), dice.uniform(0.85, 1.2)
            fall, swing, lift = (wave if i % 3 == 1 else curl).T
            out.append((list(zip(turn + sway * lean * bow * swing, root + (low - root) * fall, off * far * lift)), width * dice.uniform(0.86, 1.16)))
    return out


# Big waves that rise from the parting and roll over to either side.
TUFTS = [
    ([(-44, 0.362, 0.010), (-16, 0.378, 0.046), (24, 0.372, 0.066), (54, 0.344, 0.070), (66, 0.310, 0.066), (82, 0.282, 0.074), (100, 0.276, 0.100), (112, 0.292, 0.126)], 0.058),
    ([(24, 0.368, 0.010), (-30, 0.378, 0.046), (-66, 0.364, 0.066), (-84, 0.334, 0.070), (-90, 0.298, 0.066), (-102, 0.270, 0.074), (-118, 0.264, 0.102), (-130, 0.280, 0.128)], 0.056),
    ([(-20, 0.372, 0.012), (-110, 0.384, 0.052), (-150, 0.376, 0.072), (-174, 0.342, 0.074), (178, 0.302, 0.070), (164, 0.274, 0.080), (150, 0.266, 0.104), (138, 0.280, 0.130)], 0.058),
    ([(-60, 0.372, 0.010), (96, 0.386, 0.052), (128, 0.374, 0.070), (140, 0.338, 0.074), (130, 0.298, 0.070), (122, 0.270, 0.080), (128, 0.250, 0.102), (140, 0.246, 0.128)], 0.054),
    # Small ones that lift off between them and break the outline.
    ([(-4, 0.366, 0.040), (18, 0.366, 0.068), (38, 0.352, 0.092), (48, 0.342, 0.112), (46, 0.346, 0.134)], 0.028),
    ([(-22, 0.372, 0.040), (-41, 0.360, 0.058), (-53, 0.328, 0.068), (-63, 0.302, 0.082), (-76, 0.300, 0.104)], 0.036),
    ([(168, 0.366, 0.040), (156, 0.356, 0.076), (150, 0.334, 0.094), (138, 0.320, 0.108), (128, 0.326, 0.130)], 0.029),
    ([(-150, 0.374, 0.040), (-44, 0.380, 0.056), (-20, 0.362, 0.070), (-22, 0.332, 0.080), (-36, 0.312, 0.098)], 0.034),
]


def swept(rows):
    """As the paramedic's, with a higher crown."""
    r = np.array(rows, float)
    return medic.on_hair(r[:, 0], r[:, 1] + 0.024 * step(0.25, 0.35, r[:, 1]), r[:, 2])


def along(path, n):
    """`n` points on the curve through `path`, closer together where it bends."""
    p = medic.spline(path, 120)
    way = np.diff(p, axis=0)
    long = np.maximum(np.linalg.norm(way, axis=1), 1e-7)
    way = way / long[:, None]
    bend = np.concatenate([[0], np.arccos(np.clip((way[1:] * way[:-1]).sum(1), -1, 1))])
    at = np.concatenate([[0], np.cumsum(long / long.sum() + 0.9 * bend / max(bend.sum(), 1e-6))])
    k = np.interp(np.linspace(0, at[-1], n), at, np.arange(120))
    return np.stack([np.interp(k, np.arange(120), p[:, i]) for i in range(3)], 1), np.interp(k, np.arange(120), np.concatenate([[0], np.cumsum(long)]) / long.sum())


def lock(g, path, width, seed):
    """A curl with a rounded back that thins out into a fine tip. Its underside is closed only where the tip lifts off the head: the
    triangles go into smooth bends instead."""
    name = np.floor(seed * 100 + 0.5)
    n = 7 if name in (2, 3, 7, 8) or width < 0.03 else 8 if name < len(FRINGE) + 26 else 10
    p, t = along(swept(path), n)
    away, way = unit(p - [body.HAIR_U, body.HAIR_V, 0]), unit(np.gradient(p, axis=0))
    side = unit(np.cross(way, away))
    # The roll follows on from ring to ring, so no tip turns over.
    for i in range(1, n):
        side[i] = unit(0.8 * side[i] + side[i - 1] - way[i] * (way[i] @ side[i - 1]))
    up = np.cross(side, way)
    w = width * np.interp(t, [0, 0.18, 0.40, 0.60, 0.80, 1], [0.60, 1, 0.98, 0.78, 0.46, 0.02])
    s = np.array([-1.0, 0, 1])
    rings = p[:, None] + side[:, None] * (s[:, None] * w[:, None, None]) + up[:, None] * ((1 - s[:, None] ** 2) * 0.62 - 0.14) * w[:, None, None]
    normal = unit(up[:, None] * 0.8 + side[:, None] * s[:, None] * 1.4 + away[:, None] * 0.1)
    # Seen from the side the crown would lie in grazing light all over.
    normal[..., 1] *= np.where(normal[..., 1] > 0, 0.45, 1)
    turn = lambda q: ((from_head(unit(q)) - from_head(np.zeros(3))) / body.HEAD).reshape(-1, 3)
    u, v = np.meshgrid([0, 0.499, 0.998], t)
    g.grid("lock", from_head(rings), rigid("head"), closed=False, out=from_head(rings.mean(1, keepdims=True).repeat(3, 1) - up[:, None] * 0.05).reshape(-1, 3), local=np.column_stack([u.ravel() + name, v.ravel()]), normal=turn(normal))
    k = slice(n - 4, None)
    under = rings[k][:, [0, -1]] - up[k, None] * 0.002
    g.grid("lock", from_head(under), rigid("head"), closed=False, out=from_head(under + up[k, None] * 0.05).reshape(-1, 3), local=np.column_stack([np.tile([0.2, 0.8], 4) + name, np.repeat(t[k], 2)]), normal=turn((away[k] * 0.4 + [0, 0.5, 0]).repeat(2, 0)))


def hair(g):
    inside = from_head([body.HAIR_U, 0.15, 0])
    if g.lod:
        far_hair(g, inside)
        return
    # One closed mass, nearly as full as the curls that lie on it: between them shows hair, never the scalp or the sky.
    n, ks = 16, (-0.02, 0.14, 0.40, 0.70)
    t = np.arange(n) * 2 * np.pi / n
    back = step(26, 78, np.abs((np.degrees(t) + 180) % 360 - 180))
    rows = []
    for k, front, rear in zip(ks, (-0.022, 0.012, 0.036, 0.056), (0.006, 0.046, 0.062, 0.056)):
        low = np.minimum(rim_v(t), 0.19 - 0.12 * step(86, 106, np.abs((np.degrees(t) + 180) % 360 - 180)))
        low = np.where(back > 0, low, rim_v(t))
        v = low + (0.372 - low) * np.sin(np.clip(k, 0, 1) * np.pi / 2)
        rows.append(swept(np.column_stack([np.degrees(t), v, front + (rear - front) * back])))
    first = len(g.v)
    g.grid("hair", from_head(rows), rigid("head"), caps=(False, True), out=inside, local=np.column_stack([np.tile(t, len(ks)), np.repeat(np.array(ks, float), n)]))
    g.v[first + n * len(ks)] = from_head([-0.02, 0.456, 0]).tolist()
    # Its dark inner side, towards the neck.
    b = np.array([106, 138, 180, 222, 254.0])
    inner = from_head([medic.on_hair(b, v, off) for v, off in ((0.190, -0.008), (0.012, 0.004))])
    middle = np.tile(from_head([[body.HAIR_U, 0.08, 0]]), (10, 1))
    g.grid("under", inner, rigid("head"), closed=False, out=2 * inner.reshape(-1, 3) - middle, normal=unit(middle - inner.reshape(-1, 3)))
    for i, (path, w) in enumerate(FRINGE + around() + TUFTS):
        lock(g, path, w, 0.01 * i)


def far_hair(g, inside):
    """The outline of the locks in one shell: fringe over the brow, uneven tips round the neck."""
    if g.lod == 1:
        turns = [-6, 34, 70, 94, 120, 146, 172, -156, -128, -98, -72, -38]
        rows = [medic.on_hair(turns, [0.196, 0.202, 0.110, 0.180, 0.062, 0.100, 0.040, 0.096, 0.056, 0.176, 0.110, 0.192], [0.018, 0.030, 0.046, 0.040, 0.078, 0.046, 0.066, 0.046, 0.080, 0.040, 0.048, 0.026]),
                medic.on_hair(turns, [0.296, 0.290, 0.250, 0.272, 0.226, 0.250, 0.216, 0.250, 0.226, 0.272, 0.250, 0.290], [0.044, 0.056, 0.076, 0.066, 0.094, 0.072, 0.092, 0.072, 0.096, 0.066, 0.076, 0.054]),
                medic.on_hair(turns, np.tile([0.350, 0.338], 6), np.tile([0.066, 0.052], 6))]
    else:
        turns = [0, 58, 94, 124, 180, -124, -94, -58]
        rows = [medic.on_hair(turns, [0.190, 0.140, 0.180, 0.056, 0.064, 0.056, 0.180, 0.140], [0.020, 0.040, 0.036, 0.072, 0.056, 0.072, 0.036, 0.040]),
                medic.on_hair(turns, [0.292, 0.262, 0.262, 0.226, 0.220, 0.226, 0.262, 0.262], [0.044, 0.068, 0.070, 0.092, 0.090, 0.092, 0.070, 0.068]),
                medic.on_hair(turns, np.full(8, 0.342), 0.058)]
    n = len(turns)
    t = np.radians(turns)
    first = len(g.v)
    g.grid("hair", from_head(rows), rigid("head"), caps=(False, True), out=inside, local=np.column_stack([np.tile(t, 3), np.repeat([0.1, 0.5, 0.9], n)]))
    g.v[first + 3 * n] = (np.array(g.v[first + 3 * n]) + from_head([0, 0.014, 0]) - from_head(np.zeros(3))).tolist()
    under = np.vstack([from_head(rows[0]), from_head([[0.03, 0.150, 0]])])
    g.add("under", under, [(i, (i + 1) % n, n) for i in range(n) if 100 < abs(turns[i]) and 100 < abs(turns[(i + 1) % n])], rigid("head"), out=from_head([0, 0.34, 0]), normal=np.tile(unit(np.array([0.8, -0.6, 0])), (n + 1, 1)))
    if g.lod == 1:
        for i, k in ((0, 0.044), (16, 0.050), (24, 0.050)):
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


def head(g):
    """As the paramedic's, but the foot of the neck stays in the collar when the head leans out of it."""
    grid = g.grid
    hold = lambda points: [between("torso", "head", step(1.036, 1.098, p[1])) for p in points]
    g.grid = lambda part, rings, weights, *a, **k: grid(part, rings, hold if part == "neck" else weights, *a, **k)
    medic.head(g)
    del g.grid


def on_shirt(p, off):
    """The place on her shirt next to p, straight behind it as far as it goes, and `off` above the cloth."""
    a = np.linspace(-np.pi, np.pi, 721)
    ring = medic.trunk_at(a, np.full(721, min(p[1], 1.0)))
    ring[:, 1] = p[1]
    out = unit(np.column_stack([np.gradient(ring[:, 2]), 0 * a, -np.gradient(ring[:, 0])]))
    i = np.argmin(np.hypot(0.35 * (ring[:, 0] - p[0]), ring[:, 2] - p[2]))
    return ring[i] + out[i] * off


def shoulder(g):
    """A function that lays a place onto shirt and sleeve as they are built: straight out from the middle of the chest."""
    cap = type(g)(g.lod)
    sleeve(cap)
    faces = np.concatenate([np.array(b.v)[[f for f in b.f if b.part[f[0]] == part]] for b, part in ((g, "shirt"), (cap, "sleeve"))])
    a, ab, ac = faces[:, 0], faces[:, 1] - faces[:, 0], faces[:, 2] - faces[:, 0]

    def lay(p, off):
        core = np.array([0, 0.90, p[2]])
        way = unit(p - core)
        h = np.cross(way, ac)
        det = np.einsum("ij,ij->i", ab, h)
        det = np.where(np.abs(det) < 1e-12, np.inf, det)
        u = np.einsum("ij,ij->i", core - a, h) / det
        q = np.cross(core - a, ab)
        v, t = q @ way / det, np.einsum("ij,ij->i", ac, q) / det
        hit = t[(u >= 0) & (v >= 0) & (u + v <= 1) & (t > 0) & (det != np.inf)]
        return core + way * (hit.max() + off) if len(hit) else p + way * off

    return lay


def harness(g):
    """Straps that lie on the shirt all the way down; the paramedic's stand off it."""
    if g.lod == 2:
        return
    core = np.array([0.0, 0.90, 0.0])
    # The few points of the farther tier would cut through the shoulder: there it bridges it.
    lay = shoulder(g) if g.lod == 0 else None
    rows = (np.array(medic.STRAP) - [0, 0, 0.008])[[0, 1, 2, 3, 4, 5, 6, 7, 8, 10] if g.lod == 0 else [0, 2, 5, 8]]

    def hold(points):
        """Over the shoulder it moves with the sleeve it lies on, so a raised arm never lifts the cloth through it."""
        if g.lod:
            return trunk_weights(points)
        out = []
        for p, trunk in zip(points, trunk_weights(points)):
            arm = 0.8 * step(0.088, 0.148, abs(p[2])) * step(0.925, 1.000, p[1]) * step(-0.095, -0.045, p[0])
            out.append(between("torso", "arm" + body.side_of(p[2]), arm) if arm > 0 else trunk)
        return out

    def one(side):
        across = (-1, -1, -0.35, 0.35, 1, 1) if g.lod == 0 else (-1, 0, 1)
        high = (-0.010, 0.007, 0.0095, 0.0095, 0.007, -0.010) if g.lod == 0 else (0.002, 0.012, 0.002)
        rings = np.zeros((len(across), len(rows), 3))
        way = unit(np.gradient(rows, axis=0))
        for j, p in enumerate(rows):
            up = unit(np.cross(way[j], [0, 0, 1.0]))
            up = up * np.sign(up @ (p - core))
            for i, (a, h) in enumerate(zip(across, high)):
                over = p + np.array([0, 0, 0.027 * a]) + up * h
                # Laid on the cloth of the chest and over the shoulder; behind it, it bridges to the pack.
                if lay:
                    over += (lay(p + np.array([0, 0, 0.027 * a]), h + 0.004) - over) * step(-0.115, -0.060, p[0])
                low = step(1.030, 0.970, p[1]) * (p[0] > 0) if lay else step(1.050, 1.000, p[1])
                rings[i, j] = over + (on_shirt(p + np.array([0, 0, 0.026 * a]), h) - over) * low
        # Its end runs into the pack.
        rings[:, -1] -= [0.035, 0, 0.012]
        rings = rings * [1, 1, side]
        m = len(rows)
        u = (np.array(across) * (0.5 if g.lod else 0.44) + [0.5, *[0.5] * (len(across) - 2), 0.5])
        if g.lod == 0:
            u[0], u[-1] = 0, 1
        g.grid("strap", rings, hold, closed=False, out=np.tile(rows * [1, 1, side] - unit(rows - core) * [0.03, 0.03, 0], (len(across), 1)), local=np.column_stack([np.repeat(u, m), np.tile(np.linspace(0, 1, m), len(across))]))
        if g.lod:
            return
        # Its underside shows where it leaves the shoulder for the pack.
        g.grid("strap", rings[[0, -1]][:, 5:9], hold, closed=False, out=np.tile(rows[5:9] * [1, 1, side] + [0, 0.05, 0], (2, 1)), local=np.full((8, 2), 0.02))
        # The thin web from the strap's foot back under the arm to the pack.
        path = np.array([(0.140, 0.800, 0.116), (0.118, 0.788, 0.158), (0.040, 0.783, 0.177), (-0.045, 0.792, 0.173), (-0.100, 0.806, 0.140), (-0.160, 0.830, 0.106)])
        edge = [np.array([on_shirt(p + [0, h, 0], d) for p in path]) for h, d in ((-0.0115, 0.006), (0.0, 0.013), (0.0115, 0.006))]
        for e, h in zip(edge, (-0.0115, 0, 0.0115)):
            # Its end is sewn into the side of the pack.
            e[-1] = path[-1] + [0, h, 0]
        g.grid("web", [e * [1, 1, side] for e in edge], trunk_weights, closed=False, out=np.tile(path * [0.3, 1, 0.3 * side], (3, 1)), local=np.column_stack([np.repeat([0.0, 0.5, 1.0], 6), np.tile(np.linspace(0, 1, 6), 3)]))

    g.both(one)
    z = np.linspace(-0.100, 0.100, 7 if g.lod == 0 else 3)
    n, y = len(z), 0.974
    web = [np.array([on_shirt(np.array([0.16, y + h, q]), 0.010 if g.lod == 0 else 0.016) for q in z]) for h in ((-0.0115, 0.0115) if g.lod == 0 else (-0.016, 0.016))]
    g.grid("web", web, trunk_weights, closed=False, out=np.tile([[0, 0.95, 0]], (2 * n, 1)), local=np.column_stack([np.repeat([0.0, 1.0], n), np.tile(z / 0.1, 2)]))
    if g.lod:
        return
    corners = np.array([(-1, -0.75), (-0.75, -1), (0.75, -1), (1, -0.75), (1, 0.75), (0.75, 1), (-0.75, 1), (-1, 0.75), (0, 0)])[[*range(8), *range(8), 8]]
    at = on_shirt(np.array([0.16, y, 0.0]), 0.008)
    rings = medic.slab(at, (0, 0, 1), (0, 1, 0), (1, 0, 0), 0.031, 0.0175, 0.012)
    g.grid("clasp", rings, trunk_weights, normal=medic.pillow(rings, at, (1, 0, 0)), caps=(False, True), out=at - [0.03, 0, 0], local=corners)


def sleeve(g):
    """The paramedic's; its shoulder turns with the arm as one piece, so it stays round when the arm goes up."""
    grid = g.grid

    def hold(points):
        return [between("torso", "arm" + body.side_of(p[2]), max(step(0.088, 0.148, abs(p[2])), step(0.95, 0.89, p[1]))) for p in points]

    g.grid = lambda part, rings, weights, *a, **k: grid(part, rings, hold, *a, **k)
    medic.sleeve(g)
    del g.grid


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
                chest = medic.trunk_at(around_, np.full(361, g.v[i][1]), 0.011)[:, [0, 2]]
                p = np.array(g.v[i])[[0, 2]]
                near = chest[np.argmin(np.linalg.norm(unit(chest) - unit(p), axis=1))]
                if np.linalg.norm(near) > np.linalg.norm(p):
                    g.v[i][0], g.v[i][2] = near.tolist()
    if g.lod == 0:
        # Beside the throat the leaves end before the straps, which lie flat on the shoulder.
        lay = shoulder(g)
        for i, (part, (_, v)) in enumerate(zip(g.part, g.local)):
            if part == "collar" and v == 1 and abs(g.v[i][2]) > 0.077 and g.v[i][0] > -0.05:
                g.v[i] = lay(np.array([*g.v[i][:2], 0.077 * np.sign(g.v[i][2])]), 0.007).tolist()
    # The painted raw end: stumps() lays it over every cut and main() takes this sheet off again.
    n = 8
    a = np.arange(n) * 2 * np.pi / n
    points = np.column_stack([np.cos(a) * 0.05, np.full(n, 0.90), np.sin(a) * 0.05])
    g.add("wound", np.vstack([points, [[0, 0.90, 0]]]), [(i, (i + 1) % n, n) for i in range(n)], rigid("torso"), np.vstack([np.column_stack([np.cos(a), np.sin(a)]), [[0, 0]]]), out=[0, 0, 0])


def pack(g):
    """The paramedic's, no taller than her collar: her smaller head leans back over it when she bites from the ground."""
    first = len(g.v)
    medic.pack(g)
    for i in range(first, len(g.v)):
        if g.part[i] == "pack":
            x, y, z = g.v[i]
            g.v[i] = [x, min(y, 0.945) + 0.68 * max(y - 0.945, 0), z]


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
    n = [12, 5, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / 4 if g.lod == 2 else 0)
    H, T = body.HEEL, body.TOE

    def one(side):
        ring = lambda *r, **m: medic.boot_ring(t, *r, side=side, **m)
        at = lambda a, h, w=0.0: medic.boot_point(np.array(float(a)), float(h), np.array(float(w)), side)
        k = body.side_of(side)
        foot = rigid("foot" + k)
        # The boot bends at the ankle, so its shaft stays in the trouser leg. The foot keeps the greater share: the crawl
        # sets a figure down by the points that belong to each joint.
        shaft = lambda points: [between("foot" + k, "shin" + k, 0.49 * step(0.115, 0.158, p[1])) for p in points]
        if g.lod:
            rows = [ring(0.0, H, T, 0.076), ring(0.090, H + 0.004, T - 0.006, 0.075), ring(0.216, H + 0.022, 0.062, 0.056)]
            g.grid("upper", rows if g.lod == 1 else [ring(0.0, H - 0.006, T + 0.010, 0.080), ring(0.208, H + 0.01, 0.075, 0.062)], foot, caps=(True, True), out=at(0.03, 0.05))
            return
        g.grid("sole", [ring(0.0, H + 0.002, T - 0.001, 0.0755), ring(0.040, H - 0.002, T + 0.003, 0.0785), ring(0.046, H + 0.006, T - 0.006, 0.0700)], foot, caps=(True, False), out=at(0.03, 0.05))
        upper = [ring(0.043, H + 0.007, T - 0.007, 0.0700), ring(0.070, H + 0.003, T + 0.001, 0.0755), ring(0.098, H + 0.005, T - 0.005, 0.0725, waist=0.06), ring(0.120, H + 0.008, T - 0.034, 0.0620, waist=0.02),
                 ring(0.133, H + 0.011, 0.108, 0.0540, 0.004, waist=0.0), ring(0.154, H + 0.015, 0.079, 0.0530, waist=0.0), ring(0.194, H + 0.022, 0.060, 0.0500, waist=0.0)]
        g.grid("upper", upper, shaft, caps=(False, True), out=at(0.0, 0.08))
        front = lambda h: np.interp(h, [0.120, 0.133, 0.154, 0.216], [0.150, 0.113, 0.082, 0.064])
        for i, h in enumerate((0.137, 0.160)):
            for q in (-1, 1):
                w = 0.031 - 0.001 * i
                path = [(*at(front(h) - 0.009, h + 0.001, -q * w), 0.0044, 0.0044), (*at(front(h + 0.008) + 0.0035, h + 0.009, 0.0), 0.0050, 0.0050), (*at(front(h + 0.015) - 0.008, h + 0.017, q * w), 0.0044, 0.0044)]
                g.grid("lace", tube(path, 3, up=(0.5, 1, 0)), shaft)

    g.both(one)


def legs(g):
    first = len(g.v)
    medic.legs(g)
    if g.lod == 2:
        # The single sheet that stands for a pocket lies against the thigh.
        for i in range(first, len(g.v)):
            if g.part[i] == "cargo":
                g.v[i] = (np.array(g.v[i]) - [0.010, 0, 0.034 * np.sign(g.v[i][2])]).tolist()


def pockets(g, side, k):
    """One large pouch on the outer thigh under a broad flap, with a narrow one sewn on its front: each rounds off and follows the leg."""
    if g.lod:
        medic.pockets(g, side, k)
        return
    hold = lambda points: medic.leg_weights(k)([np.array([p[0], min(p[1], 0.660), p[2]]) for p in points])
    turn = np.radians(66.0)
    o, a = np.array([np.cos(turn), 0.0, np.sin(turn) * side]), np.array([np.sin(turn), 0.0, -np.cos(turn) * side])
    c = np.array([0.020, 0.0, 0.098 * side])
    corners = np.array([(-1, -0.70), (-0.75, -1), (0.75, -1), (1, -0.70), (1, 0.8), (0.8, 1), (-0.8, 1), (-1, 0.8)])
    for part, y, half, high, base, deep, top in (("cargo", 0.612, 0.079, 0.102, 0.050, 0.070, 0.95), ("flap", 0.698, 0.084, 0.036, 0.056, 0.078, 0.93), ("small", 0.594, 0.043, 0.070, 0.100, 0.034, 0.95)):
        middle = c + [0, y, 0]
        # All three bend by the same curve, so the front one never sinks into the one behind it.
        rows = [[middle + a * half * x * r * (top if h > 0 else 1) + np.array([0, high * h * r, 0]) + o * (z - 0.018 * (half * x / 0.079) ** 2) for x, h in corners] for r, z in ((1.0, base), (0.98, base + deep * 0.62), (0.82, base + deep))]
        g.grid(part, rows, hold, normal=medic.pillow(rows, middle, o, 0.7), caps=(False, True), out=middle + o * (base - 0.05), local=np.vstack([np.tile(corners, (3, 1)), [[0, 0]]]))


# The cloth gathers over the boots in one soft roll that closes on the shaft.
body.LEG = [*body.LEG[:11], (0.243, 0.002, 0.119, 0.080, 0.086), (0.224, 0.000, 0.121, 0.099, 0.107), (0.198, -0.001, 0.123, 0.097, 0.105), (0.177, 0.000, 0.124, 0.074, 0.082), body.LEG[15]]
trunk_weights = body.trunk_weights
vars(body).update(head=head, sleeve=sleeve, legs=legs, pockets=pockets, smile=smile, rim_v=rim_v, radius=radius, hair=hair, shirt=shirt, harness=harness, belt=belt, pack=pack, boots=boots)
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
SKULL = 0.91  # her head against the paramedic's; faceBands.json and infectedLandmarks.json carry the same factor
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
    limbs = {"head": (SKULL * np.eye(3), K["head"] - SKULL * J["head"])}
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
    cut. `flesh`: takes a place on the painted one (across, up, 1) to the map."""
    codes = {name: 11 + i for i, name in enumerate(("armL", "armR", "foreArmL", "foreArmR", "legL", "legR", "shinL", "shinR", "handL", "handR"))}
    n = [7, 4, 3][lod]
    # Place of the severed face, the way it looks, its radii, how far its rim reaches back, the joint that keeps it, half width of the bone.
    table = [("head", (0.000, 1.092, 0.0), (0.12, 1.0, 0.0), 0.054, 0.054, 0.050, "torso", 0.017)]
    for k, side in (("L", -1), ("R", 1)):
        table += [
            ("arm" + k, (0.000, 1.020, 0.190 * side), (0.0, 0.10, side), 0.076, 0.070, 0.055, "torso", 0.020),
            ("foreArm" + k, (0.016, 0.872, 0.284 * side), (0.05, -0.86, 0.45 * side), 0.076, 0.066, 0.045, "arm" + k, 0.017),
            ("hand" + k, (0.024, 0.746, 0.3180 * side), (0.04, -0.98, 0.20 * side), 0.0470, 0.0450, 0.034, "foreArm" + k, 0.012),
            ("leg" + k, (0.008, 0.594, 0.1060 * side), (0.0, -0.91, 0.41 * side), 0.098, 0.060, 0.022, "hip", 0.022),
            ("shin" + k, (0.010, 0.448, 0.1300 * side), (0.0, -1.0, 0.0), 0.090, 0.082, 0.048, "leg" + k, 0.021),
        ]
    v_, f_, rgb, role, n_, w_, uv = [], [], [], [], [], [], []
    a = np.arange(n) * 2 * np.pi / n
    dice = np.random.default_rng(7)
    for name, at, way, fore, wide, back, joint, bone_ in table:
        at, way = np.array(at), unit(np.array(way, float))
        u = unit(np.array([1.0, 0, 0]) - way * way[0])
        v = np.cross(way, u)
        first = len(v_)

        def ring(k, d, tint):
            """One round of the raw end, `d` above its rim."""
            k, d = np.broadcast_to(k, n), np.broadcast_to(d, n)
            uv.extend((np.column_stack([np.cos(a), np.sin(a), np.full(n, 99.0)]) * [*[0.88 * min(float(k.mean()), 1)] * 2, 1 / 99] @ flesh).tolist())
            points = at + way * d[:, None] + (np.cos(a) * fore * k)[:, None] * u + (np.sin(a) * wide * k)[:, None] * v
            v_.extend(points.tolist())
            rgb.extend(np.broadcast_to(tint, (n, 3)).tolist())
            return list(range(len(v_) - n, len(v_)))

        def middle(d, tint):
            uv.append(flesh[2].tolist())
            v_.append((at + way * d).tolist())
            rgb.append(list(tint))
            return len(v_) - 1

        def band(p, q):
            f_.extend(t for i in range(n) for t in ((p[i], p[(i + 1) % n], q[(i + 1) % n]), (p[i], q[(i + 1) % n], q[i])))

        def fan(p, c):
            f_.extend((p[i], p[(i + 1) % n], c) for i in range(n))

        if lod:
            fan_ = ring(1.0, 0.0, [0.20, 0.008, 0.010])
            f_ += [(fan_[0], fan_[i], fan_[i + 1]) for i in range(1, n - 1)]
        else:
            # Dark torn skin, wet flesh in uneven bundles sunk behind it, and the broken bone standing out of its middle.
            rough = dice.uniform(0.90, 1.06, n)
            rim = ring(rough, dice.uniform(-0.005, 0.006, n), [0.075, 0.006, 0.008])
            if name != "head":
                band(ring(1.0, -back, [0.050, 0.005, 0.007]), rim)
            meat = [[0.30, 0.012, 0.014] if i % 2 else [0.13, 0.004, 0.006] for i in range(n)]
            inner = ring(rough * 0.74, dice.uniform(0.002, 0.012, n), meat)
            band(rim, inner)
            fan(inner, middle(-0.006, [0.055, 0.002, 0.004]))
            k = np.arange(4) * np.pi / 2 + 0.4
            stub = at + way * 0.016 + (np.cos(k) * bone_)[:, None] * u + (np.sin(k) * bone_)[:, None] * v
            uv.extend((np.column_stack([np.cos(k) * 0.20, np.sin(k) * 0.20, np.ones(4)]) @ flesh).tolist())
            v_.extend(stub.tolist())
            rgb.extend([[0.66, 0.50, 0.33]] * 4)
            c = middle(0.011, [0.20, 0.030, 0.022])
            f_.extend((c - 4 + i, c - 4 + (i + 1) % 4, c) for i in range(4))
        points = np.array(v_[first:])
        # The rim is lit as the round limb it closes, the face as a flat cut.
        away = points - at - np.outer((points - at) @ way, way)
        behind = ((points - at) @ way < -0.02)[:, None]
        n_ += unit(np.where(behind, away * 40, way + away * 9)).tolist()
        role += [-100 - codes.get(name, 0)] * len(points)
        w_ += [NAMES.index(joint)] * len(points)
    return np.array(v_), np.array(f_), np.array(rgb), np.array(role), np.array(n_), np.array(w_), np.array(uv)[np.array(f_)]


# ---------------------------------------------------------------- paint
paint.GAIN |= {"wound": 1.1, "lock": 0.86, "shirt": 1.1}
paint.FAMILY |= {"wound": "none"}
paint.FLESH = np.array([0.860, 0.590, 0.440])
paint.SHIRT = np.array([0.625, 0.588, 0.565])
paint.NAVY, paint.RED = np.array([0.228, 0.200, 0.290]), np.array([0.480, 0.105, 0.085])
paint.PURPLE, paint.LEATHER = np.array([0.262, 0.190, 0.390]), np.array([0.225, 0.176, 0.138])
paint.TAPE, paint.IRIS, paint.GOLD = (), [0.360, 0.282, 0.262], [0.600, 0.470, 0.350]
paint.BROW = [(-0.031, 0.0345, 0.0046), (-0.014, 0.0408, 0.0074), (0.010, 0.0462, 0.0062), (0.032, 0.0410, 0.0020)]
# Smaller eyes, so the iris fills more of them.
paint.EYE_RW, paint.EYE_RV = 0.0280, 0.0232
paint.CREASE, paint.KNEE, paint.YELLOW = 0.0, 9.0, [0.800, 0.665, 0.085]
paint.QUALITY = {"mid": 47, "low": 76}
# Creases of a trouser leg: height, bearing of its middle, slope, bow, half length (radians), depth.
FOLDS = [
    (0.560, 20, 0.020, -0.010, 0.9, 0.5), (0.520, -40, -0.016, 0.010, 0.8, 0.5), (0.478, 40, 0.022, -0.016, 1.0, 0.8), (0.448, -30, -0.024, 0.012, 1.0, 0.9), (0.424, 60, 0.018, 0.014, 0.9, 0.9), (0.398, 0, -0.020, -0.012, 1.1, 0.8),
    (0.470, 170, 0.020, 0.012, 1.0, 1.0), (0.440, 190, -0.022, -0.010, 1.1, 1.0), (0.408, 160, 0.016, 0.010, 1.0, 0.9), (0.376, 200, 0.018, -0.008, 0.8, 0.6), (0.374, 50, 0.012, 0.010, 0.8, 0.6),
    (0.238, 20, 0.006, -0.006, 1.2, 0.8), (0.216, -50, -0.010, 0.008, 1.2, 1.0), (0.212, 80, 0.012, -0.008, 1.0, 1.0), (0.196, 10, 0.008, 0.006, 1.3, 0.9), (0.232, 180, 0.010, -0.006, 1.1, 0.9), (0.208, 200, -0.012, 0.006, 1.2, 1.0), (0.226, 130, -0.010, 0.004, 0.8, 0.8),
]
VIOLET = np.array([0.175, 0.130, 0.420])


def hair_paint(h, local, kind, normal):
    """Copper locks: long strands down each wave, light on its back, deep brown where it turns under."""
    c = np.zeros((len(h), 3))
    base, deep, light_, shine = [0.400, 0.208, 0.138], [0.128, 0.064, 0.044], [0.590, 0.332, 0.226], [0.820, 0.535, 0.375]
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
            belly, glow, root = 0 * k - 0.20, 0 * k, 0.2 + 0 * k
        strand = 1.1 * noise(lane, 1, 181) + 1.7 * noise(lane * [2.0, 0.8, 1], 1, 182) + 0.6 * noise(lane * [3.6, 0.8, 1], 1, 183)
        q = np.tile(np.array(base), (len(rows), 1))
        mix(q, light_, step(0.0, 0.9, 0.8 * strand + belly * 0.6 + glow))
        mix(q, shine, 0.75 * step(0.60, 1.30, 0.9 * strand + belly * 0.5 + glow))
        mix(q, deep, 0.90 * step(-0.15, -1.05, 0.8 * strand + belly))
        mix(q, deep, 0.55 * root)
        if part == "lock":
            # Combed grooves run the length of the lock, wandering with its wave; each has its lit edge.
            for k in range(5):
                way = 0.13 + 0.185 * k + 0.035 * np.sin(t * 5 + seed * 1.7 + k * 2.1)
                fine = 0.026 if k % 2 else 0.036
                much = step(0.02, 0.14, t) * (0.62 + 0.38 * np.sin(t * 6 + seed + k * 1.3))
                mix(q, deep, 0.95 * np.exp(-(((around_ - way) / fine) ** 2)) * much)
                mix(q, shine, 0.65 * np.exp(-(((around_ - way - 0.075) / 0.032) ** 2)) * much)
        q *= (0.80 + 0.34 * step(-0.5, 0.8, normal[rows, 1]))[:, None]
        c[rows] = q
    c[kind == "under"] = [0.265, 0.134, 0.084]
    return c


def face_paint(h, fear, lod):
    c = brush.face_paint(h, fear, lod)
    v, w = h[:, 1], h[:, 2]
    front = step(0.03, 0.08, h[:, 0])
    # Less red on her cheeks than on the paramedic's.
    cheek = front * step(0.128, 0.118, v) * step(0.030, 0.042, np.abs(w)) * step(0.078, 0.090, v)
    mix(c, paint.FLESH, 0.34 * cheek)
    # A plaster across the bridge of her nose.
    x, y = w - 0.001, v - 0.1225 - 0.20 * (w - 0.001)
    edge = np.hypot(np.maximum(np.abs(x) - 0.0180, 0), y) - 0.0100
    much = front * step(0.0008, -0.0008, edge)
    mix(c, c.mean(0) * 0.55, front * 0.75 * np.exp(-((edge / 0.0016) ** 2)))
    c += (np.array([0.500, 0.345, 0.225]) * (1 + 0.14 * noise(h, 60, 171) + 0.10 * step(0.0, 0.006, y))[:, None] - c) * much[:, None]
    mix(c, [0.235, 0.130, 0.085], 0.80 * much * step(0.0011, 0.0004, np.abs(np.abs(x) - 0.0075)))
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
    return step(0.0600, 0.0580, np.hypot(a, b / 0.94)) * step(0.0285, 0.0305, np.hypot(a - 0.012, b - 0.024)) * (p[:, 0] > -0.045) * step(-0.030, -0.018, q @ o)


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
    # ---- the cloth of her trousers breaks at the knee and piles up over the boot
    rows = rows_of("leg")
    p, c = where[rows], out[rows]
    ring = np.array(body.LEG[:13])[::-1]
    turn = np.arctan2(p[:, 2] - np.interp(p[:, 1], ring[:, 0], ring[:, 2]), p[:, 0] - np.interp(p[:, 1], ring[:, 0], ring[:, 1]))
    y = p[:, 1] + 0.004 * noise(p, 16, 66)
    shade = np.zeros(len(rows))
    for high, at, slope, bow, long, much in FOLDS:
        a = (turn - np.radians(at) + np.pi) % (2 * np.pi) - np.pi
        d = y - high - slope * a - bow * a * a
        on = much * np.exp(-((a / long) ** 4))
        shade += on * (0.13 * np.exp(-(((d - 0.0085) / 0.0070) ** 2)) - 0.62 * np.exp(-((d / 0.0042) ** 2)) - 0.22 * np.exp(-(((d + 0.009) / 0.009) ** 2)))
    t = (p[:, 1] - 0.254) / 0.096
    out[rows] = c * np.clip(1 + shade * np.where((t > -0.06) & (t < 1.06), 0.25, 1), 0.35, 1.5)[:, None]
    # ---- her pockets are of the trousers' cloth
    rows = rows_of("cargo", "flap", "small")
    out[rows] = 0.62 * out[rows] * 1.16 + 0.38 * paint.NAVY * 1.05
    # ---- two pale bars on the back of the glove
    rows = rows_of("pad")
    x, y = local[rows].T
    p, c = where[rows], out[rows]
    # The crossed patch above is drawn on whole sheets only; the bars run along the hand.
    bar = step(0.05, -0.05, np.maximum((np.abs(np.abs(x) - 0.34) - 0.17) * 1.0, (np.abs(y + 0.10) - 0.62) * 0.8))
    c += (np.array([0.720, 0.680, 0.720]) * (1 + 0.20 * noise(p, 60, 65))[:, None] - c) * bar[:, None]
    out[rows] = c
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
    worn = step(-0.10, 0.50, 0.45 * noise(p, 15, 94) + 0.7 * noise(p, 48, 95) + 0.6 * noise(p, 120, 100) + 0.7 * (normal[rows, 1] - 0.35))
    mix(c, [0.440, 0.365, 0.300], 0.80 * low * step(0.0, 0.012, cap) * worn)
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
    lug = (y < 0.030) * step(0.0074, 0.0062, np.abs((round_ % 0.0360) - 0.0180))
    q *= (1 - 0.90 * lug)[:, None] * dark(y - 0.0305, 0.0016, 0.55, 1 - lug) * (1 + 0.45 * (1 - lug) * np.exp(-(((y - 0.025) / 0.004) ** 2)))[:, None]
    mix(q, [0.520, 0.390, 0.280], step(0.0022, 0.0012, np.abs(y - 0.0390)) * ((round_ % 0.0105) < 0.0068) * 0.80)
    c = np.where((k == "sole")[:, None], q, c)
    lace = k == "lace"
    c[lace] = (np.array([0.390, 0.300, 0.225]) * (1 + 0.45 * noise(p, 150, 90))[:, None])[lace]
    out[rows] = c


def raw_paint(where):
    """The raw end of a limb: torn dark skin, a thin rind of fat, wet bundles of flesh, the bone in the middle."""
    x, y = where[:, 0] / 0.05, where[:, 2] / 0.05
    r, a = np.hypot(x, y), np.arctan2(y, x)
    spot = np.column_stack([x, y, 0 * x])
    r = r + 0.05 * noise(spot, 3, 211)
    c = np.tile([0.400, 0.040, 0.042], (len(x), 1)) * (1 + 0.45 * noise(spot, 4, 212) + 0.30 * np.sin(a * 7 + 2 * noise(spot, 2, 213)) * step(0.25, 0.5, r))[:, None]
    mix(c, [0.100, 0.010, 0.014], 0.8 * np.exp(-(((r - 0.31) / 0.055) ** 2)))
    mix(c, [0.700, 0.460, 0.270], 0.80 * np.exp(-(((r - 0.70) / 0.050) ** 2)) * step(-0.45, 0.1, noise(spot, 4, 214)))
    mix(c, [0.110, 0.014, 0.016], step(0.76, 0.83, r))
    mix(c, [0.830, 0.700, 0.510], step(0.250, 0.215, r))
    mix(c, [0.270, 0.050, 0.040], step(0.125, 0.085, r))
    return c


def near_tier(b, uv):
    done = brush.near_tier(b, uv)
    for c in (done[4], done[5]):
        # Copper to the deepest shade: a colder red would read as raw flesh.
        copper = np.isin(done[3], paint.HAIR)
        c[copper, 1] = np.maximum(c[copper, 1], 0.36 * c[copper, 0])
        # The hair behind her neck lies in shade, but it is hair, not a black board.
        nape = done[3] == "under"
        p = done[1][nape]
        c[nape] = paint.grade(np.array([0.330, 0.165, 0.108]) * (1 + 0.45 * noise(p * [1, 0.15, 1], 90, 215) + 0.30 * noise(p * [1, 0.1, 1], 220, 216))[:, None])
        raw = done[3] == "wound"
        c[raw] = paint.grade(raw_paint(done[1][raw]))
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
        c[kind == "wound"] = paint.grade(raw_paint(where[kind == "wound"]))
        c[(kind == "strap") & (np.abs(where[:, 1] - 0.957) < 0.034) & (where[:, 0] > 0.05)] = paint.grade(paint.BLACK * 1.2)
    return done


def turned(colour, where, kind, near):
    """Hair fouled to a green at the ends, no black mask round the eyes, and the bare throat rots with the face."""
    colour = colour.copy()
    hair_ = np.isin(kind, paint.HAIR)
    v = body.to_head(where)[:, 1]
    grey = (colour @ paint.LUMA)[:, None]
    foul = grey * [0.80, 1.22, 0.74]
    colour[hair_] += ((foul - colour) * (0.10 + 0.86 * step(0.225, 0.105, v + 0.035 * noise(where, 18, 189)))[:, None])[hair_]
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
    # Bruised sockets, and blood that ran from the mouth over the chin.
    mix(q, [0.200, 0.120, 0.135], 0.80 * front * ~lit * step(0.044, 0.024, r + 0.008 * noise(where[rows], 30, 204)))
    wet = 1.55 - np.hypot(w / 0.046, (v - 0.066) / 0.032) + 0.9 * noise(where[rows], 34, 205) + 0.5 * noise(where[rows], 100, 206)
    mix(q, [0.190, 0.110, 0.095], 0.78 * front * ~lit * (v < 0.112) * step(0.10, 0.55, wet))
    # Deep furrows: a knotted brow, folds from the nose round the mouth, lines under the eyes and over the cheeks.
    for path in ([(0.008, 0.166, 0.0010), (0.010, 0.180, 0.0030), (0.007, 0.196, 0.0008)], [(0.004, 0.152, 0.0008), (0.014, 0.157, 0.0024), (0.022, 0.152, 0.0008)], [(0.016, 0.190, 0.0008), (0.044, 0.199, 0.0024), (0.076, 0.189, 0.0006)], [(0.012, 0.204, 0.0006), (0.040, 0.212, 0.0020), (0.070, 0.204, 0.0006)],
                 [(0.021, 0.112, 0.0010), (0.042, 0.098, 0.0032), (0.054, 0.070, 0.0010)], [(0.030, 0.118, 0.0006), (0.054, 0.108, 0.0024), (0.078, 0.116, 0.0006)], [(0.062, 0.100, 0.0006), (0.074, 0.080, 0.0024), (0.070, 0.056, 0.0006)], [(0.080, 0.150, 0.0006), (0.094, 0.144, 0.0018), (0.106, 0.148, 0.0004)], [(0.080, 0.140, 0.0006), (0.092, 0.130, 0.0018), (0.102, 0.128, 0.0004)]):
        lit_edge = [(x_, y_ + 0.0036, w_) for x_, y_, w_ in path]
        mix(q, [0.560, 0.630, 0.480], 0.70 * front * ~lit * (r > 0.022) * stroke(a, v, lit_edge))
        mix(q, [0.175, 0.150, 0.130], 0.92 * front * ~lit * (r > 0.022) * stroke(a, v, [(x_, y_, w_ * 1.35) for x_, y_, w_ in path]))
    # Old, dried blood in blots down one cheek: the game's rotten skin takes the red out of it anyway.
    blot = step(0.35, 0.60, noise(where[rows], 26, 201) + 0.45 * noise(where[rows], 80, 202) - np.hypot((w - 0.052) / 0.060, (v - 0.090) / 0.055) + 1.05)
    mix(q, [0.200, 0.125, 0.105], 0.65 * front * ~lit * blot)
    sick[rows] = q
    # Hard gear keeps its colours: old dark blood on it, no bright flesh or bone.
    gear = np.isin(kind, ("strap", "web", "clasp", "belt", "buckle", "pack", "pocket", "upper", "sole", "lace", "shirt", "sleeve", "collar", "leg", "pelvis", "cargo", "flap", "small")) & ~throat
    glare = gear & (sick.max(1) > colour.max(1) + 0.08)
    sick[glare] = colour[glare] * [0.70, 0.50, 0.48]
    fresh = gear & (sick[:, 0] > 0.30) & (sick[:, 0] > sick[:, 1] * 2.4) & (colour[:, 0] < colour[:, 1] * 1.9)
    sick[fresh] = np.array([0.290, 0.040, 0.040]) * (1 + 0.6 * noise(where[fresh], 40, 196))[:, None]
    # Neck and throat are one skin.
    neck = np.isin(kind, ("neck",)) | throat
    sick[neck] = np.array([0.420, 0.500, 0.385]) * (0.90 + 0.16 * noise(where[neck], 30, 190) - 0.30 * step(1.045, 1.075, where[neck][:, 1]))[:, None]
    # Her sleeves are grimy with a few soaked spots: a big stain would break off at the seam under the arm.
    arm = kind == "sleeve"
    q = colour[arm] * [0.84, 0.80, 0.72] * (0.92 + 0.22 * noise(where[arm], 24, 197))[:, None]
    mix(q, [0.250, 0.036, 0.036], 0.85 * step(0.42, 0.60, noise(where[arm], 20, 198) + 0.35 * noise(where[arm], 70, 199)))
    # The hem is torn: dark notches run up into it between pale threads, and blood has soaked its edge.
    axis = unit(J["foreArmR"] - J["armR"])
    d = np.where(where[arm][:, 2] > 0, 1, -1)
    p = where[arm] * np.column_stack([np.ones(len(d)), np.ones(len(d)), d]) - J["armR"]
    down = p @ axis
    e1 = unit(np.array([1.0, 0, 0]) - axis * axis[0])
    bearing = np.arctan2(p @ np.cross(axis, e1), p @ e1)
    if arm.any():
        far = np.percentile(down, 98) - down
        saw = 0.5 + 0.5 * np.sin(bearing * 5 + 2.0 * np.sin(bearing * 3 + 1)) * np.cos(bearing * 2 + 0.6)
        mix(q, [0.230, 0.090, 0.075], 0.55 * step(0.050, 0.010, far + 0.018 * noise(where[arm], 24, 203)))
        mix(q, [0.075, 0.050, 0.045], 0.92 * step(0.003, -0.002, far - 0.040 * saw ** 1.5))
        mix(q, [0.560, 0.500, 0.430], 0.80 * step(0.75, 0.95, np.sin(bearing * 23 + 3 * np.sin(bearing * 7))) * step(0.004, -0.002, far - 0.040 * saw ** 1.5))
    sick[arm] = q
    sick[kind == "wound"] = colour[kind == "wound"]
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
        b.n[cloth] = unit(b.n[cloth] * [1, 0.20, 1])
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
        flat_ = np.array([[*b.local[i], 1] for i in sorted(corner)])
        flesh = np.linalg.lstsq(flat_, np.array([corner[i] for i in sorted(corner)]), rcond=None)[0]
        cv, cf, rgb, role, cn, joint, flesh = stumps(lod, flesh)
        held = np.column_stack([np.arange(len(cv)) + len(v), joint, np.ones(len(cv))])
        np.savez(paint.CACHE / f"{NAME}.lod{lod}.npz", v=np.vstack([v, cv]), f=np.vstack([b.f[~raw], cf + len(v)]), uv=np.vstack([up[~raw].reshape(-1, 2), flesh.reshape(-1, 2)]),
                 rgb=np.vstack([np.ones((len(v), 3)), rgb]), w=np.vstack([flat, held]), role=np.concatenate([b.role, role]), n=np.vstack([n, cn]))
        print("  ", (~raw).sum() + len(cf), "triangles with the raw ends,", [Path(f"{path.with_suffix('')}{s}").stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")


if __name__ == "__main__":
    main()
