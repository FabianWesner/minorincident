"""Unwrap and paint the boy of sculpt.py, then hand the three tiers to build.py.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.civilian-kid/paint.py

Shirt folds, shorts, school bag and trainers are read off the target picture (paint/target.webp) in the figure
bench's idle pose (paint/pose.npz: camera and bones); what it never shows takes its mirror image or the same cloth
drawn from its place on the body. Face, skin and hair are drawn. Each map holds the calm and the frightened face
side by side; the tiers the game draws add the turned body below, with region labels in alpha (CivilianMaterial.ts).
"""

from pathlib import Path
import sys

import cv2
import numpy as np
import xatlas
from PIL import Image
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [str(HERE), str(ROOT / "tools/assets"), str(ROOT / "tools/blender/figures")]
import sculpt as body
from authored import line, mix, noise, normals, raster, sample, sky, spread, step, stroke, unit
from resident_panels import infected
from sculpt import EYE_RV, EYE_RW, EYE_V, EYE_W, J, MOUTH_V, MOUTH_W, smile, to_head

CACHE = ROOT / ".cache/assets/figures"
WEB = ROOT / "public/assets/models/skinned"
SIZE = [1536, 384, 192]
# One face panel of the drawn tiers: width, height.
MID, LOW = [(640, 432), (256, 128), (128, 64)], [(384, 192), (128, 64), (64, 32)]
QUALITY = {"mid": 72, "low": 78}
LUMA = np.array([0.3, 0.59, 0.11])
SKIN = ("face", "ear", "neck", "arm", "finger", "thumb")
HAIR = ("hair", "lock")
# Size of the head for the living-face shader, as in build.py.
TALL = 1.291
FLESH = np.array([0.865, 0.628, 0.500])


# ---------------------------------------------------------------- the picture
_pose = {}
# Where the picture shows a piece: left, top, right, bottom. The model's own outline is stretched onto it,
# since the painter moved the feet and swelled the bag.
FRAMES = {"shoeR": (335, 1330, 497, 1569), "shoeL": (514, 1288, 792, 1522), "shortsR": (350, 945, 536, 1157), "shortsL": (528, 940, 671, 1151), "bagR": (120, 540, 470, 920)}


def picture(points, weights):
    """Rest points on the picture's pixels, with nearness."""
    if not _pose:
        d = np.load(HERE / "paint/pose.npz")
        _pose.update(bones=dict(zip(d["names"], d["bones"])), m=d["proj"] @ d["view"], eye=d["eye"])
    v = np.c_[points + [body.AHEAD, 0, 0], np.ones(len(points))]
    posed = np.zeros((len(v), 3))
    for name in {n for row in weights for n, _ in row}:
        k = np.array([dict(row).get(name, 0.0) for row in weights])
        posed += k[:, None] * (v @ _pose["bones"][name].T)[:, :3]
    c = np.c_[posed, np.ones(len(posed))] @ _pose["m"].T
    c = c[:, :3] / c[:, 3:]
    zoom, left, top = body.PICTURE
    return posed, np.column_stack([((c[:, 0] + 1) / 2 * 784 - left) * zoom, ((1 - c[:, 1]) / 2 * 1069 - top) * zoom, -c[:, 2] * 100])


class Projector:
    """Colour and trust of the picture on places of one group of parts, right or left."""

    def __init__(self, b, target):
        self.b, self.target = b, target
        self.posed, self.at = picture(b.v, b.w)
        self.names = b.part[b.f[:, 0]]
        self.right = b.v[b.f].mean(1)[:, 2] > 0
        self.normal = normals(self.posed, b.f)
        self.memo = {}

    def layer(self, parts, side):
        key = (parts, side)
        if key in self.memo:
            return self.memo[key]
        pick = np.isin(self.names, parts) & ((self.right if side > 0 else ~self.right) if side else True)
        faces = self.b.f[pick]
        x = self.at.copy()
        group = {"upper": "shoe", "sole": "shoe", "shorts": "shorts", "bag": "bag"}.get(parts[0])
        frame = FRAMES.get(f"{group}{'R' if side > 0 else 'L'}")
        if frame:
            used = np.unique(faces)
            low, high = x[used, :2].min(0), x[used, :2].max(0)
            x[:, :2] = (x[:, :2] - low) / (high - low) * (np.array(frame[2:]) - frame[:2]) + frame[:2]
        _, depth, _ = raster(x[faces].astype(float), 928, 1695)
        self.memo[key] = x, depth
        return self.memo[key]

    def look(self, face, bary, parts, side, flip):
        """On these texels, or (flip) on the same places of the other side."""
        x, depth = self.layer(parts, side)
        f = self.b.f[face]
        if flip:
            f = self.mirror(f)
        at = (x[f] * bary[:, :, None]).sum(1)
        n = unit((self.normal[f] * bary[:, :, None]).sum(1))
        p = (self.posed[f] * bary[:, :, None]).sum(1)
        facing = (n * unit(_pose["eye"] - p)).sum(1)
        inside = map_coordinates(depth, [np.clip(at[:, 1] - 0.5, 0, 1694), np.clip(at[:, 0] - 0.5, 0, 927)], order=0) - at[:, 2] < 0.012
        return sample(self.target, at[:, 0] - 0.5, at[:, 1] - 0.5), step(0.12, 0.50, facing) * inside

    def mirror(self, f):
        if not hasattr(self, "other"):
            self.other = np.zeros(len(self.b.v), int)
            for part in np.unique(self.b.part):
                i = np.flatnonzero(self.b.part == part)
                self.other[i] = i[cKDTree(self.b.v[i]).query(self.b.v[i] * [1, 1, -1])[1]]
        return self.other[f]


def cloth_only(target):
    """The picture with straps, hands and ground taken out of the shirt, by mask of its pale colour."""
    hsv = cv2.cvtColor((target * 255).astype(np.uint8), cv2.COLOR_RGB2HSV).astype(int)
    pale = (hsv[:, :, 1] < 88) & (hsv[:, :, 2] > 88) & ((hsv[:, :, 0] < 25) | (hsv[:, :, 0] > 170))
    return cv2.erode(pale.astype(np.uint8), np.ones((5, 5))).astype(np.float32)


def relief(target, mask, fine=1.5, wide=40.0):
    """Light and shade without the big light: log ratio, 0 in the middle."""
    grey = (target @ LUMA).astype(np.float32)
    mask = mask.astype(np.float32)
    smooth = lambda k: cv2.GaussianBlur(grey * mask, (0, 0), k) / np.maximum(cv2.GaussianBlur(mask, (0, 0), k), 1e-3)
    return np.log(np.maximum(smooth(fine), 0.02) / np.maximum(smooth(wide), 0.02)) * mask


# ---------------------------------------------------------------- unwrap
GAIN = {"face": 3.0, "ear": 1.1, "neck": 0.9, "hair": 0.5, "lock": 2.3, "wound": 0.6, "shirt": 1.15, "sleeve": 1.05, "collar": 1.0, "plug": 0.4, "bag": 1.25, "handle": 0.8, "strap": 1.15, "patch": 1.5, "arm": 0.80, "finger": 1.7, "thumb": 1.5, "shorts": 1.15, "seat": 0.8, "pocket": 1.5, "flap": 1.5, "tights": 0.75, "sole": 1.7, "upper": 2.1, "tongue": 1.2, "lace": 1.0}


