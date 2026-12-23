"""The Grove woman in the cat shirt, on the body of civilian-woman-a: only what differs from her is modelled and painted here.

    sh tools/blender/figures/reuse/stage.sh civilian-adult-f civilian-woman-a

Both share one target picture and one rig. The game draws them as each other's twin in a crowd, so this one has a loose low
bun with loops round it, rounder curls, fuller cheeks and sleeves that slope from the neck.
"""

from pathlib import Path
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "assets/skin.civilian-woman-a"), str(ROOT / "tools/blender/figures")]
import paint  # noqa: E402
import sculpt as body  # noqa: E402
from sculpt import HAIR_U, HAIR_V, J, between, from_head, on_hair, rigid, shell_at, spline, step, tube, unit  # noqa: E402

SHORTS = np.array([0.150, 0.128, 0.122])

# ---------------------------------------------------------------- face: rounder below the eyes
body.FACE = [
    (0.001, 0.048, 0.108, -0.050), (0.007, 0.071, 0.134, -0.080), (0.017, 0.094, 0.154, -0.100), (0.035, 0.115, 0.170, -0.110), (0.061, 0.129, 0.180, -0.120),
    (0.092, 0.133, 0.183, -0.130), (0.127, 0.131, 0.181, -0.135), (0.167, 0.127, 0.177, -0.135), (0.207, 0.120, 0.168, -0.130), (0.257, 0.105, 0.150, -0.115),
]


def head(g, base=body.head):
    first = len(g.v)
    base(g)
    # The foot of the neck belongs to the chest, or it swings out of the collar when she bows.
    for i in range(first, len(g.v)):
        if g.part[i] == "neck":
            g.w[i] = between("torso", "head", 0.05 + 0.95 * step(1.015, 1.090, g.v[i][1]))


# ---------------------------------------------------------------- hair
BUN, BUN_R = np.array([-0.026, 0.328, 0.010]), np.array([0.100, 0.082, 0.110])


def bun_at(turn, a, k=1.0):
    turn, a = np.broadcast_arrays(np.asarray(turn, float), a)
    r = np.cos(a)
    return BUN + np.stack([np.cos(turn) * r, np.sin(a) + 0 * turn, np.sin(turn) * r], -1) * BUN_R * np.asarray(k)[..., None]


def strand(g, path, width, out=None, high=0.75, core=(HAIR_U, HAIR_V, 0), ends=(0.5, 0.25), closed=False, paint=0, base=body.ribbon):
    """The donor's strand, lit more like the round mass it lies on."""
    first = len(g.n)
    base(g, path, width, out, high, core, ends, closed, paint)
    p = np.asarray(path, float)
    away = unit(p - core) @ (from_head(np.eye(3)) - from_head(np.zeros(3)))
    n = np.array(g.n[first:]).reshape(len(p), -1, 3)
    n[:, :3] = unit(n[:, :3] + 0.45 * away[:, None])
    # A ring that rolls outward shows its inside, which the light reaches as well.
    n[:, 3:] = unit(n[:, 3:] + 1.10 * away[:, None])
    g.n[first:] = n.reshape(-1, 3).tolist()


def coil(g, side, turn, v0, v1, width, off, hook, way, flick, bow, seed, closed=True, steps=3, arc=6, wind=270):
    """A strand that falls in one soft bow and rolls up at its tip."""
    t = np.linspace(0, 1, steps + 1)
    # The two sides do not mirror each other.
    a = turn * side if side > 0 or turn < 80 else -(turn - 7 + 4 * (seed % 3))
    v1 = v1 if side > 0 else v1 + 0.012 * (seed % 3 - 1)
    p, out = on_hair(np.full(steps + 1, float(a)), v0 + (v1 - v0) * t, off[0] + (off[1] - off[0]) * step(0, 0.8, t) - 0.020 * (1 - step(0, 0.3, t)))
    across = np.array([-np.sin(np.radians(a)), 0, np.cos(np.radians(a))]) * way * side
    p = p - across * (bow * np.sin(np.pi * t))[:, None]
    d = unit(p[-1] - p[-2])
    lean = across * (1 - flick) + out[-1] * flick
    r = unit(lean - d * (d @ lean))
    q = np.radians(np.linspace(0, wind, arc + 1))[1:, None]
    size = hook * np.linspace(1, 0.66, arc)[:, None]
    p = np.vstack([p, p[-1] + r * hook - r * np.cos(q) * size + d * np.sin(q) * size + out[-1] * 0.005 * q * (1 - flick)])
    out = np.vstack([out, np.repeat(out[-1:], arc, 0) if flick < 0.3 else r * np.cos(q) - d * np.sin(q)])
    strand(g, p, width, out, 0.85, ends=(0.20, 0.22), closed=closed, paint=seed % 3)


