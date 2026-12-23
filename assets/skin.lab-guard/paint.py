"""Paint the lab guard of sculpt.py on its charts and write the maps of all tiers.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.lab-guard/paint.py

Face, chest, pockets, crests and boots come from the target picture (paint/target.webp), laid on through marks; the
rest is drawn from the same cloth. The atlas is packed for the 2:1 texels of the game panel. The source map holds the calm and
the frightened face side by side; the shipped tiers add the turned panel below, with the glowing eyes in alpha.
"""

from pathlib import Path
import sys

import cv2
import numpy as np
from PIL import Image
from scipy.interpolate import RBFInterpolator, RegularGridInterpolator
from scipy.ndimage import gaussian_filter, map_coordinates

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import sculpt as body
from sculpt import EYE_RV, EYE_RW, EYE_V, EYE_W, MOUTH_V, step, to_head

ROOT = HERE.parents[1]
CACHE = ROOT / ".cache/assets/figures"
WEB = ROOT / "public/assets/models/skinned"
W, H = 2304, 1152  # painted size of one panel; the map kept in git is 3072 x 1536 for two square panels
LUMA = np.array([0.3, 0.59, 0.11])
NAVY = np.array([0.160, 0.172, 0.258])
THREAD = np.array([0.88, 0.47, 0.18])
SKIN = np.array([0.895, 0.600, 0.415])
BLACK = np.array([0.105, 0.098, 0.100])
GOLD = np.array([0.80, 0.52, 0.16])
TARGET = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(np.float32) / 255
RNG = np.random.default_rng(5)
GRID = RNG.random((48, 48, 48))


def noise(p, freq, shift=0.0):
    return map_coordinates(GRID, ((np.asarray(p) * freq + shift) % 48).reshape(-1, 3).T, order=1, mode="grid-wrap").reshape(p.shape[:-1]) - 0.5


def cloudy(p, freq, shift=0.0):
    return noise(p, freq, shift) + 0.5 * noise(p, freq * 2.1, shift + 7) + 0.25 * noise(p, freq * 4.3, shift + 13)


def mix(c, tint, amount):
    c += (np.asarray(tint, float) - c) * np.clip(amount, 0, 1)[..., None]


def bell(x, r):
    return np.exp(-((x / r) ** 2))


def fetch(picture, q):
    return np.stack([map_coordinates(picture[:, :, i], [q[..., 1] - 0.5, q[..., 0] - 0.5], order=1, mode="nearest") for i in range(3)], -1)


def laid(picture, at, marks, smoothing=0.5):
    """Picture colour at local spots, bent so the marks meet."""
    a, c = np.array([m[0] for m in marks], float), np.array([m[1] for m in marks], float)
    f = RBFInterpolator(a, c, kernel="thin_plate_spline", smoothing=smoothing)
    q = f(at.reshape(-1, 2)).reshape(at.shape)
    return fetch(picture, q)


def quad(picture, s, t, corners):
    """The picture between four corners: bottom left, bottom right, top right, top left."""
    m = cv2.getPerspectiveTransform(np.float32([[0, 0], [1, 0], [1, 1], [0, 1]]), np.float32(corners))
    q = np.stack([s, t, np.ones_like(s)], -1) @ m.T
    return fetch(picture, q[..., :2] / q[..., 2:])


def even(c, sigma, amount=0.6):
    """Take the picture's broad light off, keep its detail."""
    l = np.maximum(c @ LUMA, 1e-3)
    soft = np.maximum(gaussian_filter(l, sigma), 1e-3)
    return c * ((l.mean() / soft) ** amount)[..., None]


def cloth(p, wear=0.0, lay=None):
    # Herringbone: the diagonal turns every 2 cm. `lay` is the cloth spread flat (across, up in metres): in space the
    # lines would swell to dark patches where a round piece turns away.
    across, up = lay or (p[..., 2] * 0.8 + p[..., 0] * 0.8, p[..., 1])
    twill = np.sin((up + 0.02 * np.abs((across / 0.02) % 2 - 1)) * 1050 + 2 * noise(p, 60))
    c = NAVY * (1 + 0.18 * cloudy(p, 14) + 0.45 * noise(p, 190) + 0.16 * noise(p, 90, 4) + 0.38 * twill)[..., None]
    mix(c, NAVY * [1.45, 1.38, 1.25], np.clip(wear, 0, 1) * (0.6 + 0.6 * noise(p, 60)))
    return c


def seam(c, away, along, thread=True, deep=0.45):
    """Two layers of cloth meet: a groove, a lit lip and a row of stitches beside it (metres)."""
    c *= (1 - deep * bell(away, 0.0022))[..., None]
    c *= (1 + 0.22 * bell(away - 0.0042, 0.0026))[..., None]
    if thread:
        stitch(c, away - 0.0085, along)


def stitch(c, away, along, power=0.75):
    mix(c, THREAD, step(0.0021, 0.0010, np.abs(away)) * step(0.62, 0.55, (along / 0.0105) % 1) * power)
    c *= (1 - 0.12 * bell(away, 0.004))[..., None]


def button(c, dx, dy, r, tint):
    d = np.hypot(dx, dy)
    c *= (1 - 0.5 * bell(d - r, 0.003) * (d > r * 0.6))[..., None]
    face = np.asarray(tint) * (0.85 + 0.5 * np.clip((dy - dx) / r, -1, 1) * 0.6 + 0.35 * bell(d - r * 0.62, r * 0.16))[..., None]
    c += (face - c) * step(r + 0.0006, r - 0.0008, d)[..., None]


# ---------------------------------------------------------------- charts
def place(b, name, s, t):
    """The point of the near body at s, t of a chart."""
    if name not in b.grids:
        return np.stack([0 * s, t * b.charts[name][1], s * b.charts[name][0]], -1)
    pts, us, vs = b.grids[name]
    if (np.diff(us) <= 0).any():  # folded about the middle: take his right half
        k = len(us) // 2
        half = slice(0, k + 1) if np.median(pts[:, : k + 1, 2]) > np.median(pts[:, k:, 2]) else slice(k, None)
        pts, us = pts[:, half], us[half]
        order = np.argsort(us)
        pts, us = pts[:, order], us[order]
    vs = np.maximum.accumulate(vs + np.arange(len(vs)) * 1e-9)
    f = RegularGridInterpolator((vs, us), pts, bounds_error=False, fill_value=None)
    return f(np.stack([np.clip(t, vs[0], vs[-1]), np.clip(s, us[0], us[-1])], -1))