def unwrap(b, size):
    own = np.flatnonzero(b.twin < 0)
    gain = np.array([GAIN[p] for p in b.part])
    move = {k: i * 9.0 for i, k in enumerate(np.unique(b.part))}
    flat = b.v * gain[:, None]
    flat[:, 0] += [move[k] for k in b.part]
    if b.lod == 0:
        # The face unrolls into one chart.
        rows = np.flatnonzero(b.part == "face")
        q = b.local[rows]
        flat[rows] = np.column_stack([move["face"] + np.where(np.abs(q[:, 0]) < 1.4, q[:, 0], np.sign(q[:, 0]) * (1.4 + (np.abs(q[:, 0]) - 1.4) * 0.35)) * 0.140 * GAIN["face"], q[:, 1] * GAIN["face"], 0 * q[:, 0]])
        # A shared clump is unrolled from a straight rod.
        rows = np.flatnonzero(b.part == "lock")
        around, t = b.local[rows, 0] % 1 * 2 * np.pi, b.local[rows, 1]
        thick = 0.040 * np.interp(t, [0, 0.2, 0.7, 1], [0.8, 1, 0.8, 0.25])
        flat[rows] = np.column_stack([move["lock"] + b.local[rows, 0] // 1 * 0.3 + np.cos(around) * thick, t * 0.17, np.sin(around) * thick]) * GAIN["lock"]
    # Every kind of wound is one flat disc; a chart as small as the thinnest limb would be dropped.
    rows = np.flatnonzero(b.part == "wound")
    flat[rows] = np.column_stack([move.get("wound", 0) + 0.3 * np.cumsum((b.local[rows, 0] >= 1) & (b.local[rows, 1] == 0)) + 0.030 * b.local[rows, 0], 0.030 * b.local[rows, 1], np.zeros(len(rows))])
    atlas = xatlas.Atlas()
    used, index = np.unique(b.f[own], return_inverse=True)
    atlas.add_mesh(flat[used].astype(np.float32), index.reshape(-1, 3).astype(np.uint32))
    charts, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    charts.max_iterations, charts.max_cost = 3, 8 if size > 1000 else 14
    pack.resolution, pack.padding, pack.bruteForce = size, 6 if size > 1000 else 3, size < 1000
    atlas.generate(charts, pack)
    _, faces, uv = atlas[0]
    out = np.zeros((len(b.f), 3, 2))
    out[own] = uv[faces]
    lost = np.ptp(out[own], axis=1).max(1) == 0
    assert not lost.any(), f"no room in the map for {set(b.part[b.f[own][lost, 0]])}"
    # The left side borrows the right side's paint, corner by corner.
    for i in np.flatnonzero(b.twin >= 0):
        j = b.twin[i]
        out[i] = out[j] if b.flip[i] == b.flip[j] else out[j][::-1]
    return out


def texels(b, uv, size):
    own = np.flatnonzero(b.twin < 0)
    flat = np.concatenate([uv[own] * size, np.zeros((len(own), 3, 1))], 2)
    face, _, bary = raster(flat, size, size)
    used = face >= 0
    return used, own[face[used]], bary[used]


# ---------------------------------------------------------------- brushes
def flesh(p, warm=0.0):
    c = np.tile(FLESH, (len(p), 1)) * (1 + 0.035 * noise(p, 22, 1) + 0.03 * noise(p, 70, 2))[:, None]
    mix(c, [0.82, 0.43, 0.29], np.broadcast_to(warm, len(p)))
    return c


FRECKLES = [(0.026, 0.092, 0.0034, 0.0042), (0.036, 0.0855, 0.0026, 0.0040), (0.050, 0.083, 0.0037, 0.0074), (0.062, 0.0800, 0.0030, 0.0042), (0.068, 0.0925, 0.0042, 0.0046)]


def face_paint(h, fear, lod):
    """The living face in head-frame metres."""
    v, w = h[:, 1], h[:, 2]
    a = np.abs(w)
    front = step(0.03, 0.08, h[:, 0])
    big = [1.0, 1.08, 1.20][lod]
    c = flesh(h)
    mix(c, [0.86, 0.40, 0.27], front * 0.42 * np.exp(-(((a - 0.070) / 0.028) ** 2) - ((v - 0.078) / 0.022) ** 2))
    mix(c, [0.72, 0.42, 0.28], 0.40 * step(0.040, 0.014, v))
    mix(c, [0.90, 0.45, 0.31], front * (0.60 if lod < 2 else 0.2) * np.exp(-((a / 0.021) ** 4) - ((v - 0.096) / 0.017) ** 4))
    mix(c, [1.0, 0.80, 0.64], front * 0.6 * np.exp(-(((w - 0.004) / 0.007) ** 2) - ((v - 0.105) / 0.005) ** 2))
    mix(c, [0.58, 0.27, 0.18], front * 0.45 * np.exp(-(((a - 0.007) / 0.0036) ** 2) - ((v - 0.0835) / 0.0021) ** 2))
    mix(c, [0.835, 0.480, 0.330], 0.45 * np.clip(step(0.085, 0.135, a) + step(0.185, 0.215, v) + step(0.08, 0.0, h[:, 0]), 0, 1))
    if lod < 2:
        for x, y, rx, ry in FRECKLES:
            mix(c, [0.36, 0.265, 0.225], front * 0.88 * step(1.25, 0.85, np.hypot((a - x) / (rx * big), (v - y) / (ry * big))))
    for side in (-1, 1):
        x, y = w * side - EYE_W, v - EYE_V
        rw, rv = EYE_RW * 0.915 * big, EYE_RV * 1.0 * big * (1.05 if fear else 1.0)
        e = np.hypot(x / rw, (y - x * 0.02) / rv)
        mix(c, [0.66, 0.34, 0.22], front * 0.40 * step(1.30, 1.05, e))
        mix(c, [0.17, 0.095, 0.070], front * step(1.085, 1.04, e))
        white = front * step(1.03, 0.97, e)
        mix(c, [0.935, 0.915, 0.89], white)
        mix(c, [0.66, 0.64, 0.66], white * 0.60 * step(0.45, 0.95, y / rv))
        # Eyes look a little to his left, as in the picture; both sides alike so no squint.
        ix, iy = w + 0.0050 - side * (EYE_W - 0.0045), y - 0.001
        rx, ry = (0.0145, 0.0225) if fear else (0.0184, 0.0300)
        r = np.hypot(ix / (rx * big), iy / (ry * big))
        iris = white * step(1.04, 0.97, r)
        ray = np.arctan2(iy, ix)
        mix(c, [0.060, 0.060, 0.075], iris)
        # Grey blue outside, amber round the pupil.
        inner = np.tile([0.225, 0.300, 0.390], (len(h), 1)) * (1 + 0.28 * np.sin(ray * 23) + 0.16 * np.sin(ray * 41 + 1))[:, None]
        k = iris * step(0.95, 0.84, r)
        c += (np.clip(inner, 0, 1) - c) * k[:, None]
        mix(c, [0.66, 0.36, 0.13], k * step(0.80, 0.55, r) * (0.75 + 0.25 * np.sin(ray * 19)))
        mix(c, [0.42, 0.52, 0.62], k * 0.55 * step(0.15, 0.85, -iy / (ry * big)) * step(0.62, 0.80, r))
        mix(c, [0.060, 0.062, 0.085], k * 0.80 * step(0.10, 0.80, iy / (ry * big)))
        mix(c, [0.018, 0.016, 0.020], iris * step(0.53, 0.45, np.hypot(ix / (rx * big), iy / (ry * big * 0.96))))
        mix(c, [1, 1, 1], front * step(1.15, 0.85, np.hypot((ix - 0.0015) / 0.0050, (iy - 0.0125) / 0.0062) / big))
        mix(c, [0.80, 0.84, 0.88], front * 0.80 * step(1.3, 0.7, np.hypot(ix + 0.0060, iy + 0.0110) / (0.0021 * big)))
        lid = stroke(x, y, [(-rw * 1.03, 0.004, 0.0010), (-rw * 0.74, rv * 0.72, 0.0038), (0, rv * 1.03, 0.0056), (rw * 0.74, rv * 0.78, 0.0054), (rw * 1.16, rv * 0.14, 0.0020)])
        mix(c, [0.085, 0.050, 0.045], front * lid)
        # Thick dark brows, cut off square at the inner end.
        brow = stroke(x, y, [(-0.028, 0.0700, 0.0074), (-0.012, 0.0690, 0.0090), (0.010, 0.0600, 0.0078), (0.034, 0.0450, 0.0030)] if fear else [(-0.031, 0.0520, 0.0084), (-0.014, 0.0555, 0.0098), (0.010, 0.0555, 0.0088), (0.040, 0.0410, 0.0028)])
        mix(c, [0.135, 0.082, 0.062], front * brow * (0.90 + 0.10 * np.sin(x * 1500 + y * 700)))
    if fear:
        m = np.hypot(w / 0.0245, (v - MOUTH_V + 0.002) / 0.0190)
        mix(c, [0.80, 0.40, 0.31], front * step(1.30, 1.10, m) * 0.8)
        mix(c, [0.20, 0.045, 0.05], front * step(1.05, 0.95, m))
        mix(c, [0.70, 0.27, 0.25], front * step(1.0, 0.9, m) * step(MOUTH_V - 0.010, MOUTH_V - 0.014, v))
        mix(c, [0.94, 0.90, 0.84], front * step(1.0, 0.9, m) * step(MOUTH_V + 0.0055, MOUTH_V + 0.0068, v) * (a < 0.016))
    else:
        y = v - smile(w)
        inside = step(MOUTH_W * 0.90, MOUTH_W * 0.55, a)
        # A closed smile, the upper lip dark as in the picture.
        lip = inside * step(-0.0010, 0.0006, y) * step(0.0072 * np.sqrt(np.clip(1 - (a / (MOUTH_W * 0.92)) ** 2, 0, 1)) + 0.0004, 0.0050 * np.sqrt(np.clip(1 - (a / (MOUTH_W * 0.92)) ** 2, 0, 1)), y + 0.0022 * np.exp(-((w / 0.005) ** 2)))
        mix(c, [0.46, 0.245, 0.195], front * lip * 0.85)
        mix(c, [0.88, 0.44, 0.33], front * inside * line(y, -0.0060, 0.0042) * 0.40)
        mix(c, [1.0, 0.76, 0.62], front * 0.25 * np.exp(-((w / 0.010) ** 2) - ((y + 0.0062) / 0.002) ** 2))
        mix(c, [0.20, 0.070, 0.055], front * step(MOUTH_W * 1.06, MOUTH_W * 0.94, a) * line(y, 0.0, [0.0026, 0.0042, 0.0062][lod]))
        mix(c, [0.62, 0.29, 0.19], front * 0.6 * np.exp(-(((a - MOUTH_W * 1.06) / 0.0024) ** 2) - ((v - MOUTH_V - 0.0055) / 0.0050) ** 2))
    return c


BROWNS = [np.array(c) for c in ([0.395, 0.205, 0.100], [0.155, 0.072, 0.036], [0.550, 0.315, 0.160], [0.760, 0.500, 0.280])]
PURPLES = [np.array(c) for c in ([0.345, 0.225, 0.440], [0.140, 0.080, 0.205], [0.440, 0.300, 0.540], [0.620, 0.460, 0.660])]


def strands(out, rows, dye, strand, light, dark):
    """`dye` 1 is purple."""
    q = np.zeros((len(rows), 3))
    pick = lambda k: BROWNS[k] + (PURPLES[k] - BROWNS[k]) * dye[:, None]
    for k, amount in ((0, np.ones(len(rows))), (2, step(-0.05, 0.60, strand + 0.8 * light)), (1, step(0.0, -0.60, strand) * 0.55), (3, step(0.55, 1.35, strand + light) * 0.85), (1, np.clip(dark, 0, 0.9))):
        q += (pick(k) - q) * amount[:, None]
    out[rows] = q


def hair_paint(h, local, kind):
    c = np.zeros((len(h), 3))
    rows = np.flatnonzero(kind == "lock")
    around, t, tint = local[rows, 0] % 1, local[rows, 1], local[rows, 0] // 2
    own = np.floor(local[rows, 0]) * 7.3
    # Fine strands run down the clump and gather in its point.
    bend = around + 0.045 * np.sin(t * 3.0 + 0.4)
    lane = np.column_stack([np.cos(bend * 2 * np.pi), np.sin(bend * 2 * np.pi), t * 0.18 + own])
    strand = 0.10 * np.sin(bend * 2 * np.pi * 19 + 6 * noise(lane, 3, 14)) + 0.16 * np.sin(bend * 2 * np.pi * 37 + 7 * noise(lane, 4, 15)) + 0.35 * noise(lane, 4, 12) + 0.45 * noise(lane, 14, 13)
    ridge = 0.5 + 0.5 * np.cos(around * 2 * np.pi)
    light = 1.0 * ridge**1.3 * np.exp(-(((t - 0.40) / 0.20) ** 2)) + 0.55 * step(0.72, 0.98, t)
    dark = 0.88 * step(0.62, 0.12, ridge) * step(1.0, 0.70, t) + 0.85 * step(0.34, 0.04, t)
    dye = np.where(tint == body.BROWN, 0.0, np.where(tint == body.PURPLE, 1.0, step(0.78, 0.60, t + 0.10 * strand)))
    strands(c, rows, dye, strand, light, dark)
    rows = np.flatnonzero(kind == "hair")
    p = h[rows]
    turn, k = np.arctan2(p[:, 2], p[:, 0] - body.HAIR_U), local[rows, 1]
    lane = np.column_stack([np.cos(turn), np.sin(turn), k * 0.3])
    strands(c, rows, step(0.232, 0.262, p[:, 1]), 0.4 * np.sin(turn * 60 + 3 * noise(lane, 4, 21)) + 0.6 * noise(lane, 8, 22), 0 * k, 0.22 - 0.14 * step(0.8, 0.95, np.cos(turn)) + 0.12 * step(0.10, 0.0, k))
    return np.clip(c, 0, 1)


def stitches(c, away, along, tint, half=0.0014, pitch=0.0095):
    c *= (1 - 0.30 * np.exp(-((away / (half * 2.6)) ** 2)))[:, None]
    mix(c, tint, step(half * 1.3, half * 0.7, np.abs(away)) * ((along % pitch) < pitch * 0.66) * 0.9)


def seam(c, away, half=0.0018, depth=0.5):
    """A groove with the light caught on its lower lip."""
    c *= (1 - depth * np.exp(-((away / half) ** 2)) + 0.18 * np.exp(-(((away - half * 2.2) / half) ** 2)))[:, None]


COTTON, CANVAS, DENIM = np.array([0.665, 0.585, 0.495]), np.array([0.575, 0.510, 0.430]), np.array([0.235, 0.325, 0.450])
SLATE, WEB_, KNIT = np.array([0.255, 0.215, 0.225]), np.array([0.178, 0.168, 0.165]), np.array([0.285, 0.240, 0.235])
COPPER = [0.760, 0.480, 0.250]


def weave(p, tint, amount=0.09, seed=0):
    lines = np.sin(p[:, 1] * 2 * np.pi / 0.0115 + 0.8 * noise(p, 60, 42)) * np.sin((p[:, 2] + 0.7 * p[:, 0]) * 2 * np.pi / 0.0115 + 0.8 * noise(p, 60, 41))
    return tint * (1 + 0.06 * noise(p, 9, 43 + seed) + 0.10 * noise(p, 95, 44 + seed) + 0.10 * noise(p, 170, 45 + seed) + amount * lines)[:, None]


def herring(p, tint, seed=0):
    """Coarse zigzag cloth of the school bag."""
    across = p[:, 2] + 0.8 * p[:, 0]
    zig = np.abs((across / 0.024) % 1 - 0.5) * 0.024
    return weave(p, tint, 0.0, seed) * (1 + 0.15 * np.sin((p[:, 1] + 1.1 * zig) * 2 * np.pi / 0.0125))[:, None]


def dress_paint(where, normal, kind, local):
    out = np.zeros((len(where), 3))
    p, u, v = where, local[:, 0], local[:, 1]
    pick = lambda part: np.flatnonzero(kind == part)
    rows = pick("shirt")
    q, y, turn = p[rows], v[rows], u[rows]
    c = weave(q, COTTON)
    c *= (1 + 9 * body.shirt_fold(turn, y))[:, None]
    seam(c, y - 0.5485, 0.0022, 0.42)
    stitches(c, y - 0.5440, turn * 0.125, [0.50, 0.40, 0.31])
    c[y < 0.506] *= 0.55
    # The seam of the sleeve on the shoulder, shade under the arm.
    c *= (1 - 0.25 * np.exp(-(((np.abs(q[:, 2]) - 0.118) / 0.014) ** 2)) * step(0.74, 0.68, y))[:, None]
    out[rows] = c
    rows = pick("collar")
    c = weave(p[rows], COTTON * 1.02) * (1 + 0.10 * np.sin(u[rows] * 0.058 / 0.0060 * 2 * np.pi))[:, None]
    c *= (1 - 0.40 * step(0.16, 0.0, v[rows]) - 0.45 * step(0.62, 0.95, v[rows]))[:, None]
    stitches(c, (v[rows] - 0.22) * 0.05, u[rows] * 0.058, [0.50, 0.40, 0.31])
    out[rows] = c
    rows = pick("sleeve")
    ring, around = np.interp(v[rows] * 7, [0, 4, 5, 6, 7], [0, 4.4, 6, 7, 8]), u[rows]
    c = weave(np.column_stack([0 * ring, ring * 0.022, around * 0.40]), COTTON, seed=3)
    c *= (1 - 0.24 * np.exp(-(((ring - 4.5) / 0.11) ** 2)) + 0.08 * np.exp(-(((ring - 5.4) / 0.4) ** 2)))[:, None]
    c *= (1 + 0.05 * np.sin(around * 2 * np.pi * 3 + ring) * (ring < 4))[:, None]
    seam(c, (ring - 1.55) * 0.030, 0.0020, 0.35)
    stitches(c, (ring - 4.0) * 0.022, around * 0.42, [0.50, 0.40, 0.31])
    c[ring > 6.7] *= 0.52
    out[rows] = c
    # ---- school bag: canvas above, denim pockets below
    rows = pick("bag")
    q, y, turn = p[rows], v[rows], u[rows]
    c = herring(q, CANVAS, 5)
    low = step(0.641, 0.637, y)
    c += (herring(q, DENIM, 7) * (1 + 0.45 * noise(q, 14, 71) + 0.5 * step(0.560, 0.630, y) * step(0.0, 0.3, noise(q, 20, 72)))[:, None] - c) * low[:, None]
    mix(c, CANVAS * 0.9, step(0.512, 0.505, y))
    seam(c, y - 0.5080, 0.0024, 0.5)
    arc = turn * 0.140
    seam(c, y - 0.6390, 0.0028, 0.6)
    stitches(c, y - 0.6300, arc, COPPER)
    # The front pocket's piped arch and the zip round the side.
    arch = np.hypot(q[:, 2] / 0.096, np.maximum(y - 0.655, 0) / 0.132) - 1
    seam(c, np.where((q[:, 0] < -0.22) & (y > 0.641), arch * 0.10, 1), 0.0030, 0.6)
    stitches(c, np.where((q[:, 0] < -0.22) & (y > 0.641), arch * 0.10 - 0.007, 1), y + q[:, 2], COPPER)
    # Piping along the arch and round the back panel.
    for piped in (np.where((q[:, 0] < -0.22) & (y > 0.641), arch * 0.10 + 0.0055, 1), np.where(y > 0.641, q[:, 0] + 0.105, 1)):
        c *= (1 - 0.45 * line(piped, 0.0042, 0.0022) - 0.45 * line(piped, -0.0042, 0.0022))[:, None]
        mix(c, [0.330, 0.290, 0.240], line(piped, 0, 0.0030) * 0.9)
    zipper = q[:, 0] + 0.205
    c *= (1 - 0.62 * step(0.0065, 0.0045, np.abs(zipper)) * (y > 0.55))[:, None]
    for off in (-0.011, 0.011):
        stitches(c, np.where(y > 0.55, zipper - off, 1), y, COPPER)
    # A blue yoke over the top.
    top = step(0.796, 0.801, y) * step(-0.215, -0.210, q[:, 0])
    c += (weave(q, DENIM * [1.7, 1.45, 1.2], 0.08, 9) - c) * top[:, None]
    seam(c, np.where(q[:, 0] > -0.21, y - 0.7985, 1), 0.0024, 0.5)
    c *= (1 - 0.35 * step(-0.090, -0.070, q[:, 0]))[:, None]
    out[rows] = c
    rows = pick("handle")
    c = weave(p[rows], np.array([0.540, 0.250, 0.560]), 0.05, 11)
    ends = np.abs(v[rows] - 0.5)
    c += (weave(p[rows], DENIM * [1.25, 1.25, 1.25], 0.05, 12) - c) * step(0.30, 0.32, ends)[:, None]
    seam(c, (ends - 0.31) * 0.10, 0.0020, 0.5)
    out[rows] = c
    # ---- webbing
    rows = pick("strap")
    q, across, along = p[rows], u[rows], v[rows] * 0.46
    twill = np.sin((along * 1.0 + np.abs(across) * 0.012) * 2 * np.pi / 0.0075)
    c = WEB_ * (1 + 0.22 * twill + 0.35 * noise(q, 120, 47))[:, None]
    stitches(c, (np.abs(across) - 0.76) * 0.026, along, COPPER)
    mix(c, [0.300, 0.290, 0.290], 0.45 * line(np.abs(across), 0.93, 0.05))
    c *= (1 - 0.40 * step(0.95, 1.0, np.abs(across)))[:, None]
    out[rows] = c
    rows = pick("patch")
    x, y = u[rows], v[rows]
    c = WEB_ * 1.15 * (1 + 0.40 * noise(p[rows], 120, 48))[:, None]
    edge = np.maximum(np.abs(x), np.abs(y))
    stitches(c, (edge - 0.72) * 0.030, (x + 1.3 * y) * 0.030, COPPER)
    for s in (-1, 1):
        stitches(c, np.where(edge < 0.70, (x - s * y) * 0.022, 1), y * 0.040, COPPER)
    mix(c, [0.310, 0.300, 0.300], 0.5 * line(edge, 0.93, 0.07))
    c *= (1 - 0.5 * step(1.0, 1.08, edge))[:, None]
    out[rows] = c
    # ---- cargo shorts
    for part in ("shorts", "seat", "pocket", "flap"):
        rows = pick(part)
        q = p[rows]
        flip = np.where((np.arctan2(q[:, 2] - 0.07, q[:, 0]) * 0.085 / 0.016) % 2 < 1, 1.0, -1.0)
        bone = np.sin((q[:, 1] + flip * (np.arctan2(q[:, 2] - 0.07, q[:, 0]) * 0.085)) * 2 * np.pi / 0.0095)
        c = SLATE * (1 + 0.13 * bone + 0.24 * noise(q, 110, 51) + 0.16 * noise(q, 14, 52))[:, None]
        if part == "shorts":
            turn, y = (u[rows] + np.pi) % (2 * np.pi) - np.pi, v[rows]
            seam(c, y - 0.3700, 0.0024, 0.6)
            stitches(c, y - 0.3655, turn * 0.085, COPPER)
            mix(c, [0.400, 0.320, 0.290], 0.35 * step(0.3490, 0.3440, y) * (0.6 + 1.2 * noise(q, 90, 53)))
            seam(c, (turn - np.radians(110)) * 0.085, 0.0022, 0.45)
            stitches(c, (turn - np.radians(110)) * 0.085 - 0.006, y, COPPER)
            c *= (1 + 0.10 * np.sin(y * 85 + 2.6 * np.sin(turn + 0.6)) * step(0.50, 0.44, y))[:, None]
            c[y < 0.20] = SLATE * 0.42
        elif part == "seat":
            seam(c, q[:, 2], 0.0022, 0.6)
            stitches(c, np.where((q[:, 0] > 0) & (q[:, 1] > 0.450), q[:, 2] + 0.022 - 0.9 * np.clip(0.475 - q[:, 1], 0, 1), 1), q[:, 1], COPPER)
        else:
            x, y = u[rows], v[rows]
            edge = np.maximum(np.abs(x), np.abs(y - 0.5) * 2 if part == "pocket" else 1 - 2 * y)
            c *= 1.10
            stitches(c, np.where(edge > 0.6, (edge - 0.76) * 0.05, 1), (x + y) * 0.055, COPPER)
            mix(c, [0.400, 0.335, 0.325], 0.40 * line(edge, 0.90, 0.045))
            c *= (1 - 0.55 * step(0.92, 1.0, edge))[:, None]
            if part == "pocket":
                seam(c, (x - 0.10) * 0.05, 0.0018, 0.4)
                stitches(c, (x - 0.10) * 0.05 - 0.004, y * 0.09, COPPER)
                away = np.maximum(np.abs(x + 0.25) / 0.42, np.maximum(np.abs(y - 0.42) / 0.25, (np.abs(x + 0.25) / 0.42 + np.abs(y - 0.42) / 0.25) / 1.45))
                patch = step(1.02, 0.97, away)
                c += (weave(q, np.array([0.400, 0.355, 0.215]), 0.10, 13) - c) * patch[:, None]
                c *= (1 - 0.45 * line(away, 1.03, 0.06))[:, None]
                mix(c, [0.560, 0.500, 0.300], 0.8 * line(away, 0.88, 0.04))
        out[rows] = c
    rows = pick("tights")
    q, turn, y = p[rows], (u[rows] + np.pi) % (2 * np.pi) - np.pi, v[rows]
    rib = np.sin(turn * 0.052 / 0.0052 * 2 * np.pi)
    c = KNIT * (1 + 0.13 * rib + 0.26 * noise(q, 120, 57) + 0.12 * noise(q, 14, 58))[:, None]
    seam(c, (turn - np.radians(62)) * 0.052, 0.0018, 0.4)
    c *= (1 - 0.45 * step(0.325, 0.342, y) - 0.30 * step(0.185, 0.165, y))[:, None]
    mix(c, [0.300, 0.255, 0.250], 0.30 * np.exp(-(((y - 0.300) / 0.022) ** 2)) * step(0.3, 1.0, np.cos(turn)))
    out[rows] = c
    return out


BONE, RUST = np.array([0.780, 0.700, 0.605]), np.array([0.630, 0.240, 0.115])


def shoe_paint(p, local, kind):
    c0, s0 = np.cos(body.YAW), np.sin(body.YAW)
    x, z = p[:, 0] - J["footR"][0], p[:, 2] - J["footR"][2] - 0.002
    a, w, y = x * c0 + z * s0, -x * s0 + z * c0, p[:, 1]
    grime = 0.20 * noise(p, 20, 31) + 0.14 * noise(p, 60, 32) + 0.10 * noise(p, 160, 33)
    c = BONE * (1 + grime)[:, None]
    rows = np.flatnonzero(kind == "upper")
    q, a_, y_, w_ = c[rows], a[rows], y[rows], w[rows]
    red = RUST * (1 + 1.2 * grime[rows] + 0.2 * noise(p[rows], 120, 36))[:, None]
    # Pieces of rust-red suede over pale leather: ankle collar, heel, eyelet stay, the wings before the toe.
    toe = a_ - (0.122 - 9.0 * w_**2)
    ankle = np.minimum(y_ - (0.117 + 0.10 * (0.02 - a_)), 0.166 - y_)
    heel = np.minimum(-0.034 - 0.35 * (y_ - 0.05) - a_, 0.126 - y_)
    stay = np.minimum(0.0345 - np.abs(np.abs(w_) - 0.046), np.minimum(a_ - 0.040, 0.118 - a_)) - 0.55 * np.maximum(0.092 - y_, 0) * (a_ < 0.082)
    wing = np.minimum(np.minimum(0.030 - np.abs(a_ - (0.100 - 0.35 * (y_ - 0.06))), 0.108 - y_), np.abs(w_) - 0.026)
    pieces = np.maximum.reduce([ankle, heel, stay, wing])
    on = step(-0.0008, 0.0010, pieces) * step(0.001, -0.001, toe)
    q += (red - q) * on[:, None]
    q *= (1 - 0.45 * np.exp(-((pieces / 0.0022) ** 2)) * step(0.004, -0.001, toe))[:, None]
    stitches(q, np.where(toe < -0.004, pieces - 0.0052, 1), a_ + y_, [0.860, 0.650, 0.480], 0.0012)
    seam(q, np.where(y_ > 0.052, toe, 1), 0.0026, 0.60)
    stitches(q, np.where(y_ > 0.052, toe - 0.0065, 1), w_, [0.560, 0.400, 0.290], 0.0012)
    # Air holes in the toe cap.
    for da, dw in ((0.140, 0), (0.140, 0.012), (0.140, -0.012), (0.149, 0.006), (0.149, -0.006), (0.149, 0.018), (0.149, -0.018), (0.131, 0.006), (0.131, -0.006), (0.158, 0), (0.158, 0.012), (0.158, -0.012)):
        mix(q, [0.170, 0.110, 0.085], 0.9 * (y_ > 0.085) * step(1.3, 0.7, np.hypot(a_ - da, w_ - dw) / 0.0022))
    mix(q, [0.440, 0.330, 0.245], 0.55 * step(0.074, 0.050, y_) + 0.28 * step(0.12, 0.30, noise(p[rows], 34, 37)) + 0.40 * step(0.18, 0.30, noise(p[rows] * [1, 2.6, 1], 95, 35)))
    # Rivet on the strap, padded pale lip, dark inside.
    mix(q, [0.720, 0.690, 0.650], step(1.15, 0.85, np.hypot(a_ - 0.030, y_ - 0.150) / 0.0056) * (np.abs(w_) > 0.03))
    top = local[rows, 1]
    mix(q, BONE * 0.98, step(0.745, 0.765, top))
    mix(q, [0.110, 0.085, 0.080], step(0.89, 0.93, top))
    c[rows] = q
    rows = np.flatnonzero(kind == "sole")
    q, y_, round_ = c[rows] * 1.02, y[rows], local[rows, 0] * 0.115
    seam(q, y_ - 0.0345, 0.0018, 0.45)
    tread = step(0.0150, 0.0120, y_)
    mix(q, [0.400, 0.315, 0.240], tread * 0.80)
    mix(q, [0.170, 0.125, 0.100], tread * step(0.25, 0.75, np.sin(round_ / 0.020 * 2 * np.pi)) * 0.85)
    seam(q, y_ - 0.0145, 0.0016, 0.55)
    mix(q, [0.500, 0.390, 0.290], 0.55 * step(0.08, 0.30, noise(p[rows], 40, 38)))
    # The walking side: bars across, a rim round them.
    under, a_, w_ = y_ < 0.0015, a[rows], w[rows]
    bars = step(-0.2, 0.3, np.sin((a_ + 0.35 * np.abs(w_)) * 2 * np.pi / 0.024)) * step(0.052, 0.049, np.abs(w_))
    q[under] = (np.array([0.300, 0.235, 0.185]) * (1 + grime[rows])[:, None] * (1 - 0.55 * bars)[:, None])[under]
    stitches(q, np.where(local[rows, 1] > 0.80, (local[rows, 1] - 0.93) * 0.06, 1), round_, [0.480, 0.360, 0.270], 0.0016)
    c[rows] = q
    rows = np.flatnonzero(kind == "lace")
    c[rows] = np.array([0.700, 0.625, 0.535]) * (1 + 0.16 * np.sin(local[rows, 1] * 60 + local[rows, 0] * 2 * np.pi) + 0.3 * noise(p[rows], 120, 39))[:, None]
    rows = np.flatnonzero(kind == "tongue")
    q = weave(p[rows], np.array([0.350, 0.310, 0.330]), 0.10, 15)
    seam(q, (local[rows, 1] - 0.80) * 0.07, 0.0020, 0.5)
    mix(q, [0.560, 0.500, 0.450], 0.6 * step(0.90, 0.97, local[rows, 1]))
    c[rows] = q
    return c


# What the bench's midday light shows for each paint value.
SHOWN = [0.10, 0.13, 0.18, 0.24, 0.34, 0.42, 0.52, 0.62, 0.78, 1.0]
PAINT = [0.03, 0.07, 0.14, 0.22, 0.34, 0.43, 0.54, 0.65, 0.81, 1.0]


def from_picture(b, face, bary, kind, out):
    """Lay the picture over the drawn cloth where it shows it."""
    target = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(np.float32) / 255
    view = Projector(b, target)
    pale = cloth_only(target)
    folds = np.repeat(relief(target, pale, 1.6, 42.0)[:, :, None], 3, 2)
    whole = np.ones(target.shape[:2], np.float32)
    grain = np.repeat(relief(target, whole, 1.2, 26.0)[:, :, None], 3, 2)
    for parts, picks, sides, sheet, most in (
        (("shirt",), ("shirt",), (0,), folds, 0.60),
        (("sleeve",), ("sleeve",), (1, -1), folds, 0.35),
        (("shorts", "pocket", "flap"), ("shorts", "pocket", "flap"), (1, -1), grain, 0.55),
        (("bag",), ("bag",), (1,), grain, 0.45),
    ):
        rows = np.flatnonzero(np.isin(kind, picks))
        view.target = sheet
        total, trust = np.zeros((len(rows), 3)), np.zeros(len(rows))
        for side in sides:
            c, k = view.look(face[rows], bary[rows], parts, side, side < 0)
            take = k * (1 - trust)
            total, trust = total + c * take[:, None], trust + take
        out[rows] *= np.exp(np.clip(total * most, -0.55, 0.28))
    # The trainers take the picture's own colours.
    view.target = target
    rows = np.flatnonzero(np.isin(kind, ("upper", "sole")))
    parts = ("upper", "sole", "tongue", "lace")
    total, trust = np.zeros((len(rows), 3)), np.zeros(len(rows))
    for side in (-1, 1):
        c, k = view.look(face[rows], bary[rows], parts, side, side < 0)
        take = k * (1 - trust) * SHOES
        total, trust = total + c * take[:, None], trust + take
    out[rows] = out[rows] * (1 - trust)[:, None] + total


SHOES = 0.0


def near_tier(b, uv):
    used, face, bary = texels(b, uv, SIZE[0])
    at = lambda values: (values[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal, local = at(b.v), unit(at(normals(b.v, b.f))), at(b.local)
    kind = b.part[b.f[face][:, 0]]
    # Angles wrap once round: finish the seam face on its own side.
    tri = b.local[b.f[face]][:, :, 0]
    for parts, whole in ((("lock", "sleeve", "lace", "finger", "thumb", "handle", "tongue"), 1.0), (("shorts", "seat", "tights", "hair", "ear", "sole", "upper", "shirt", "collar"), 2 * np.pi)):
        wrap = np.isin(kind, parts) & (np.ptp(tri, axis=1) > whole / 2)
        lift = tri + whole * (tri < tri.max(1, keepdims=True) - whole / 2)
        local[wrap, 0] = (lift[wrap] * bary[wrap]).sum(1)
    out = dress_paint(where, normal, kind, local)
    h = to_head(where)
    hairy = np.isin(kind, HAIR)
    out[hairy] = hair_paint(h[hairy], local[hairy], kind[hairy])
    shoe = np.isin(kind, ("sole", "upper", "lace", "tongue"))
    out[shoe] = shoe_paint(where[shoe], local[shoe], kind[shoe])
    from_picture(b, face, bary, kind, out)
    for part in ("plug", "wound"):
        rows = np.flatnonzero(kind == part)
        p = where[rows]
        far = np.hypot(local[rows, 0], local[rows, 1]) if part == "wound" else np.hypot(p[:, 0] - 0.007, p[:, 2]) / 0.040
        c = np.tile([0.50, 0.05, 0.055], (len(p), 1)) * (0.9 + 1.0 * noise(p, 38, 111))[:, None]
        mix(c, [0.80, 0.70, 0.55], step(0.42, 0.34, far))
        mix(c, [0.16, 0.012, 0.016], step(0.17, 0.12, far))
        mix(c, [0.30, 0.025, 0.030], step(0.80, 0.95, far))
        if part == "wound":
            # On the healthy child the edge is what it lies on: a raised arm may show it.
            c += (out[beside(where, kind, rows)] - c) * step(0.60, 0.66, far)[:, None]
        out[rows] = c
    # Bare skin.
    for part in ("neck", "ear", "arm", "finger", "thumb"):
        rows = np.flatnonzero(kind == part)
        p = where[rows]
        warm = 0.18
        if part == "ear":
            warm = 0.35 * step(0.50, 0.80, local[rows, 1]) + 0.10
        if part == "neck":
            warm = 0.30 + 0.35 * step(0.835, 0.870, p[:, 1])
        if part == "arm":
            warm = 0.14 + 0.18 * np.exp(-((np.linalg.norm(p - J["foreArmR"], axis=1) / 0.040) ** 2)) + 0.10 * step(0.58, 0.53, p[:, 1])
        c = flesh(p, warm)
        if part == "arm":
            q = (p - body.WRIST) / body.HAND
            t, a = q @ body.HAND_D, q @ body.HAND_T
            palm = (normal[rows] @ body.HAND_B < -0.2) * step(0.0, 0.01, t)
            mix(c, [0.82, 0.40, 0.29], palm * 0.45 * np.maximum(np.exp(-(((t - 0.034) / 0.024) ** 2) - ((a - 0.030) / 0.018) ** 2), np.exp(-(((t - 0.088) / 0.012) ** 2))))
            mix(c, [0.56, 0.27, 0.18], palm * 0.6 * np.maximum(line(np.hypot((t - 0.020) / 0.050, (a - 0.040) / 0.040), 1.0, 0.055) * (t > 0.015), line(t - 0.074 - 0.25 * a, 0, 0.0020) * (a < 0.028)))
            knuckle = (normal[rows] @ body.HAND_B > 0.2) * np.exp(-(((t - 0.076) / 0.010) ** 2))
            mix(c, [0.84, 0.42, 0.29], knuckle * 0.30 * (0.5 + 0.5 * np.cos((a - 0.013) * 2 * np.pi / 0.0265)))
        if part == "ear":
            q, v = h[rows] - body.EAR, local[rows, 1]
            mix(c, [0.58, 0.26, 0.17], 0.85 * step(0.58, 0.80, v) * np.exp(-((q[:, 1] + 0.010) / 0.014) ** 2 - ((q[:, 0] - 0.007) / 0.010) ** 2))
            fold = np.hypot((q[:, 1] - 0.002) / 0.024, (q[:, 0] + 0.002) / 0.018)
            mix(c, [0.94, 0.62, 0.46], 0.75 * line(fold, 0.80, 0.16) * step(0.50, 0.62, v) * step(0.012, -0.004, q[:, 0] - 0.4 * q[:, 1]))
            mix(c, [0.60, 0.27, 0.17], 0.60 * line(fold, 1.12, 0.12) * step(0.45, 0.6, v))
            mix(c, [0.98, 0.72, 0.55], 0.40 * line(v, 0.36, 0.13))
        if part in ("finger", "thumb"):
            t, up = local[rows, 1], normal[rows] @ body.HAND_B
            mix(c, [0.86, 0.43, 0.31], 0.30 * step(0.55, 0.95, t) + 0.18 * np.exp(-(((t - 0.5) / 0.08) ** 2)))
            mix(c, [0.64, 0.34, 0.23], 0.20 * line(t, 0.50, 0.015) * (up > 0.1))
            tip = np.hypot((t - 0.84) / 0.15, np.arccos(np.clip(up, -1, 1)) / 0.80)
            nail = step(1.05, 0.92, tip)
            mix(c, [0.66, 0.34, 0.24], 0.55 * line(tip, 1.13, 0.15))
            mix(c, [0.94, 0.70, 0.57], nail)
            mix(c, [0.66, 0.33, 0.22], 0.55 * step(0.45, 0.95, np.abs(normal[rows] @ body.HAND_T)) * (part == "finger"))
        out[rows] = c
    rows = np.flatnonzero(kind == "face")
    fear = out.copy()
    out[rows], fear[rows] = face_paint(h[rows], False, 0), face_paint(h[rows], True, 0)
    light = np.minimum(0.46 + 0.62 * sky(apart(b.v, b.part), b.f, apart(where, kind), normal) ** 0.8, 1.05)
    light = 1 - (1 - light) * np.where(np.isin(kind, SKIN), 0.60, 0.80)
    light[np.isin(kind, ("plug", "wound", "lock"))] = 1.0
    for part, least in (("finger", 0.90), ("thumb", 0.90), ("face", 0.74), ("hair", 0.80), ("lace", 0.90)):
        light[kind == part] = np.maximum(light[kind == part], least)
    tone = lambda c: grade(np.clip(c * light[:, None] ** np.array([0.85, 1.05, 1.15]), 0, 1))
    # Linings stay out of the far tiers, which would smear them over the outside.
    v = local[:, 1]
    inner = ((kind == "sleeve") & ((v > 0.80) | (v < 0.12))) | ((kind == "shorts") & (v < 0.338)) | ((kind == "shirt") & (v < 0.507)) | ((kind == "upper") & (v > 0.86)) | ((kind == "tights") & (v > 0.342))
    return used, where, normal, kind, tone(out), tone(fear), np.where(inner, "none", kind), local


def beside(where, kind, rows):
    """For each texel the nearest one of cloth or skin."""
    host = np.flatnonzero(np.isin(kind, ("shirt", "shorts", "tights", "arm")))
    return host[cKDTree(where[host]).query(where[rows])[1]]


def apart(p, kind):
    """Arms held off the trunk for the shading."""
    limb = np.isin(kind, ("sleeve", "arm", "finger", "thumb"))
    return p + np.column_stack([0 * limb, 0 * limb, np.sign(p[:, 2]) * limb * 0.10])


def grade(c):
    """Paint that comes out as the picture once the game's light is on it."""
    return np.interp(c, SHOWN, PAINT)


FAMILY = {"finger": "arm", "thumb": "arm", "lock": "hair", "sole": "upper", "lace": "upper", "tongue": "upper", "collar": "shirt", "patch": "strap", "seat": "shorts", "pocket": "shorts", "flap": "shorts", "handle": "none", "plug": "none", "wound": "none"}
SHARED = ("ear", "sleeve", "arm", "finger", "thumb", "shorts", "pocket", "flap", "tights", "sole", "upper", "lace", "tongue", "bag", "strap", "patch")


def far_tier(b, uv, near):
    used, face, bary = texels(b, uv, SIZE[b.lod])
    at = lambda v: (v[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal = at(b.v), unit(at(normals(b.v, b.f)))
    kind = b.part[b.f[face][:, 0]]
    _, p, n, _, colour, _, k, _ = near
    twin = np.isin(k, SHARED)
    p, n, k, colour = np.vstack([p, p[twin] * [1, 1, -1]]), np.vstack([n, n[twin] * [1, 1, -1]]), np.concatenate([k, k[twin]]), np.vstack([colour, colour[twin]])
    family = lambda a: np.array([FAMILY.get(x, x) for x in a])
    fk, fn = family(kind), family(k)
    out = np.zeros((len(where), 3))
    for part in np.unique(fk):
        mine, his = fk == part, np.flatnonzero(fn == part)
        if part == "hair":
            continue
        his = his[:: max(1, len(his) // 150000)]
        _, i = cKDTree(np.c_[p[his], n[his] * 0.08]).query(np.c_[where[mine], normal[mine] * 0.08], k=8 if b.lod == 1 else 24)
        out[mine] = colour[his][i].mean(1)
    if b.lod == 2:
        # The straps are painted on the shirt.
        q = np.flatnonzero(np.isin(kind, ("shirt", "sleeve")))
        z, x, y = np.abs(where[q, 2]), where[q, 0], where[q, 1]
        mine = (np.abs(z - 0.079 - 0.10 * np.maximum(0.70 - y, 0)) < 0.024) & (x > 0.0) & (y > 0.57)
        out[q[mine]] = grade(WEB_ * 1.1)
    # Clumps that are no longer modelled: bands swept back, purple over brown.
    mine = np.isin(kind, HAIR)
    q = to_head(where[mine])
    t, y = np.arctan2(q[:, 2], q[:, 0] - body.HAIR_U), q[:, 1]
    row = y / 0.060 + 0.35 * np.sin(t * 7)
    tone_ = 0.32 + 0.30 * np.cos(t * 9 + np.floor(row) * 2.1 + 1.1 * np.sin(y * 34)) + 0.34 * (row % 1)
    dye = step(0.186, 0.204, y + 0.010 * np.sin(t * 9))
    c = BROWNS[0] + (PURPLES[0] - BROWNS[0]) * dye[:, None]
    for k_, amount in ((1, step(0.42, 0.10, tone_) * 0.8), (2, step(0.45, 0.95, tone_))):
        c += (BROWNS[k_] + (PURPLES[k_] - BROWNS[k_]) * dye[:, None] - c) * amount[:, None]
    out[mine] = grade(c)
    ear = kind == "ear"
    out[ear] = grade(flesh(where[ear], 0.40) * 0.94)
    rows = kind == "face"
    h = to_head(where[rows])
    fear = out.copy()
    out[rows], fear[rows] = grade(face_paint(h, False, b.lod)), grade(face_paint(h, True, b.lod))
    return used, where, normal, kind, out, fear, kind, np.zeros((len(where), 2))


# ---------------------------------------------------------------- maps
def turned(colour, where, kind, local):
    """The infected panel of the residents, in their scan space: skin rots, hair and cloth stay his."""
    xyz = where / TALL
    head = np.isin(kind, ("face", "ear", *HAIR))
    neck = J["head"][1] / TALL
    h = to_head(where[head]) / TALL
    xyz[head] = np.column_stack([h[:, 0], h[:, 1] + neck, h[:, 2]])
    config = {"face_band": (neck + CHIN, neck + CHIN + BAND), "snarl": 0.17}
    bare = np.isin(kind, SKIN)
    sick, eyes = infected(colour[None] * 255.0, xyz.T[:, None], config, 23, bare[None])
    sick, eyes = sick[0] / 255.0, eyes[0]
    # What runs down from the chin stays soft on the short neck.
    neck_ = kind == "neck"
    sick[neck_] = sick[neck_].mean(0) + (sick[neck_] - sick[neck_].mean(0)) * 0.25
    # The game draws the lit slit itself: outside it the painted glow would show as a second eye.
    outer = eyes & (np.abs(to_head(where)[:, 1] - EYE_V) > 0.010)
    sick[outer & (kind == "face")] = np.array([29, 12, 23]) / 255.0
    eyes &= ~outer
    # Only his skin and shirt carry the turned marks; what hangs in front of them stays whole.
    over = np.isin(kind, (*HAIR, "plug", "wound", "strap", "patch", "bag", "handle", "shorts", "seat", "pocket", "flap", "tights"))
    sick[over] = colour[over] * [0.88, 0.84, 0.79]
    far = np.hypot(local[:, 0], local[:, 1])
    sick[(kind == "wound") & (far > 0.58) & (far < 1.02)] = [0.36, 0.030, 0.035]
    # Torn cloth round a lost arm or leg.
    torn = np.flatnonzero((kind == "wound") & (far >= 1.02))
    if len(torn):
        sick[torn] = sick[beside(where, kind, torn)]
    return sick, eyes & (kind == "face")


# The living and the turned face sit in this band over the neck joint, as shares of TALL (faceBands.json).
CHIN, BAND = 0.0067, 0.1822


def tiers(path, lod, used, where, kind, calm, fear, local):
    size = used.shape[0]
    bare = np.isin(kind, SKIN)
    # Hair and cloth are painted, like his skin: no tint of the crowd may change them.
    label = np.where(bare, 122, 126)
    sick, eyes = turned(calm, where, kind, local)
    rot = np.where(eyes, 255, np.where(bare, 82, 126))
    maps = [spread(np.column_stack([c, a / 255.0]), used) for c, a in ((calm, label), (fear, label), (sick, rot))]
    full = np.concatenate([maps[0][:, :, :3], maps[1][:, :, :3]], 1)
    Image.fromarray(np.rint(np.clip(full, 0, 1) * 255).astype(np.uint8)).save(path, quality=86, method=6)

    def small(m, w, h):
        # Average in linear light; labels are names and never blend.
        rgb = cv2.resize((np.clip(m[:, :, :3], 0, 1) ** 2.2).astype(np.float32), (w, h), interpolation=cv2.INTER_AREA) ** (1 / 2.2)
        a = m[:, :, 3][(np.arange(h) * size // h + size // h // 2)][:, (np.arange(w) * size // w + size // w // 2)]
        return np.dstack([rgb, a])

    for tier, (w, h) in (("mid", MID[lod]), ("low", LOW[lod])):
        a, b, c = (small(m, w, h) for m in maps)
        sheet = np.vstack([np.hstack([a, b]), np.hstack([c, c])])
        Image.fromarray(np.rint(sheet * 255).astype(np.uint8), "RGBA").save(path.with_suffix(f".{tier}.webp"), quality=QUALITY[tier], method=6)


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    near = None
    for lod in range(3):
        b = body.sculpt(lod)
        uv = unwrap(b, SIZE[lod])
        done = near_tier(b, uv) if lod == 0 else far_tier(b, uv, near)
        near = near or done
        used, where, _, kind, calm, fear, _, local = done
        path = WEB / f"skin.civilian-kid.lod{lod}.webp"
        tiers(path, lod, used, where, kind, calm, fear, local)
        flat = [(i, body.NAMES.index(n), w) for i, row in enumerate(b.w) for n, w in row]
        # Blender's texture origin is bottom left; the calm face takes the left half.
        up = uv * [0.5, -1] + [0, 1]
        np.savez(CACHE / f"civilian-kid.lod{lod}.npz", v=b.v, f=b.f, uv=up.reshape(-1, 2), w=np.array(flat), role=b.role, n=b.n)
        print(lod, len(b.f), "triangles", f"{used.mean():.2f} of the map used", [path.with_suffix(s).stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")


if __name__ == "__main__":
    main()