# bearing, top, foot, half width, distance at the top and the foot, ring, way it rolls, share that rolls outward, bow
COILS = [
    (64, 0.150, 0.082, 0.019, (0.000, 0.010), 0.025, -1, 0.00, 0.010),
    (84, 0.120, 0.044, 0.025, (0.006, 0.018), 0.031, 1, 0.00, 0.014),
    (106, 0.110, 0.034, 0.026, (0.006, 0.022), 0.034, -1, 0.55, 0.014),
    (130, 0.110, 0.026, 0.027, (0.006, 0.018), 0.033, 1, 0.15, 0.014),
    (155, 0.110, 0.034, 0.027, (0.006, 0.022), 0.035, -1, 0.50, 0.014),
    (76, 0.200, 0.122, 0.025, (0.004, 0.024), 0.031, 1, 0.10, 0.014),
    (97, 0.196, 0.110, 0.026, (0.006, 0.030), 0.034, -1, 0.50, 0.016),
    (119, 0.196, 0.106, 0.027, (0.006, 0.026), 0.035, 1, 0.15, 0.016),
    (143, 0.196, 0.112, 0.027, (0.006, 0.030), 0.036, -1, 0.55, 0.016),
    (168, 0.190, 0.100, 0.027, (0.006, 0.026), 0.034, 1, 0.15, 0.016),
    (88, 0.268, 0.196, 0.026, (0.004, 0.030), 0.034, 1, 0.30, 0.014),
    (110, 0.272, 0.190, 0.027, (0.004, 0.034), 0.036, -1, 0.60, 0.016),
    (134, 0.272, 0.196, 0.027, (0.004, 0.030), 0.035, 1, 0.25, 0.016),
    (159, 0.272, 0.186, 0.027, (0.004, 0.034), 0.036, -1, 0.60, 0.016),
    (177, 0.240, 0.164, 0.027, (0.006, 0.028), 0.035, 1, 0.10, 0.016),
    (177, 0.120, 0.050, 0.027, (0.006, 0.024), 0.034, -1, 0.20, 0.012),
]
FRINGE = [(0.108, 0.276, 0.120), (0.178, 0.256, 0.070), (0.212, 0.234, 0.012), (0.212, 0.215, -0.040), (0.190, 0.200, -0.085)]