def pack(charts):
    """Upright rectangles on the 2:1 panel along a skyline, as large as they fit."""
    pad = 14
    names = sorted(charts, key=lambda k: -charts[k][1])

    def skyline(scale):
        top, spots = np.zeros(W, int), {}
        for k in names:
            w, h = (max(int(v * scale), 12) for v in charts[k])
            w = min(w, W - pad)
            best = min(((top[x : x + w + pad].max(), x) for x in range(0, W - w - pad + 1, 4)), default=None)
            if best is None or best[0] + h + pad > H:
                return None
            y, x = best
            spots[k] = (x + pad // 2, int(y) + pad // 2, w, h)
            top[x : x + w + pad] = y + h + pad
        return spots

    lo, hi = 100.0, 2000.0
    for _ in range(12):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if skyline(mid) else (lo, mid)
    return skyline(lo), lo


# ---------------------------------------------------------------- pieces
FACE_MARKS = [
    ((EYE_W, EYE_V), (492, 316)), ((EYE_W + 0.0265, EYE_V), (468, 315)), ((EYE_W - 0.0265, EYE_V), (519, 319)), ((EYE_W, EYE_V + 0.0225), (492, 295)), ((EYE_W, EYE_V - 0.0225), (492, 337)),
    ((0, 0.085), (560, 354)), ((0, 0.067), (558, 373)), ((0.020, 0.080), (538, 361)), ((0, 0.119), (545, 318)), ((0, MOUTH_V + 0.002), (552, 396)), ((0.027, MOUTH_V), (524, 400)), ((0, 0.028), (550, 412)),
    ((0, 0.004), (540, 436)), ((0.045, 0.002), (490, 430)), ((0.075, 0.025), (450, 402)), ((0.090, 0.060), (438, 368)), ((0.092, 0.110), (442, 325)), ((0.018, 0.157), (533, 285)), ((0.075, 0.162), (464, 284)), ((0, 0.172), (548, 268)), ((0.060, 0.185), (490, 266)),
]


def face(s, t, p, fear=False):
    h = to_head(p)
    w, v = np.abs(h[..., 2]), h[..., 1]
    turn = np.arctan2(w, h[..., 0])
    w = np.where(turn > 1.4, 0.2, w)  # features belong to the front
    c = laid(TARGET, np.stack([w, v], -1), FACE_MARKS, 0.3)
    plain = SKIN * (1 + 0.05 * cloudy(h, 30))[..., None]
    front = step(1.02, 0.74, turn) * (h[..., 0] > 0) * step(0.012, 0.030, v - 0.18 * w)
    # The picture lights the face from the left; one even tone, its blush and freckles stay.
    l = np.maximum(c @ LUMA, 1e-3)
    sigma = 40
    broad = gaussian_filter(np.where(l > 0.40, l, 0.56), sigma)
    c *= (0.63 / broad)[..., None] ** 0.7
    c = plain + (c - plain) * front[..., None]
    eye = np.hypot((w - EYE_W) / EYE_RW, (v - EYE_V) / EYE_RV)
    hairy = np.maximum(step(1.30, 1.40, turn - 0.6 * np.clip(0.10 - v, 0, 1)) * step(0.05, 0.10, v + 0.03 * np.sin(turn * 9)), step(0.176, 0.186, v))
    # The nape is hair down to the collar.
    hairy = np.maximum(hairy, step(1.9, 2.1, turn) * step(-0.012, 0.002, v))
    mix(c, [0.10, 0.062, 0.045], hairy)
    # A round red nose, warm cheeks and freckles.
    ahead = h[..., 0] > 0
    nose = np.hypot(w / 0.029, (v - 0.080) / 0.0225)
    mix(c, SKIN * [1.0, 0.72, 0.63], step(1.15, 0.45, nose) * ahead * 0.80)
    mix(c, SKIN * [0.62, 0.44, 0.38], bell(np.hypot((w - 0.013) / 0.008, (v - 0.0580) / 0.0032), 0.8) * ahead * 0.75)
    mix(c, SKIN * [1.12, 1.10, 1.08], bell(np.hypot(w - 0.004, v - 0.092), 0.008) * ahead * 0.7)
    mix(c, SKIN * [1.0, 0.80, 0.72], bell(np.hypot(w - 0.070, v - 0.078), 0.022) * ahead * 0.45)
    for a, b in ((0.055, 0.084), (0.063, 0.079), (0.071, 0.085), (0.067, 0.072), (0.079, 0.078), (0.049, 0.077), (0.075, 0.069)):
        mix(c, SKIN * [0.78, 0.62, 0.55], bell(np.hypot(w - a, v - b), 0.0012) * ahead * 0.4)
    if fear:
        eyes(c, w, v, 1.10, 0.70)
        mouth = np.hypot(w / 0.0175, (v - MOUTH_V + 0.003) / 0.0125)
        mix(c, SKIN * [0.94, 0.88, 0.85], step(2.4, 1.6, mouth) * (h[..., 0] > 0))
        mix(c, [0.36, 0.12, 0.09], step(1.35, 1.1, mouth) * (h[..., 0] > 0))
        mix(c, [0.12, 0.025, 0.025], step(1.02, 0.92, mouth) * (h[..., 0] > 0))
        mix(c, [0.90, 0.86, 0.78], step(0.90, 0.80, mouth) * step(MOUTH_V + 0.002, MOUTH_V + 0.0045, v) * (h[..., 0] > 0))
        # Brows rise at the inner end.
        mix(c, SKIN, bell(v - 0.160, 0.012) * step(0.008, 0.016, w) * step(0.088, 0.078, w) * (h[..., 0] > 0))
        brow(c, w, v, 0.170, -0.16)
    else:
        eyes(c, w, v, 1.0, 1.0)
        lips = np.hypot(w / 0.036, (v - MOUTH_V) / 0.0085)
        mix(c, SKIN * [0.97, 0.84, 0.79], step(1.3, 0.7, lips) * 0.95)
        line = v - MOUTH_V + 0.0008 * np.clip((w - 0.012) / 0.02, 0, 1) ** 2
        mix(c, [0.34, 0.125, 0.09], bell(line, 0.0017) * step(0.0320, 0.026, w) * 0.95)
        mix(c, SKIN * [0.80, 0.62, 0.56], bell(line + 0.0085, 0.0028) * step(0.020, 0.010, w) * 0.6)
        brow(c, w, v, 0.1605, 0.07)
    return c


def brow(c, w, v, base, lean):
    line = base + lean * (w - 0.045) - 1.6 * (w - 0.045) ** 2
    thick = np.interp(w, [0.012, 0.022, 0.05, 0.082], [0.0055, 0.0085, 0.0078, 0.0030])
    strands = 0.0003 * np.sin(w * 1500 + v * 900)
    mix(c, [0.105, 0.062, 0.045], step(thick + 0.0016, thick - 0.0008, np.abs(v - line + strands)) * step(0.011, 0.015, w) * step(0.086, 0.080, w) * 0.96)


def eyes(c, w, v, open_, iris):
    mix(c, SKIN, bell(np.hypot((w - EYE_W) / 0.030, (v - EYE_V) / 0.026), 0.9) * 0.8)
    x, y = (w - EYE_W) / 0.0290, (v - EYE_V) / (0.0232 * open_)
    r = np.sqrt(x * x + np.abs(y) ** 2.2)
    white = step(1.02, 0.95, r)
    mix(c, SKIN * [0.90, 0.78, 0.72], bell(r - 1.10, 0.10) * 0.5)
    ball = np.array([0.99, 0.97, 0.94]) * (1 - 0.26 * step(0.45, 1.0, y) - 0.04 * step(0.6, 1.0, r))[..., None]
    c += (ball - c) * white[..., None]
    d = np.hypot(w - EYE_W + 0.0012, (v - EYE_V - 0.0022)) / (0.0194 * (0.6 + 0.4 * iris))
    brown = np.array([0.42, 0.19, 0.075]) * (0.75 + 1.05 * step(0.5, -0.9, (v - EYE_V) / 0.016))[..., None]
    mix(brown, [0.10, 0.04, 0.02], bell(d - 1.0, 0.16))
    mix(brown, [0.022, 0.012, 0.012], step(0.60, 0.52, d))
    c += (brown - c) * (step(1.04, 0.96, d) * white)[..., None]
    mix(c, [1, 0.98, 0.94], step(0.0046, 0.0032, np.hypot(w - EYE_W - 0.0050, v - EYE_V - 0.0088)) * white)
    # Upper lid and lashes.
    mix(c, [0.085, 0.045, 0.035], bell(r - 1.03, 0.105) * step(-0.05, 0.35, y) + bell(r - 1.01, 0.03) * 0.22)


def ear(s, t, p):
    h = to_head(p)
    c = SKIN * (1 + 0.06 * cloudy(h, 40))[..., None] * [1.0, 0.93, 0.90]
    x, y = (h[..., 0] + 0.002) / 0.031, (h[..., 1] - 0.073) / 0.047
    r = np.hypot(x, y)
    outer = step(0.40, 0.50, t)
    mix(c, [0.76, 0.36, 0.25], step(0.86, 0.60, r) * outer * 0.75)
    mix(c, [0.52, 0.22, 0.15], step(0.42, 0.18, np.hypot(x - 0.15, y + 0.12)) * outer * 0.85)
    # The inner fold runs beside the rim and forks above; the small flap in front covers the hole.
    fold = np.hypot(x - 0.10, (y + 0.02) * 0.92) - 0.52
    mix(c, [0.46, 0.18, 0.12], bell(fold - 0.17, 0.07) * step(0.35, 0.05, x) * outer * 0.75)
    mix(c, SKIN * [1.12, 0.98, 0.92], bell(fold, 0.075) * step(0.45, 0.15, x) * step(-0.62, -0.40, y) * outer * 0.85)
    mix(c, SKIN * [1.04, 0.92, 0.86], bell(np.hypot((x - 0.62) / 0.24, (y + 0.10) / 0.30), 0.8) * outer * 0.9)
    mix(c, SKIN * 1.12, bell(r - 0.95, 0.10) * outer * 0.6)
    return c


def neck(s, t, p):
    return SKIN * [0.88, 0.80, 0.76] * (1 - 0.35 * step(0.70, 1.0, t) + 0.05 * cloudy(p, 30))[..., None]


def strands(c, across, along, lane):
    streak = np.sin(across * lane + 3 * np.sin(along * 5)) * 0.5 + np.sin(across * lane * 2.7 + 1.3) * 0.35
    c *= (1 + 0.55 * streak)[..., None]
    mix(c, [0.38, 0.235, 0.145], step(0.45, 0.85, streak) * 0.55)


def hair(s, t, p):
    c = np.tile([0.180, 0.112, 0.076], (*s.shape, 1))
    # Seen on the far tiers alone: tousled locks in two rows, light where they swell.
    lane = s * 46 + 1.6 * np.sin(t * 9 + s * 14)
    row = (t * 2.3 + 0.5 * np.sin(np.floor(lane / np.pi) * 2.4)) % 1
    swell = np.abs(np.sin(lane)) ** 0.7 * np.sin(np.pi * row) ** 0.6
    strands(c, s, t, 160)
    c *= (0.45 + 1.0 * swell)[..., None]
    mix(c, [0.46, 0.29, 0.18], step(0.70, 1.0, swell) * 0.5)
    return c * (0.72 + 0.28 * step(0.9, 0.2, t))[..., None]


def lock(s, t, p):
    """Strands run down the curl: warm light where it swells, dark at the root and between the strands."""
    c = np.tile([0.200, 0.120, 0.078], (*s.shape, 1))
    lane = s * 60 + 2.0 * np.sin(t * 6 + s * 9)
    strand = 0.55 * np.sin(lane) + 0.35 * np.sin(lane * 2.3 + 1.1) + 0.8 * noise(np.stack([s * 3, t * 0.12, 0 * s], -1), 26)
    glow = 0.7 * bell(t - 0.38, 0.20) + 0.5 * bell(t - 0.80, 0.12)
    mix(c, [0.120, 0.068, 0.046], step(0.0, -0.8, strand) * 0.8)
    mix(c, [0.400, 0.250, 0.155], step(0.15, 1.05, strand * 0.7 + glow) * 0.75)
    mix(c, [0.600, 0.400, 0.255], step(0.75, 1.35, strand * 0.7 + glow) * 0.55)
    return c * (0.50 + 0.50 * step(0.0, 0.28, t))[..., None]


def wound(s, t, p):
    """Raw flesh round a bone: t runs from the rim to the middle."""
    c = np.tile([0.56, 0.060, 0.060], (*s.shape, 1)) * (0.95 + 0.7 * cloudy(p, 60))[..., None]
    wild = t + 0.14 * cloudy(p, 50, 3)
    mix(c, [0.25, 0.015, 0.020], step(0.24, 0.04, wild) * 0.85 + 0.5 * bell(wild - 0.55, 0.08))
    mix(c, [0.86, 0.77, 0.62], step(0.70, 0.76, t))
    mix(c, [0.34, 0.07, 0.06], step(0.86, 0.92, t))
    return c


def gashes(c, name, p):
    """Torn cloth over open flesh on the turned guard. His two sides share their paint, so the cuts run in pairs like claw marks."""
    x, y, z = p[..., 0], p[..., 1], np.abs(p[..., 2])
    front = x > 0.0
    if name == "shirt":  # side, ends (across, height), half width
        rows = ((front, (0.040, 0.905), (0.068, 0.850), 0.015), (front, (0.120, 0.725), (0.080, 0.675), 0.013), (~front, (0.050, 0.905), (0.098, 0.840), 0.018), (~front, (0.0, 0.775), (0.014, 0.715), 0.015))
    elif name == "leg":
        rows = ((front, (0.165, 0.425), (0.205, 0.375), 0.016), (~front, (0.215, 0.440), (0.170, 0.395), 0.015))
    elif name == "sleeve":
        rows = ((front, (0.195, 0.990), (0.235, 0.940), 0.012), (~front, (0.200, 0.985), (0.245, 0.930), 0.013))
    else:
        return
    ragged = 0.55 * cloudy(p, 70, 8) + 0.35 * noise(p, 260, 4)
    blood, cut = np.zeros(z.shape), np.zeros(z.shape)
    for side, (z0, y0), (z1, y1), half in rows:
        d = np.array([z1 - z0, y1 - y0])
        t = ((z - z0) * d[0] + (y - y0) * d[1]) / (d @ d)
        k = np.clip(t, 0, 1)
        away = np.hypot(z - z0 - k * d[0], y - y0 - k * d[1]) / (half * (0.35 + 0.65 * np.sin(np.pi * np.clip(k * 0.9 + 0.05, 0, 1))))
        # It bleeds down the cloth.
        run = np.clip(y1 - y, 0, 0.06) * step(1.6, 0.4, np.abs(z - z1 - 0.004 * np.sin(y * 90)) / half)
        blood = np.maximum(blood, side * np.maximum(step(2.9, 1.3, away + 1.3 * ragged), step(0.0, 0.012, run) * step(0.06, 0.02, run) * 0.7))
        cut = np.maximum(cut, side * (2.0 - np.minimum(away + 1.5 * ragged, 2.0)))
    if name == "shirt":
        blood = np.maximum(blood, front * step(0.55, 1.0, bell(z, 0.060) * step(0.80, 0.97, y) + 0.9 * cloudy(p, 24, 6)) * 0.9)
    mix(c, [0.190, 0.024, 0.030], blood * 0.80)
    mix(c, [0.070, 0.030, 0.035], step(0.72, 0.86, cut))  # frayed edge
    flesh = np.array([0.31, 0.038, 0.038]) * (1 + 0.6 * cloudy(p, 90, 2))[..., None]
    c += (flesh - c) * step(1.02, 1.14, cut)[..., None]
    mix(c, [0.15, 0.010, 0.018], step(1.55, 1.85, cut) * 0.8)


def torn(c, name, s, t, p):
    """Hems eaten away in teeth and notches, with loose pale threads: what lies under the cloth shows."""
    hem = {"sleeve": 0.955, "leg": 0.945}.get(name)
    if hem is None:
        return
    a = s * 2 * np.pi
    bite = 0.050 * np.abs(np.sin(a * 4.5 + 1.0)) ** 2 + 0.045 * np.abs(np.sin(a * 2 + 0.4)) ** 6 + 0.020 * np.abs(np.sin(a * 13))
    d = t - (hem - bite * (1.0 if name == "sleeve" else 0.6))
    under = np.array([0.30, 0.40, 0.29]) if name == "sleeve" else np.array([0.10, 0.080, 0.070])
    mix(c, [0.36, 0.34, 0.37], bell(d + 0.006, 0.005) * (0.5 + 0.5 * np.sin(s * 420)))
    mix(c, under * 0.55, step(-0.001, 0.004, d))
    mix(c, under, step(0.010, 0.030, d) * 0.7)


def crown(s, t, p):
    h = to_head(p)
    c = cloth(p, 0.35 * step(0.2, 0.5, cloudy(p, 9)), (s * 0.55, t * 0.24))
    c *= (0.62 + 0.38 * step(0.0, 0.30, t))[..., None]
    seam(c, (t - 0.45) * 0.24, s * 0.55, True)
    c *= (1 + 0.20 * bell(t - 0.42, 0.05))[..., None]
    # Panels of the top and a soft fold behind the crest.
    for a in (0.28, 0.62):
        seam(c, (s - a) * 0.5 * (1 - t), t * 0.2, False, 0.35 * 1.0)
    c *= (1 + 0.24 * np.sin(s * 26 + t * 9) * step(0.1, 0.25, t) * step(0.42, 0.26, t) * step(0.14, 0.26, s))[..., None]
    return c


def band(s, t, p):
    c = cloth(p) * 0.72
    strap = step(0.05, 0.10, t) * step(0.80, 0.74, t) * step(0.40, 0.385, s)
    leather = BLACK * (0.85 + 0.25 * cloudy(p, 40))[..., None]
    leather += np.array([0.36, 0.345, 0.36]) * (0.8 * bell(t - 0.55, 0.13) * (0.4 + 0.6 * step(0.40, 0.05, s)))[..., None]
    c += (leather - c) * strap[..., None]
    mix(c, [0.03, 0.03, 0.04], bell(t - 0.80, 0.03) * 0.7 + bell(t - 0.06, 0.03) * 0.7)
    stitch(c, (t - 0.90) * 0.04, s * 0.36, 0.6)
    return c


def peak(s, t, p):
    top = step(0.66, 0.60, t)
    c = BLACK * (0.95 + 0.3 * cloudy(p, 35))[..., None]
    shine = 0.75 * bell(t - 0.30, 0.09) * (0.5 + 0.5 * step(0.95, 0.2, s)) * top
    c += np.array([0.36, 0.35, 0.37]) * shine[..., None]
    c += np.array([0.30, 0.27, 0.25]) * (bell(t - 0.60, 0.035) * 0.9)[..., None]
    c *= (0.40 + 0.60 * top)[..., None]
    return c


def crest(corners, keep=1.0):
    def paint(s, t, p):
        c = quad(TARGET, s, t, corners)
        l = (c @ LUMA)[..., None]
        flat = GOLD * np.clip(l / 0.50, 0.35, 1.7)
        return np.clip(c * 0.45 + flat * 0.62, 0, 1)
    return paint


def metal(tint, spots=0.0):
    def paint(s, t, p):
        c = np.asarray(tint) * (0.80 + 0.45 * t + 0.35 * bell(t - 0.35, 0.10) + 0.2 * cloudy(p, 90))[..., None]
        mix(c, np.asarray(tint) * 0.42, bell(t - 0.44, 0.05) * 0.7)
        return c
    return paint


def shirt(s, t, p):
    z, y = np.abs(p[..., 2]), p[..., 1]
    front = p[..., 0] > 0.0
    c = cloth(p, 0.25 * step(0.1, 0.5, cloudy(p, 8)))
    # Broad folds: the shirt blouses over the belt and hangs from the shoulder blades.
    c *= (1 + 0.34 * np.sin(s * 40 + 9 * y + 2 * cloudy(p, 6)) * step(0.78, 0.63, y) + 0.24 * np.sin((y - 0.5 * z) * 70 + 3 * cloudy(p, 5)) * step(0.10, 0.16, z))[..., None]
    # Placket, buttons and the pocket stay crisp at any size.
    f = front * step(0.990, 0.965, y)
    k = c.copy()
    seam(k, z - 0.017, y, True, 0.55)
    for yy in (0.945, 0.885, 0.825, 0.765, 0.705, 0.650):
        button(k, z, y - yy, 0.0056, [0.44, 0.33, 0.22])
    side = z - 0.086
    flap = np.maximum(np.abs(side) - 0.043, np.abs(y - 0.812) - 0.022 - 0.006 * bell(side, 0.018))
    bag = np.maximum(np.abs(side) - 0.040, np.abs(y - 0.756) - 0.050)
    for d in (bag, flap):
        k *= (1 - 0.65 * bell(d, 0.0032))[..., None]
        k *= (1 + 0.55 * bell(d + 0.0042, 0.0030))[..., None]
        stitch(k, d + 0.0075, (side + y * 1.0), 0.8)
    k *= (1 - 0.35 * bell(y - 0.784, 0.006) * (np.abs(side) < 0.040))[..., None]
    k *= (1 + 0.16 * step(0.002, -0.004, flap))[..., None]
    button(k, side, y - 0.801, 0.0088, GOLD)
    c += (k - c) * f[..., None]
    # Yoke and shoulder seams behind, one pleat down the back.
    back = ~front
    k = c.copy()
    seam(k, y - 0.965 + 0.10 * np.clip(z, 0, 1) ** 1.5, z, True)
    seam(k, np.abs(z - 0.035), y, False, 0.30)
    c += (k - c) * (back * 1.0)[..., None]
    seam(c, np.where(np.abs(p[..., 0]) < 0.03, p[..., 0] + 0.006, 1), y, False, 0.4)
    c *= (0.80 + 0.20 * step(0.60, 0.70, y))[..., None] * (1 - 0.30 * step(0.95, 1.05, y) * step(0.14, 0.06, z))[..., None]
    # Open neck: skin, then the white undershirt.
    gap = 0.006 + 0.62 * np.clip(y - 0.975, 0, 0.2)
    open_ = front * step(gap + 0.003, gap - 0.002, z) * step(0.972, 0.980, y)
    tee = np.array([0.82, 0.80, 0.77]) * (0.92 + 0.10 * np.sin(z * 900) + 0.1 * cloudy(p, 40))[..., None]
    c += (tee - c) * open_[..., None]
    mix(c, SKIN * [0.86, 0.77, 0.72], front * step(1.016 + 0.25 * z, 1.022 + 0.25 * z, y) * step(gap + 0.003, gap - 0.002, z))
    mix(c, [0.45, 0.33, 0.28], open_ * bell(y - 1.018 - 0.25 * z, 0.0022) * 0.8)
    return c


def collar(s, t, p):
    c = cloth(p, 0.35 * step(0.3, 0.9, t), (s * 0.36, t * 0.085)) * 1.10
    c *= (0.50 + 0.50 * step(0.16, 0.26, t))[..., None]
    c *= (1 + 0.35 * bell(t - 0.25, 0.05))[..., None]
    long = s * 0.36
    stitch(c, (t - 0.86) * 0.085, long)
    stitch(c, (s - 0.025) * 0.36, t * 0.085)
    mix(c, NAVY * 0.35, step(0.95, 0.985, t) * 0.8)
    c *= (1 + 0.25 * bell(t - 0.945, 0.02))[..., None]
    return c


def belt(s, t, p):
    c = np.array([0.155, 0.118, 0.100]) * (0.9 + 0.35 * cloudy(p, 45))[..., None]
    c *= (0.65 + 0.6 * bell(t - 0.55, 0.30))[..., None]
    long = s * 0.86
    stitch(c, (t - 0.76) * 0.05, long, 0.55)
    stitch(c, (t - 0.24) * 0.05, long, 0.55)
    for z in (0.052, 0.064, -0.055):
        mix(c, [0.02, 0.015, 0.015], step(0.0034, 0.0022, np.hypot(p[..., 2] - z, p[..., 1] - 0.599)) * (p[..., 0] > 0))
    return c


def leather(tint, lip=None):
    def paint(s, t, p):
        c = np.asarray(tint) * (0.85 + 0.45 * cloudy(p, 40) + 0.25 * np.sin(np.pi * t))[..., None]
        if lip is not None:
            c *= (1 - 0.5 * bell(t - lip, 0.012))[..., None]
            stitch(c, (t - lip - 0.05) * 0.18, s * 0.2, 0.5)
            c += np.array([0.16, 0.14, 0.13]) * (bell(t - lip + 0.03, 0.018))[..., None]
        c += np.array([0.10, 0.092, 0.085]) * (bell((s * 2) % 1 - 0.25, 0.09))[..., None]
        return c
    return paint


def padded(tint):
    def paint(s, t, p):
        x, y = np.abs(s - 0.5) * 2, np.abs(t - 0.5) * 2
        rim = np.maximum(x, y)
        c = np.asarray(tint) * (0.85 + 0.40 * cloudy(p, 50))[..., None]
        c += np.asarray(tint) * (0.9 * bell(rim - 0.86, 0.06))[..., None]
        c *= (1 - 0.55 * bell(t - 0.52 + 0.10 * (1 - x), 0.02))[..., None]
        stitch(c, (t - 0.57 + 0.10 * (1 - x)) * 0.07, s * 0.07, 0.6)
        button(c, (s - 0.5) * 0.068, (t - 0.50) * 0.072, 0.006, [0.5, 0.38, 0.22])
        return c
    return paint


def holster(s, t, p):
    """A moulded sheath: welted edges, a retaining strap with its brass snap outside, light on the swell."""
    c = leather([0.120, 0.108, 0.103], 0.72)(s, t, p)
    side = (s - 0.75) * 0.32
    c += np.array([0.12, 0.108, 0.10]) * (bell(side + 0.012, 0.016) * bell(t - 0.42, 0.18))[..., None]
    for k in (0.50, 0.98):
        seam(c, (s - k) * 0.32, t * 0.26, True, 0.5)
    band_ = step(0.0150, 0.0135, np.abs(side)) * step(0.50, 0.52, t)
    k = np.array([0.200, 0.170, 0.150]) * (0.9 + 0.35 * cloudy(p, 45))[..., None]
    stitch(k, np.abs(side) - 0.0105, t * 0.26, 0.6)
    button(k, side, (t - 0.60) * 0.26, 0.0085, GOLD)
    c *= (1 - 0.6 * bell(np.abs(side) - 0.0165, 0.003) * step(0.50, 0.52, t))[..., None]
    c += (k - c) * band_[..., None]
    return c


def radio(s, t, p):
    x, y = s - 0.5, t - 0.5
    c = BLACK * (0.95 + 0.25 * cloudy(p, 60))[..., None]
    rim = np.maximum(np.abs(x), np.abs(y))
    c += np.array([0.20, 0.19, 0.19]) * bell(rim - 0.42, 0.035)[..., None]
    slats = np.clip(np.sin((y + 0.20) / 0.52 * np.pi * 2 * 6) * 2, -1, 1)
    grille = step(0.29, 0.27, np.abs(x)) * step(-0.20, -0.18, y) * step(0.33, 0.31, y)
    c *= (1 - grille * (0.05 - 1.05 * np.clip(slats, -0.8, 0.6)) )[..., None].clip(0.15, 1.9)
    c += np.array([0.13, 0.125, 0.125]) * (bell(np.maximum(np.abs(x) - 0.31, np.abs(y - 0.065) - 0.29), 0.02) * 0.8)[..., None]
    mix(c, [0.24, 0.23, 0.23], step(0.045, 0.035, np.hypot(x, (y + 0.31) * 1.5)) * 0.8)
    return c


def cord(s, t, p):
    turn = np.sin(t * 2 * np.pi * 26 + s * 6)
    return (BLACK * 1.2) * (0.80 + 1.15 * np.clip(turn, -0.55, 1))[..., None]


def epaulet(s, t, p):
    x, y = (s - 0.5) * 2, (t - 0.5) * 2
    c = GOLD * (0.80 + 0.30 * cloudy(p, 70))[..., None]
    rim = np.maximum(np.abs(x), np.abs(y))
    c *= (1 - 0.30 * bell(rim - 0.72, 0.06))[..., None]
    c += GOLD * (0.12 * bell(rim - 0.88, 0.07))[..., None]
    r = np.hypot(x * 1.5, y)
    c *= (1 - 0.45 * bell(r - 0.50, 0.07))[..., None]
    c += GOLD * (0.35 * step(0.30, 0.0, np.hypot(x * 1.5 + 0.08, y - 0.1)))[..., None]
    return c


def eagle():
    half = np.array([(0, 0.60), (0.10, 0.50), (0.07, 0.32), (0.18, 0.28), (0.36, 0.48), (0.66, 0.66), (0.62, 0.42), (0.53, 0.40), (0.55, 0.22), (0.42, 0.22), (0.42, 0.05), (0.27, 0.06), (0.16, -0.08), (0.10, -0.20), (0.26, -0.50), (0.08, -0.42), (0, -0.60)])
    out = np.zeros((257, 257), np.uint8)
    for side in (1, -1):
        cv2.fillPoly(out, [np.rint(np.column_stack([(half[:, 0] * side + 1) * 128, (1 - half[:, 1]) * 128])).astype(int)], 255)
    return gaussian_filter(out / 255.0, 2)


EAGLE = eagle()


def sleeve(s, t, p):
    """s runs round the arm from the front, outside at three quarters or a quarter; the crest sits on the outside."""
    c = cloth(p, 0.3 * step(0.1, 0.6, cloudy(p, 9)), (s * 0.60, t * 0.36))
    c *= (1 + 0.20 * np.sin(t * 40 + 4 * np.sin(s * 6.28)) * step(0.35, 0.65, t))[..., None]
    c *= (0.78 + 0.22 * step(0.30, 0.42, t))[..., None]
    length = 0.36
    # The rolled hem.
    c *= (1 - 0.55 * bell(t - 0.785, 0.010))[..., None]
    c *= (1 + 0.25 * bell(t - 0.81, 0.014) + 0.20 * bell(t - 0.925, 0.014))[..., None]
    stitch(c, (t - 0.825) * length, s * 0.5)
    stitch(c, (t - 0.755) * length, s * 0.5)
    c *= (1 - 0.6 * step(0.95, 0.99, t))[..., None]
    seam(c, (t - 0.135) * length, s * 0.5, True, 0.6)
    # Outside of the arm: up and away from the body.
    out = np.stack([p[..., 0] - 0.016, (p[..., 1] - 0.955) * 0.83 - (p[..., 2] - 0.246) * 0.556, (p[..., 1] - 0.955) * 0.556 + (p[..., 2] - 0.246) * 0.83], -1)
    x, y = out[..., 0] / 0.050, out[..., 1] / 0.056
    shield_ = np.maximum(np.abs(x) - (0.98 - 0.55 * np.clip(-y - 0.15, 0, 1) ** 1.6), np.abs(y) - 1.0)
    inside = step(0.02, -0.02, shield_) * step(0.02, 0.035, out[..., 2])
    c *= (1 - 0.45 * bell(shield_ - 0.03, 0.07) * step(0.02, 0.035, out[..., 2]))[..., None]
    emblem = np.tile([0.085, 0.095, 0.170], (*s.shape, 1)) * (1 + 0.3 * noise(p, 120))[..., None]
    rim = step(-0.24, -0.19, shield_)
    # A white eagle with spread wings.
    mix(emblem, [0.90, 0.88, 0.84], map_coordinates(EAGLE, [(1 - y) * 128, (x + 1) * 128], order=1))
    gold = GOLD * (0.95 + 0.35 * np.sin((x + y) * 60) * 0.4 + 0.35 * bell(shield_ + 0.11, 0.05))[..., None]
    emblem += (gold - emblem) * rim[..., None]
    c += (emblem - c) * inside[..., None]
    return c


def forearm(s, t, p):
    c = SKIN * (1 + 0.09 * cloudy(p, 22) + 0.04 * noise(p, 170))[..., None]
    c *= (1 - 0.40 * step(0.30, 0.16, t))[..., None]
    mix(c, SKIN * [0.98, 0.84, 0.78], bell(t - 0.42, 0.10) * 0.35)
    mix(c, SKIN * [1.02, 0.95, 0.92], step(0.75, 0.95, t))
    # The muscle of the forearm swells below the elbow and ends in two tendons.
    c *= (1 + 0.10 * np.cos((s - 0.1) * 2 * np.pi) * bell(t - 0.42, 0.22) - 0.16 * bell(np.abs((s - 0.05 + 0.10 * t) % 1 - 0.5) - 0.16, 0.035) * bell(t - 0.55, 0.22))[..., None]
    hairs = np.sin(s * 260 + 30 * noise(p, 40)) * noise(p, 70, 3)
    c *= (1 - 0.10 * np.clip(hairs, 0, 1))[..., None]
    return c


def palm(s, t, p):
    q = (p - body.WRIST) / body.HAND
    a, o, d = q @ body.THUMB, q @ body.PALM, q @ body.DOWN
    c = SKIN * [1.02, 0.95, 0.92] * (1.0 + 0.05 * cloudy(p, 40))[..., None]
    inner = step(0.004, 0.016, o) * step(0.0, 0.03, d)
    mix(c, SKIN * [1.0, 0.89, 0.84], inner * 0.6)
    for line in (d - 0.052 + 0.35 * (a - 0.0), d - 0.066 + 0.25 * a, (a - 0.020) + 0.5 * (d - 0.05)):
        mix(c, SKIN * [0.66, 0.46, 0.40], bell(line, 0.0022) * inner * 0.22 * step(0.01, 0.03, d))
    knuckle = bell(((a + 0.036) % 0.0245) - 0.012, 0.007) * bell(d - 0.076, 0.007)
    mix(c, SKIN * [0.86, 0.66, 0.60], knuckle * (1 - inner) * 0.35)
    mix(c, SKIN * [0.72, 0.52, 0.46], step(0.075, 0.092, d) * 0.15)
    return c


def finger(s, t, p):
    """s = 0 is the palm side."""
    c = SKIN * (1.02 + 0.05 * cloudy(p, 60))[..., None]
    side = np.minimum(s, 1 - s)
    mix(c, SKIN * [1.02, 0.88, 0.83], step(0.22, 0.05, side) * 0.55 + step(0.70, 1.0, t) * 0.35)
    for k in (0.30, 0.60):
        mix(c, SKIN * [0.68, 0.48, 0.42], bell(t - k, 0.022) * 0.16)
    nail = np.maximum(np.abs(side - 0.5) / 0.13, np.abs(t - 0.86) / 0.085)
    mix(c, [0.90, 0.66, 0.55], step(1.05, 0.90, nail) * 0.8)
    mix(c, SKIN * [0.74, 0.55, 0.48], bell(nail - 1.05, 0.12) * 0.5)
    return c


def strap(s, t, p):
    c = np.array([0.135, 0.112, 0.100]) * (1 + 0.3 * cloudy(p, 40) + 0.35 * bell(t - 0.5, 0.25))[..., None]
    for k in (0.20, 0.80):
        stitch(c, (t - k) * 0.05, s * 0.32, 0.5)
    return c


def watch(s, t, p):
    c = BLACK * (0.9 + 0.3 * cloudy(p, 60) + 0.8 * bell(t - 0.5, 0.18))[..., None]
    return c * (1 - 0.4 * bell((s * 14) % 1 - 0.5, 0.12))[..., None]


def trousers(s, t, p):
    """s runs from the front over the outside to the back and along the inner seam."""
    y = p[..., 1]
    knee = bell(y - 0.375, 0.045) * step(0.02, 0.09, p[..., 0])
    c = cloth(p, 0.45 * knee + 0.3 * step(0.1, 0.6, cloudy(p, 8)))
    # Cloth gathers above the boot and pulls from the crotch.
    ang = s * 2 * np.pi
    folds = np.sin(y * 150 + 2.2 * np.sin(ang + 0.6) + 2.5 * cloudy(p, 7))
    c *= (1 + 0.50 * folds * step(0.35, 0.29, y) * step(0.232, 0.245, y))[..., None]
    pull = np.sin((y * 0.9 - 0.8 * np.abs(p[..., 2])) * 95 + 3 * cloudy(p, 6))
    c *= (1 + 0.28 * pull * bell(y - 0.49, 0.06) * (p[..., 0] > 0))[..., None]
    c *= (1 + 0.32 * np.sin(y * 85 + 3 * np.sin(ang)) * bell(y - 0.375, 0.05))[..., None]
    c *= 0.92 * (0.70 + 0.30 * step(0.605, 0.555, y))[..., None]
    c *= (1 - 0.34 * bell(p[..., 2] - 0.01, 0.05) * step(0.57, 0.50, y) * step(0.2, 0.45, y))[..., None]
    for k in (0.27, 0.76):
        seam(c, (s - k) * 0.62, y, True, 0.4)
    c *= (1 - 0.6 * step(0.232, 0.226, y) * step(0.90, 0.95, t))[..., None]
    c *= (1 - 0.6 * step(0.955, 0.985, t))[..., None]
    stitch(c, y - 0.243, ang * 0.1, 0.5)
    # Slant pocket and fly.
    slant = (p[..., 2] - 0.105) - 0.55 * (0.600 - y)
    k = c.copy()
    seam(k, slant, y, True, 0.5)
    c += (k - c) * (step(0.520, 0.530, y) * (p[..., 0] > 0))[..., None]
    k = c.copy()
    stitch(k, np.abs(p[..., 2] - 0.020 * step(0.515, 0.55, y)), y, 0.7)
    c += (k - c) * (step(0.528, 0.538, y) * step(0.05, 0.07, p[..., 0]))[..., None]
    return c


def cargo(s, t, p):
    c = quad(TARGET, s, t * 1.30, [(322, 1072), (412, 1080), (413, 925), (290, 962)])
    l = np.maximum(c @ LUMA, 1e-3)
    detail = np.clip(l / np.maximum(gaussian_filter(l, 30), 1e-3), 0.5, 1.7)
    c = cloth(p, 0.2) * detail[..., None]
    border = np.minimum(np.minimum(s, 1 - s) * 0.20, np.minimum(t, 1.2 - t) * 0.12)
    c *= (0.55 + 0.45 * step(0.0, 0.008, border))[..., None]
    c *= (1 + 0.25 * bell(border - 0.010, 0.003))[..., None]
    stitch(c, border - 0.0155, (s * 0.2 + t * 0.12), 0.75)
    for k in (0.40, 0.60):
        seam(c, (s - k) * 0.2, t * 0.12, False, 0.45)
    c *= (1 - 0.45 * step(0.80, 0.97, t))[..., None]
    return c


def chestflap(s, t, p):
    c = cloth(p, 0.35)
    border = np.minimum(np.minimum(s, 1 - s) * 0.086, np.minimum(t, 1 - t) * 0.048)
    c *= (0.55 + 0.45 * step(0.0, 0.004, border))[..., None]
    c *= (1 + 0.30 * bell(border - 0.0055, 0.0022))[..., None]
    stitch(c, border - 0.0090, s * 0.086 + t * 0.048, 0.8)
    button(c, (s - 0.5) * 0.086, (t - 0.36) * 0.048, 0.0070, GOLD)
    return c


def flap(s, t, p):
    c = cloth(p, 0.35)
    border = np.minimum(np.minimum(s, 1 - s) * 0.21, np.minimum(t, 1 - t) * 0.075)
    c *= (0.55 + 0.45 * step(0.0, 0.006, border))[..., None]
    c *= (1 + 0.30 * bell(border - 0.008, 0.003))[..., None]
    stitch(c, border - 0.0135, (s * 0.21 + t * 0.07), 0.8)
    button(c, (s - 0.5) * 0.20, (t - 0.42) * 0.075, 0.0072, [0.50, 0.36, 0.22])
    return c


BOOT_FRONT = [((0, 0.24), (393, 1228)), ((0.045, 0.24), (347, 1226)), ((-0.045, 0.24), (441, 1228)), ((0, 0.17), (394, 1298)), ((0.05, 0.17), (346, 1300)), ((-0.05, 0.17), (440, 1300)), ((0, 0.118), (396, 1342)), ((0.066, 0.075), (330, 1380)), ((-0.066, 0.075), (464, 1376)), ((0, 0.075), (398, 1385)), ((0, 0.046), (398, 1406)), ((0.07, 0.046), (326, 1402)), ((-0.07, 0.046), (468, 1398)), ((0, 0.0), (398, 1440)), ((0.074, 0.0), (326, 1434)), ((-0.074, 0.0), (470, 1430))]
BOOT_SIDE = [((-0.095, 0.24), (612, 1160)), ((0.03, 0.24), (722, 1166)), ((-0.10, 0.12), (596, 1245)), ((-0.12, 0.046), (588, 1262)), ((-0.128, 0.0), (586, 1306)), ((0.05, 0.17), (735, 1208)), ((0.09, 0.135), (770, 1240)), ((0.165, 0.085), (812, 1285)), ((0.170, 0.046), (820, 1306)), ((0.172, 0.0), (824, 1340)), ((0.02, 0.046), (690, 1300)), ((0.02, 0.0), (690, 1342)), ((0.05, 0.10), (720, 1265))]


def boot(s, t, p):
    yaw = 0.16
    x, z = p[..., 0] + 0.012, p[..., 2] - 0.214
    fore, side = x * np.cos(yaw) + z * np.sin(yaw), z * np.cos(yaw) - x * np.sin(yaw)
    y = p[..., 1]
    front = laid(TARGET, np.stack([side, y], -1), BOOT_FRONT, 1.0)
    flank = laid(TARGET, np.stack([fore, y], -1), BOOT_SIDE, 1.0)
    turn = np.abs(((s + 0.5) % 1) - 0.5) * 2 * np.pi
    a = step(1.0, 0.55, turn)[..., None]
    c = flank + (front - flank) * a
    heel = step(2.3, 2.75, turn)
    c += (np.array([0.20, 0.17, 0.15]) * (1 + 0.3 * cloudy(p, 25))[..., None] - c) * heel[..., None]
    grey = (c @ LUMA)[..., None]
    soft = gaussian_filter(grey[..., 0], 40)[..., None]
    grey = grey * (0.17 / np.maximum(soft, 0.04)) ** 0.65
    c = grey * [1.16, 0.96, 0.86]
    c *= (1 + 0.12 * cloudy(p, 30))[..., None]
    toe = step(0.055, 0.12, fore) * bell(y - 0.095, 0.03)
    c += np.array([0.17, 0.14, 0.12]) * (toe * bell(side, 0.05))[..., None]
    # Welt and lugged sole.
    c *= (1 - 0.55 * bell(y - 0.0475, 0.0035))[..., None]
    stitch(c, y - 0.0410, turn * 0.12, 0.6)
    tread = (np.sin(s * 2 * np.pi * 17) > 0.45) & (y < 0.024)
    c *= np.where(tread, 0.28, 1.0)[..., None]
    c *= (1 - 0.7 * step(0.004, 0.0, y))[..., None] * (0.70 + 0.30 * step(0.246, 0.215, y))[..., None]
    # Back seam and ankle creases.
    seam(c, (np.pi - turn) * 0.055, y, False, 0.4 * 1.0)
    return c


PIECES = {
    "face": face, "ear": ear, "neck": neck, "hair": hair, "lock": lock, "crown": crown, "band": band, "peak": peak, "liner": lambda s, t, p: np.tile([0.05, 0.045, 0.05], (*s.shape, 1)),
    "stud": metal(GOLD), "badge": crest([(545, 200), (612, 200), (612, 131), (545, 131)]), "star": crest([(593, 655), (643, 655), (643, 588), (593, 588)]),
    "shirt": shirt, "chestflap": chestflap, "collar": collar, "belt": belt, "buckle": metal([0.52, 0.42, 0.34]), "loop": lambda s, t, p: cloth(p, 0.4) * (1.1 - 0.4 * step(0.6, 1.0, np.abs(s - 0.5) * 2))[..., None],
    "radio": radio, "cord": cord, "epaulet": epaulet, "holster": holster, "grip": leather([0.135, 0.125, 0.120]), "strap": strap, "pouch": padded([0.135, 0.115, 0.105]),
    "sleeve": sleeve, "forearm": forearm, "watch": watch, "palm": palm, "finger": finger, "leg": trousers, "cargo": cargo, "flap": flap, "boot": boot, "wound": wound,
}
BARE = {"face", "ear", "neck", "forearm", "palm", "finger"}


# What the bench shows for a painted value, measured on this figure; see `grade`.
SHOWN, PAINT = [0, 1], [0, 1]


def grade(c):
    return np.interp(np.clip(c, 0, 1), SHOWN, PAINT)


def throat(c, p):
    """Skin on the shirt's chart: the throat between the lapels."""
    return (c[..., 0] > 1.35 * c[..., 2]) & (p[..., 1] > 0.99) & (np.abs(p[..., 2]) < 0.07)


def rot(name, c, s, t, p):
    """The turned guard: grey-green skin, dried blood, torn and stained cloth, burning eyes."""
    eyes_ = np.zeros(s.shape)
    c = c.copy()
    if name == "wound":
        return c, eyes_
    bare = np.full(s.shape, name in BARE)
    if name == "shirt":
        bare = throat(c, p)
    cloth_, c = c, c.copy()
    if bare.any():
        l = (c @ LUMA)[..., None]
        c = (l * 0.86 + 0.02) * np.array([0.80, 1.0, 0.76])
        mix(c, [0.30, 0.20, 0.24], np.clip(cloudy(p, 16, 5) * 2.2 - 0.35, 0, 1) * 0.6)
        veins = bell(cloudy(p, 20, 9), 0.022)
        mix(c, [0.24, 0.19, 0.26], veins * 0.55)
        mix(c, [0.36, 0.03, 0.035], np.clip(cloudy(p, 13, 21) * 4 - 1.25, 0, 1) * 0.85)
    skin_, c = c, cloth_
    if not bare.all():
        c *= [0.92, 0.86, 0.80]
        mix(c, [0.27, 0.03, 0.035], np.clip(cloudy(p, 9, 27) * 4 - 1.2, 0, 1) * 0.75)
        mix(c, [0.16, 0.12, 0.09], np.clip(cloudy(p, 7, 33) * 3 - 0.9, 0, 1) * 0.6)
        gashes(c, name, p)
        torn(c, name, s, t, p)
    c = np.where(bare[..., None], skin_, c)
    if name == "face":
        h = to_head(p)
        w, v, ahead = np.abs(h[..., 2]), h[..., 1], h[..., 0] > 0
        hairy = (v > 0.176) | (np.arctan2(w, h[..., 0]) > 1.38)
        mix(c, [0.09, 0.06, 0.05], hairy * 0.9)
        socket = np.hypot((w - EYE_W) / 0.034, (v - EYE_V) / 0.027)
        mix(c, [0.14, 0.055, 0.075], step(1.35, 0.85, socket) * ahead * 0.92)
        iris = np.hypot((w - EYE_W) / 0.021, (v - EYE_V - 0.12 * (w - EYE_W)) / 0.0135)
        mix(c, [1.0, 0.08, 0.04], step(1.0, 0.85, iris) * ahead)
        mix(c, [1.0, 0.55, 0.28], step(0.45, 0.2, iris) * ahead)
        eyes_ = (iris < 0.95) & ahead
        brow(c, w, v, 0.153, 0.30)
        # The ball of the nose stays: lit on top, dark nostrils and a shadow under it.
        nose = np.hypot(w / 0.029, (v - 0.080) / 0.0225)
        mix(c, [0.50, 0.60, 0.44], step(1.05, 0.35, nose) * ahead * 0.75)
        mix(c, [0.62, 0.70, 0.54], bell(np.hypot(w - 0.004, v - 0.091), 0.009) * ahead * 0.8)
        mix(c, [0.20, 0.19, 0.16], bell(nose - 1.08, 0.12) * step(0.090, 0.075, v) * ahead * 0.75)
        mix(c, [0.10, 0.05, 0.05], bell(np.hypot((w - 0.013) / 0.008, (v - 0.0580) / 0.0034), 0.8) * ahead)
        m = np.hypot(w / 0.040, (v - 0.038 + 5 * w * w) / 0.0225)
        mix(c, [0.40, 0.03, 0.045], step(1.55, 1.1, m + 0.35 * cloudy(p, 60)) * ahead * 0.9)
        mix(c, [0.07, 0.01, 0.02], step(1.0, 0.92, m) * ahead)
        tooth = np.abs(np.sin(w * 430)) > 0.28
        mix(c, [0.86, 0.78, 0.60], (m < 0.90) * tooth * (np.abs(v - 0.038 + 5 * w * w) > 0.0085) * ahead)
    return c, eyes_


def panel(b, spots, how):
    """One painted panel: calm, fear or turned; and its label map."""
    out, used, label = np.zeros((H, W, 3)), np.zeros((H, W), bool), np.full((H, W), 126, np.uint8)
    for name, (x, y, w, h) in spots.items():
        m = 7  # the paint runs over the border, so no other piece bleeds in
        s, t = np.meshgrid((np.arange(-m, w + m) + 0.5) / w, (np.arange(-m, h + m) + 0.5) / h)
        s, t = np.clip(s, 0, 1), np.clip(t, 0, 1)
        p = place(b, name, s, t)
        c = PIECES[name](s, t, p, True) if name == "face" and how == "fear" else PIECES[name](s, t, p)
        glow = np.zeros(s.shape)
        if how == "turned":
            c, glow = rot(name, c, s, t, p)
        spot = slice(y - m, y + h + m), slice(x - m, x + w + m)
        out[spot], used[spot] = grade(c), True
        lab = np.full(s.shape, 128 if how == "turned" else 122 if name in BARE else 126)
        if name == "face" and how != "turned":
            hh = to_head(p)
            lab[(hh[..., 1] > 0.178)] = 126
        if name == "shirt" and how != "turned":  # it pales with the face
            lab[throat(c, p)] = 122
        lab[glow > 0] = 255
        label[spot] = lab
    out[~used] = [0.10, 0.10, 0.14]
    return out, label


def shrink(image, size):
    linear = np.clip(image, 0, 1) ** 2.2
    small = cv2.resize(linear.astype(np.float32), size, interpolation=cv2.INTER_AREA) ** (1 / 2.2)
    return np.rint(np.clip(small, 0, 1) * 255).astype(np.uint8)


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    b = body.sculpt(0)
    spots, scale = pack(b.charts)
    views = {how: panel(b, spots, how) for how in ("calm", "fear", "turned")}
    print(f"{scale:.0f} px per metre painted, {scale / 3:.0f} in the shipped map")

    def both(how, w, h):
        image, label = views[how]
        return np.dstack([shrink(image, (w, h)), cv2.resize(label, (w, h), interpolation=cv2.INTER_NEAREST)])

    for lod, size in enumerate((1536, 512, 256)):
        path = WEB / f"skin.lab-guard.lod{lod}.webp"
        full = np.hstack([both("calm", size, size), both("fear", size, size)])
        Image.fromarray(full[..., :3]).save(path, quality=80, method=6)
        for tier, k, quality in (("mid", 2, 81), ("low", 4, 82)):
            w, h = size // k, size // (2 * k)
            sick = both("turned", w, h)
            atlas = np.vstack([np.hstack([both("calm", w, h), both("fear", w, h)]), np.hstack([sick, sick])])
            Image.fromarray(atlas, "RGBA").save(path.with_suffix(f".{tier}.webp"), quality=quality, method=6, exact=True)
            print(lod, tier, path.with_suffix(f".{tier}.webp").stat().st_size // 1024, "KB")
        level = body.sculpt(lod) if lod else b
        uv = np.array([[(0.5 * (spots[n][0] + s * spots[n][2]) / W, 1 - (spots[n][1] + t * spots[n][3]) / H) for n, s, t in tri] for tri in level.uv])
        flat = [(i, body.NAMES.index(n), w) for i, row in enumerate(level.w) for n, w in row]
        np.savez(CACHE / f"lab-guard.lod{lod}.npz", v=np.array(level.v), f=np.array(level.f), uv=uv.reshape(-1, 2), w=np.array(flat), n=level.n, part=np.array(level.part))
        print(lod, len(level.f), "triangles")
    if "--sheet" in sys.argv:
        Image.fromarray(shrink(np.vstack([views["calm"][0], views["turned"][0]]), (1152, 1152))).save(CACHE / "lab-guard.sheet.jpg", quality=88)


if __name__ == "__main__":
    main()
