"""What the weeks after the outbreak did to her clothes and skin: rips, dust, a scraped knee.

Everything is paint except the left knee, whose cloth leaves the paint both legs share. Places are the clerk's, before `refit`.
"""

import numpy as np

from authored import mix, noise, step

DUST, SOOT, BLOOD = np.array([0.400, 0.330, 0.255]), np.array([0.175, 0.140, 0.115]), np.array([0.330, 0.060, 0.050])
KNIT, THREAD = np.array([0.215, 0.200, 0.200]), np.array([0.700, 0.640, 0.520])
# Rips in the shirt: front or back, height, side, half length, half width, lean (radians off upright).
RIPS = [
    (1, 0.822, 0.098, 0.048, 0.0150, 0.75), (1, 0.880, -0.088, 0.030, 0.0100, -0.6),
    (-1, 0.858, 0.030, 0.066, 0.0150, 0.40), (-1, 0.836, -0.020, 0.052, 0.0115, 0.34), (-1, 0.745, 0.092, 0.032, 0.0110, -0.8),
]
# Bites out of the hem: front or back, side, half width, height.
BITES = [(1, 0.118, 0.026, 0.074), (1, -0.104, 0.018, 0.052), (-1, -0.098, 0.024, 0.066), (-1, 0.074, 0.014, 0.036)]
KNEE = (0.392, -0.127)


def bare_knee(g):
    """The cloth over her left knee gets paint of its own."""
    mid = g.v[g.f].mean(1)
    rows = np.flatnonzero((g.part[g.f[:, 0]] == "leg") & (mid[:, 2] < 0) & (mid[:, 0] > 0.02) & (np.abs(mid[:, 1] - KNEE[0]) < 0.062))
    used, index = np.unique(g.f[rows], return_inverse=True)
    first = len(g.v)
    for name in ("v", "n", "local", "role"):
        setattr(g, name, np.concatenate([getattr(g, name), getattr(g, name)[used]]))
    g.part = np.concatenate([g.part, np.full(len(used), "knee")])
    g.w = list(g.w) + [g.w[i] for i in used]
    g.f = g.f.copy()
    g.f[rows] = first + index.reshape(-1, 3)
    g.twin = g.twin.copy()
    g.twin[rows] = -1


def as_leg(where, kind):
    """The knee is painted like the leg first, on the side the leg's paint is drawn for."""
    knee = kind == "knee"
    return np.where(knee[:, None], where * [1, 1, -1], where), np.where(knee, "leg", kind)


def rent(c, away, under, p, seed, thread=THREAD):
    """A hole in cloth. `away`: metres outside its edge. Pale raw edge, loose threads across, shadow under the upper lip."""
    rag = 0.0120 * noise(p, 44, seed + 5) + 0.0060 * noise(p, 120, seed) + 0.0020 * noise(p, 300, seed + 1)
    d = away + rag
    mix(c, c * 0.72, 0.8 * step(0.0090, 0.0030, d))
    mix(c, thread, 0.80 * step(0.0036, 0.0016, d))
    inside = step(0.0006, -0.0008, d)
    mix(c, under, inside)
    mix(c, c * 0.45, inside * step(-0.0045, -0.0008, d))
    strand = np.abs(noise(np.column_stack([p[:, 1] * 230, p[:, 2] * 30, 0 * p[:, 0]]), 1, seed + 2))
    mix(c, thread * 0.9, 0.75 * inside * step(0.045, 0.012, strand) * step(-0.012, -0.001, d))


def slit(across, up, long, wide, lean):
    s, k = np.sin(lean), np.cos(lean)
    along, off = across * s + up * k, across * k - up * s
    return np.abs(off) - wide * np.sqrt(np.maximum(1 - (along / long) ** 2, 0)) + np.maximum(np.abs(along) - long, 0)