def hair(g, base=body.hair):
    if g.lod:
        base(g)
        return
    n = 18
    t = np.arange(n) * 2 * np.pi / n
    ks = (0, 0.20, 0.48, 0.78)
    rows = [shell_at(t, np.zeros(n), -0.040) + [0, 0.012, 0]] + [shell_at(t, np.full(n, k), 0.010 * (k > 0)) for k in ks]
    g.grid("hair", from_head(rows), rigid("head"), caps=(False, True), out=from_head([HAIR_U, HAIR_V, 0]), local=np.column_stack([np.tile(t, len(rows)), np.repeat([-0.1, *ks], n)]))
    behind = t[np.cos(t) < 0.25]
    g.grid("under", from_head([shell_at(behind, np.zeros(len(behind)), -0.012)]), rigid("head"), caps=(True, False), out=from_head([0.0, 0.40, 0]))
    a = np.arange(8) * np.pi / 4
    g.grid("bun", from_head([bun_at(a, e, 1.06) for e in (-0.9, -0.2, 0.5, 1.1)]), rigid("head"), caps=(False, True), out=from_head(BUN))
    # Strands winding loosely up round the bun, their tips tucked in at the top; lit from above like the mass below.
    for i, (a0, long, w) in enumerate(((0, 175, 0.032), (52, 130, 0.028), (104, 185, 0.032), (156, 125, 0.029), (208, 180, 0.032), (260, 130, 0.028), (312, 150, 0.030))):
        k = np.linspace(0, 1, 8)
        lift = 1.04 + 0.05 * np.sin(np.pi * k) * (i % 2) - 0.12 * step(0.75, 1.0, k)
        strand(g, bun_at(np.radians(a0 + long * k), -0.80 + 2.15 * k ** (0.75 if i % 2 else 1.0), lift), w, core=BUN - [0, 0.07, 0], high=0.80, ends=(0.7, 0.4), paint=i % 3)

    def sweep(pts, w, seed=0, steps=10, closed=False, lift=0.0):
        p = np.asarray(pts, float)
        way = unit(p - [HAIR_U, HAIR_V, 0])
        p = p + way * lift
        p[0] -= way[0] * 0.026
        p[-1] -= way[-1] * 0.020
        strand(g, spline(p, steps), w, high=0.62, ends=(0.25, 0.20), closed=closed, paint=seed)

    # The big rolls over the brow, combed from her right temple over to the left and back, each of two strands.
    sweep([(0.078, 0.332, 0.050), (0.150, 0.318, 0.006), (0.186, 0.290, -0.058), (0.166, 0.254, -0.126), (0.116, 0.214, -0.170), (0.080, 0.164, -0.188)], 0.029)
    sweep([(0.066, 0.302, 0.084), (0.150, 0.292, 0.040), (0.202, 0.264, -0.026), (0.192, 0.232, -0.098), (0.146, 0.198, -0.150), (0.112, 0.146, -0.172)], 0.031, 1, lift=0.006)
    sweep(FRINGE, 0.035, 2)
    sweep([(0.140, 0.250, -0.085), (0.150, 0.215, -0.135), (0.122, 0.160, -0.172), (0.092, 0.105, -0.184), (0.100, 0.055, -0.176), (0.122, 0.036, -0.158), (0.136, 0.056, -0.146)], 0.027, 0, 12, True)
    sweep([(0.150, 0.250, 0.110), (0.194, 0.216, 0.090), (0.180, 0.186, 0.122), (0.142, 0.160, 0.156), (0.092, 0.156, 0.190), (0.066, 0.184, 0.200)], 0.027, 1)
    sweep([(0.196, 0.236, 0.030), (0.214, 0.208, 0.054), (0.194, 0.182, 0.094), (0.158, 0.158, 0.130), (0.138, 0.128, 0.152)], 0.021, 2)
    sweep([(0.020, 0.338, 0.070), (0.100, 0.326, 0.066), (0.146, 0.292, 0.092), (0.136, 0.250, 0.138), (0.084, 0.214, 0.182)], 0.027)
    sweep([(-0.010, 0.330, 0.096), (0.064, 0.314, 0.112), (0.100, 0.278, 0.140), (0.084, 0.232, 0.172), (0.034, 0.196, 0.196)], 0.028, 1, lift=0.004)
    # A lock beside her left cheek fills the hollow behind the long roll.
    sweep([(0.168, 0.205, -0.098), (0.150, 0.150, -0.138), (0.132, 0.090, -0.150), (0.122, 0.040, -0.146), (0.134, 0.014, -0.136)], 0.025, 1, 8)
    # Waves combed up from under the curls to the bun.
    for i, (a0, a1, bow) in enumerate(((66, 94, 8), (96, 120, -8), (130, 156, 8), (-54, -88, -8), (-86, -116, 8), (-122, -152, -8))):
        k = np.linspace(0, 1, 6)
        p, out = on_hair(a0 + (a1 - a0) * k + bow * np.sin(k * 2 * np.pi), 0.110 + 0.208 * np.sin(k * np.pi / 2), 0.004 + 0.014 * np.sin(np.pi * k))
        strand(g, p, 0.038, out, ends=(0.6, 0.6), paint=i % 2)

    g.both(lambda side: [coil(g, side, *row, seed=i, closed=row[7] > 0.2) for i, row in enumerate(COILS)])
    # One long tail curls up behind her right shoulder.
    strand(g, spline([(-0.120, 0.010, 0.120), (-0.128, -0.045, 0.140), (-0.120, -0.066, 0.176), (-0.108, -0.045, 0.206), (-0.106, -0.008, 0.212)], 12), 0.016, high=0.9, ends=(0.8, 0.1), closed=True)
    # The zigzag stitched along the lowest roll of the fringe, and the crossed grips.
    m = 12
    p = spline(FRINGE, 41)[np.round(np.linspace(0.2, 0.875, m) * 40).astype(int)]
    p = p + unit(p - [HAIR_U, HAIR_V, 0]) * 0.0225 + np.column_stack([np.zeros(m), 0.0055 * (-1.0) ** np.arange(m) - 0.003, np.zeros(m)])
    g.grid("grip", from_head(np.array([p - [0, 0.0024, 0], p + [0, 0.0024, 0]])), rigid("head"), closed=False, out=np.tile(from_head([HAIR_U, HAIR_V, 0]), (2 * m, 1)))
    for a, b in (((0.128, 0.215, 0.150), (0.098, 0.190, 0.178)), ((0.090, 0.214, 0.172), (0.126, 0.188, 0.166)), ((0.168, 0.196, 0.128), (0.148, 0.172, 0.146))):
        g.grid("grip", from_head(np.array(tube([(*a, 0.0032, 0.0032), (*b, 0.0032, 0.0032)], 3, up=(0.4, 0, 1)))), rigid("head"), caps=(True, True))


# ---------------------------------------------------------------- clothes
SLEEVE = [(-0.004, 0.994, 0.066, 0.038, 0.064), (-0.004, 0.978, 0.112, 0.050, 0.081), (0.002, 0.957, 0.156, 0.056, 0.089), (0.010, 0.929, 0.198, 0.063, 0.094), (0.016, 0.901, 0.221, 0.072, 0.099), (0.020, 0.876, 0.235, 0.079, 0.102), (0.023, 0.853, 0.244, 0.082, 0.103)]


def sleeve(g, base=body.sleeve):
    """The donor's sleeve along a path that slopes from the neck."""
    plain = body.tube
    body.tube = lambda path, *a, **k: plain(SLEEVE if g.lod == 0 else [SLEEVE[i] for i in ((1, 3, 6) if g.lod == 1 else (2, 6))], *a, **k)
    try:
        base(g)
    finally:
        body.tube = plain
    # The inside turns with the arm, or the wall of a raised sleeve cuts through it.
    for i, part in enumerate(g.part):
        if part == "cuff" and dict(g.w[i]).get("torso", 0) > 0.12:
            g.w[i] = between("torso", "arm" + body.side_of(g.v[i][2]), 0.88)


def wound(g, at, way, r, hold, tip=0.35, base=body.wound):
    """The donor's raw ends, larger where cloth or skin leaves the room."""
    (name, _), *more = hold
    if name == "torso":
        r, tip = 0.036, 0.5
    elif name.startswith("arm"):
        r = 0.027
    elif name.startswith("foreArm"):
        at, r, tip = at - way * 0.003, 0.0222, 0.6
    elif name == "hip":
        r, tip = 0.062, 0.3
    base(g, at, way, r, hold, tip)


def shirt_fold(t, y):
    """Fuller, slower folds than the donor's, sagging into the bloused hem."""
    return 0.021 * np.sin(t * 4 + y * 30 + 0.8) * step(0.90, 0.75, y) * step(0.632, 0.664, y) + 0.005 * np.sin(t * 6 - y * 24) * step(1.0, 0.9, y)


def swag(t, y, base=body.swag):
    """Soft rolls in place of her sharp creases."""
    roll, deep = base(t, y)
    return roll * 0.55, deep * 0.62