def wear(out, where, kind, local):
    """Over the finished paint of her clothes and shoes."""
    rows = np.flatnonzero(kind == "shirt")
    p, c = where[rows], out[rows]
    knit = KNIT * (0.85 + 0.15 * np.sin(p[:, 2:] * 2 * np.pi / 0.0075))
    for i, (front, y, z, long, wide, lean) in enumerate(RIPS):
        on = p[:, 0] * front > 0.0
        rent(c, np.where(on, slit(p[:, 2] - z, p[:, 1] - y, long, wide, lean), 1), knit, p, 210 + 3 * i)
    for i, (front, z, half, tall) in enumerate(BITES):
        # Through a gap in the hem the dark trousers show.
        gap = (np.abs(p[:, 2] - z) / half + (p[:, 1] - 0.630) / tall - 1) * half * 0.8
        rent(c, np.where(p[:, 0] * front > 0, gap, 1), [0.120, 0.100, 0.100], p, 240 + 3 * i)
    out[rows] = c

    rows = np.flatnonzero(np.isin(kind, ("shirt", "sleeve", "collar", "pouch", "flap")))
    p, c = where[rows], out[rows]
    grain = noise(p, 16, 260) + 0.55 * noise(p, 48, 261) + 0.35 * noise(p, 130, 262)
    # Grime gathers at the hem, on the belly and where the cuffs rub; elsewhere only a few small spots.
    low = 0.55 * step(0.760, 0.650, p[:, 1]) * np.isin(kind[rows], ("shirt", "pouch", "flap")) + 0.30 * (kind[rows] == "sleeve") * step(0.52, 0.72, local[rows, 1])
    mix(c, SOOT * 1.25, 0.60 * step(0.05, 0.75, 0.55 * grain + low))
    out[rows] = c

    rows = np.flatnonzero(np.isin(kind, ("leg", "pelvis", "knee")))
    p, c = where[rows], out[rows]
    grain = noise(p, 20, 263) + 0.6 * noise(p, 62, 264) + 0.4 * noise(p, 170, 265)
    # Dry dust on dark cloth: from the road upwards, on knees and seat.
    dusty = 0.75 * step(0.360, 0.215, p[:, 1]) + 0.70 * np.exp(-(((p[:, 1] - 0.400) / 0.045) ** 2)) * (p[:, 0] > 0) + 0.45 * step(0.52, 0.60, p[:, 1]) * (p[:, 0] < 0)
    mix(c, DUST, (0.72 - 0.34 * (p[:, 1] < 0.255)) * step(0.10, 0.95, dusty + 0.60 * grain - 0.10))
    out[rows] = c

    rows = np.flatnonzero(kind == "knee")
    p, c = where[rows], out[rows]
    if len(rows):
        y, z = p[:, 1] - KNEE[0], p[:, 2] - KNEE[1]
        flesh = np.tile([0.700, 0.455, 0.325], (len(rows), 1))
        raw = noise(p, 40, 266) + 0.6 * noise(p, 120, 267)
        mix(flesh, BLOOD * 1.15, 0.85 * step(0.10, 0.45, raw + 0.42 - np.hypot(y / 0.016, z / 0.022) * 0.55))
        mix(flesh, DUST * 0.8, 0.45 * step(0.2, 0.7, noise(p, 60, 268) + 0.5 * noise(p, 150, 269)))
        rent(c, (np.hypot(z / 0.047, (y + 0.22 * z) / 0.0215) - 1) * 0.0215, flesh, p, 270, np.array([0.400, 0.365, 0.360]))
        for up in (-0.0075, 0.0015, 0.0090):
            # Threads of the weave still hold across the hole.
            mix(c, [0.330, 0.300, 0.300], 0.95 * (np.abs(z) < 0.046) * step(0.0021, 0.0010, np.abs(y + 0.22 * z - up - 0.004 * noise(p, 45, 274))))
        out[rows] = c

    rows = np.flatnonzero(np.isin(kind, ("upper", "sole")))
    p, c = where[rows], out[rows]
    grain = noise(p, 26, 283) + 0.6 * noise(p, 90, 284)
    mix(c, DUST, 0.60 * step(0.15, 0.95, 0.5 * grain + 0.75 * step(0.075, 0.020, p[:, 1]) + 0.20) * (1 - 0.6 * step(0.004, 0.001, p[:, 1])))
    out[rows] = c


def dirty_hands(c, where, kind):
    rows = np.flatnonzero(np.isin(kind, ("arm", "finger", "sock")))
    p, q = where[rows], c[rows]
    grain = noise(p, 22, 280) + 0.6 * noise(p, 66, 281) + 0.4 * noise(p, 180, 282)
    mix(q, q * [0.40, 0.33, 0.30], 0.85 * step(0.00, 0.50, grain + 0.10))
    c[rows] = q


def grimy_face(c, h, front, stroke):
    """Soot wiped across cheek and forehead, a thin healing scratch."""
    v, w = h[:, 1], h[:, 2]
    rough = noise(h, 34, 290) + 0.6 * noise(h, 100, 291)
    a, b = w + 0.005 * noise(h, 40, 186), v + 0.005 * noise(h, 40, 187)
    for path in ([(0.046, 0.074, 0.003), (0.070, 0.083, 0.012), (0.098, 0.100, 0.005)], [(-0.092, 0.100, 0.003), (-0.070, 0.080, 0.010), (-0.044, 0.066, 0.003)], [(0.000, 0.192, 0.003), (0.030, 0.201, 0.010), (0.060, 0.199, 0.003)]):
        mix(c, [0.370, 0.225, 0.160], 0.50 * front * stroke(a, b, path) * step(-0.75, 0.25, rough))
    mix(c, [0.900, 0.560, 0.440], 0.6 * front * stroke(w, v, [(-0.082, 0.086, 0.0016), (-0.064, 0.077, 0.0030), (-0.050, 0.073, 0.0014)]))
    mix(c, [0.450, 0.110, 0.085], 0.9 * front * stroke(w, v, [(-0.080, 0.0855, 0.0005), (-0.064, 0.0772, 0.0014), (-0.052, 0.0738, 0.0004)]))


def rotten_knee(sick, calm, where, kind):
    """Turned: the skin in the hole rots with the rest of her, the scrape stays."""
    rows = np.flatnonzero(kind == "knee")
    y, z = where[rows, 1] - KNEE[0], where[rows, 2] - KNEE[1]
    bare = (np.hypot(z / 0.055, y / 0.030) < 1.0) & (calm[rows, 0] > calm[rows, 1] * 1.25) & (calm[rows, 0] > 0.42)
    c = sick[rows]
    c[bare] = (calm[rows] @ [0.3, 0.59, 0.11])[bare, None] * [0.66, 0.78, 0.60]
    sick[rows] = c