def legs(g, base=body.legs):
    base(g)
    if g.lod:
        return
    # The seat of her shorts joins the thighs, for when she lies with her feet to the camera.
    t = np.arange(8) * np.pi / 4
    ring = lambda y, w, d: np.column_stack([0.020 + d * np.cos(t), np.full(8, y), w * np.sin(t)])

    def hold(points):
        rows = []
        for p in points:
            low, right = 0.40 * float(step(0.62, 0.53, p[1])), float(step(-0.10, 0.10, p[2]))
            rows.append([(n, round(w, 4)) for n, w in (("hip", 1 - low), ("legR", low * right), ("legL", low * (1 - right))) if w > 1e-3])
        return rows

    g.grid("seat", [ring(0.690, 0.130, 0.100), ring(0.600, 0.142, 0.090), ring(0.535, 0.090, 0.062)], hold, caps=(False, True), out=[0.02, 0.63, 0])


body.head, body.hair, body.bun_at, body.sleeve, body.legs, body.wound, body.shirt_fold, body.swag = head, hair, bun_at, sleeve, legs, wound, shirt_fold, swag
# More of the front hem sinks onto her lap when she sits (motion/apron.ts).
body.LAP = 0.33

# ---------------------------------------------------------------- paint
paint.GAIN |= {"seat": 0.3, "hair": 1.25}
paint.FAMILY |= {"seat": "none"}


def dress_paint(target, where, normal, kind, local, base=paint.dress_paint):
    out = base(target, where, normal, kind, local)
    out[kind == "seat"] = SHORTS
    return out


def hair_paint(target, h, local, kind, normal, base=paint.hair_paint):
    c = base(target, h, local, kind, normal)
    # Many of her rings turn their inside out: it is hair in the light, not a dark lining.
    c[(kind == "lock") & (local[:, 0] % 10 > 1)] *= 1.22
    return c


def near_tier(b, uv, base=paint.near_tier):
    used, where, normal, kind, calm, fear, plain = base(b, uv)
    # The legs of her shorts end under the skirt.
    rows = (kind == "leg") & (where[:, 1] > 0.470)
    for c in (calm, fear):
        c[rows] = paint.grade(SHORTS * (1 + 0.2 * paint.noise(where[rows], 60, 61))[:, None] * np.where(where[rows, 1] < 0.478, 1.5, 1.0)[:, None])
    kind = np.where(rows, "seat", kind)
    return used, where, normal, kind, calm, fear, np.where(rows, "none", plain)


# The size of the map she has always had.
paint.MID = [(640, 432), *paint.MID[1:]]
paint.QUALITY = paint.QUALITY | {"mid": 58}
paint.dress_paint, paint.hair_paint = dress_paint, hair_paint


def owner_of(row, part):
    """The joint a point leaves with when a limb is cut: the skirt stays with thigh and hip, the neck goes with the head."""
    if part in ("neck", "seat"):
        return {"neck": "head", "seat": "hip"}[part]
    cloth = part in ("skirt", "lining")
    w = {n: k for n, k in row if not cloth or not n.startswith(("shin", "backpack"))}
    return "hip" if cloth and w.get("hip", 0) > 0.05 else max(w, key=w.get)


def main():
    near = None
    for lod in range(3):
        b = body.sculpt(lod)
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())))
        if "--shape" in sys.argv:
            continue
        uv = paint.unwrap(b, paint.SIZE[lod])
        done = near_tier(b, uv) if lod == 0 else paint.far_tier(b, uv, near)
        near = near or done
        used, where, _, kind, calm, fear, _ = done
        paint.tiers(paint.WEB / f"skin.civilian-adult-f.lod{lod}.webp", lod, used, where, kind, calm, fear)
        flat = [(i, body.NAMES.index(name), w) for i, row in enumerate(b.w) for name, w in row]
        owner = [body.NAMES.index(owner_of(row, part)) for row, part in zip(b.w, b.part)]
        np.savez(paint.CACHE / f"civilian-adult-f.lod{lod}.npz", owner=owner, v=b.v, f=b.f, uv=(uv * [0.5, -1] + [0, 1]).reshape(-1, 2), w=np.array(flat), role=b.role, n=b.n)


if __name__ == "__main__":
    main()
