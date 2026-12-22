"""Unwrap and paint the young man of sculpt.py, then hand the three tiers to build.py.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.civilian-adult-m/paint.py

The folds of polo, sleeves and jeans are read off the target picture (paint/target.webp) in the figure bench's
idle pose (paint/pose.npz: camera and bones) and mirrored to what it never shows; weave, seams, stitching and
everything else are drawn from their place on the body. Each map holds the calm and the frightened face side by
side; the tiers the game draws add the turned body below, with region labels in alpha (CivilianMaterial.ts).
"""

from pathlib import Path
import sys

import cv2
import numpy as np
import xatlas
from numba import njit
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [str(HERE), str(ROOT / "tools/assets"), str(ROOT / "tools/blender/figures")]
import sculpt as body
from resident_panels import infected
from sculpt import EYE_RV, EYE_RW, EYE_V, EYE_W, J, MOUTH_W, smile, step, to_head, unit

CACHE = ROOT / ".cache/assets/figures"
WEB = ROOT / "public/assets/models/skinned"
SIZE = [1536, 384, 192]
# One face panel of the drawn tiers: width, height.
MID, LOW = [(640, 432), (256, 128), (128, 64)], [(384, 192), (128, 64), (64, 32)]
QUALITY = {"mid": 72, "low": 78}
W, H = 927, 1696
LUMA = np.array([0.3, 0.59, 0.11])
SKIN = ("face", "ear", "neck", "arm", "finger")
HAIR = ("hair", "lock")
CLOTH = ("shirt", "sleeve", "collar", "placket", "pocket")
# Size of the head for the living-face shader, as in build.py.
TALL = 1.40
FLESH = np.array([0.885, 0.616, 0.474])


@njit
def raster(tri, w, h):
    """Nearest face and its weights per pixel. tri: x, y, depth (larger is closer)."""
    face, depth, bary = np.full((h, w), -1, np.int32), np.full((h, w), -1e9), np.zeros((h, w, 3))
    for i in range(len(tri)):
        a, b, c = tri[i]
        det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(det) < 1e-9:
            continue
        for y in range(max(0, int(min(a[1], b[1], c[1]) - 1)), min(h, int(max(a[1], b[1], c[1])) + 2)):
            for x in range(max(0, int(min(a[0], b[0], c[0]) - 1)), min(w, int(max(a[0], b[0], c[0])) + 2)):
                px, py = x + 0.5, y + 0.5
                s = ((px - a[0]) * (c[1] - a[1]) - (py - a[1]) * (c[0] - a[0])) / det
                t = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / det
                if min(s, t, 1 - s - t) < -1e-6:
                    continue
                z = (1 - s - t) * a[2] + s * b[2] + t * c[2]
                if z > depth[y, x]:
                    depth[y, x], face[y, x] = z, i
                    bary[y, x, 0], bary[y, x, 1], bary[y, x, 2] = 1 - s - t, s, t
    return face, depth, bary


def normals(v, f):
    n = np.zeros_like(v)
    c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3):
        np.add.at(n, f[:, k], c)
    return unit(n)


def sample(image, x, y):
    return np.stack([map_coordinates(image[:, :, i], [y, x], order=1, mode="nearest") for i in range(3)], 1)


def noise(p, freq, seed):
    grid = np.random.default_rng(seed).random((32, 32, 32))
    return map_coordinates(grid, ((p * freq) % 32).T, order=1, mode="grid-wrap") - 0.5


def mix(c, tint, amount):
    c += (np.asarray(tint, float) - c) * np.clip(amount, 0, 1)[:, None]


def line(x, at, half):
    return np.exp(-(((x - at) / half) ** 4))


def stroke(x, y, points):
    """Coverage of a tapering brush line through (x, y, half width)."""
    out = np.zeros(len(x))
    p = body.spline(np.array(points, float), len(points) * 8)
    for a, b in zip(p, p[1:]):
        d = b[:2] - a[:2]
        t = np.clip(((x - a[0]) * d[0] + (y - a[1]) * d[1]) / max(d @ d, 1e-12), 0, 1)
        away = np.hypot(x - a[0] - d[0] * t, y - a[1] - d[1] * t)
        out = np.maximum(out, step(1.25, 0.75, away / (a[2] + (b[2] - a[2]) * t)))
    return out


# ---------------------------------------------------------------- the picture
_pose = {}


def picture(points, weights):
    """Rest points on the picture's pixels: posed place, and pixel with nearness."""
    if not _pose:
        d = np.load(HERE / "paint/pose.npz")
        _pose.update(bones=dict(zip(d["names"], d["bones"])), m=d["proj"] @ d["view"], eye=d["eye"])
    v = np.c_[points, np.ones(len(points))]
    posed = np.zeros((len(v), 3))
    for name in {n for row in weights for n, _ in row}:
        k = np.array([dict(row).get(name, 0.0) for row in weights])
        posed += k[:, None] * (v @ _pose["bones"][name].T)[:, :3]
    c = np.c_[posed, np.ones(len(posed))] @ _pose["m"].T
    c = c[:, :3] / c[:, 3:]
    zoom, left, top = body.PICTURE
    return posed, np.column_stack([((c[:, 0] + 1) / 2 * 784 - left) * zoom, ((1 - c[:, 1]) / 2 * 1049 - top) * zoom, -c[:, 2]])


def folds():
    """Light and shade of the cloth in the picture, without its seams, pocket and buttons: 0 in the middle."""
    target = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(np.float32) / 255
    grey = target @ LUMA
    out = []
    for shape, holes in ((
        # polo and sleeves
        [[(170, 625), (262, 530), (350, 520), (440, 645), (520, 640), (580, 630), (590, 520), (640, 530), (695, 650), (610, 720), (612, 900), (612, 925), (325, 925), (318, 830), (285, 740), (255, 735)]],
        [[(498, 600), (545, 600), (548, 762), (498, 762)], [(552, 655), (622, 655), (622, 765), (552, 765)], [(430, 560), (500, 560), (500, 625), (447, 650)], [(330, 600), (350, 600), (350, 700), (325, 720)]],
    ), (
        [[(338, 1000), (615, 1000), (618, 1130), (608, 1285), (490, 1300), (482, 1160), (470, 1318), (345, 1322), (352, 1180)]],
        [[(470, 1035), (500, 1035), (500, 1310), (474, 1310)], [(335, 985), (400, 985), (395, 1030), (335, 1030)], [(480, 980), (550, 980), (545, 1040), (480, 1040)]],
    )):
        m = np.zeros((H, W), np.uint8)
        for q in shape:
            cv2.fillPoly(m, [np.array(q)], 1)
        for q in holes:
            cv2.fillPoly(m, [np.array(q)], 0)
        m = m.astype(np.float32)
        smooth = lambda k: cv2.GaussianBlur(grey * m, (0, 0), k) / np.maximum(cv2.GaussianBlur(m, (0, 0), k), 1e-3)
        out.append((np.log(np.maximum(smooth(4.0), 0.02) / np.maximum(smooth(45.0), 0.02)) * np.clip(cv2.GaussianBlur(m, (0, 0), 5) * 2 - 0.6, 0, 1), m))
    return out


def shade(sheet, p, n, weights, shift=0.0):
    """The picture's folds on these places; what faces away from it takes the folds of its mirror image."""
    look = lambda q: map_coordinates(sheet, [q[:, 1] - 0.5, q[:, 0] - 0.5 + shift], order=1, mode="constant")
    total, sum_ = np.zeros(len(p)), np.zeros(len(p))
    for flip, most in (([1, 1, 1], 1.0), ([1, 1, -1], 0.75)):
        q = p * flip
        s = picture(q, weights(q))[1]
        w = most * step(0.05, 0.35, (n * flip * unit(_pose["eye"] - q)).sum(1))
        total, sum_ = total + look(s) * w * (1 - sum_ * 0.9), sum_ + w * (1 - sum_)
    # Its rim light and black creases would burn in.
    return np.clip(total, -0.38, 0.16)


# ---------------------------------------------------------------- unwrap
GAIN = {"face": 2.4, "ear": 1.1, "neck": 0.5, "hair": 0.42, "lock": 0.86, "shirt": 1.2, "collar": 1.25, "placket": 1.5, "pocket": 1.5, "button": 1.6, "tee": 0.45, "plug": 0.5, "sleeve": 0.95, "arm": 0.6, "finger": 0.9, "strap": 1.1, "watch": 1.3, "leg": 0.95, "seat": 0.8, "cuff": 0.8, "sock": 0.3, "sole": 0.85, "upper": 1.6, "tongue": 1.1, "lace": 0.75}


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
        flat[rows] = np.column_stack([move["face"] + np.where(np.abs(q[:, 0]) < 1.4, q[:, 0], np.sign(q[:, 0]) * (1.4 + (np.abs(q[:, 0]) - 1.4) * 0.35)) * 0.150 * GAIN["face"], q[:, 1] * GAIN["face"], 0 * q[:, 0]])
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


def sky(v, f, where, facing, views=48, size=520):
    """Share of the sky each texel sees."""
    k = np.arange(views) + 0.5
    up, turn = 1 - 1.5 * k / views, np.pi * (1 + 5**0.5) * k
    seen, total = np.zeros(len(where)), np.zeros(len(where))
    mid, scale = v.mean(0), size * 0.9 / np.ptp(v, axis=0).max()
    for h, a in zip(up, turn):
        d = np.array([np.cos(a) * np.sqrt(1 - h * h), h, np.sin(a) * np.sqrt(1 - h * h)])
        r = unit(np.cross([0, 1, 0], d))
        frame = np.stack([r, np.cross(d, r), d])
        place = lambda p: (p - mid) @ frame.T * scale + [size / 2, size / 2, 0]
        _, depth, _ = raster(place(v)[f], size, size)
        at = place(where + facing * 0.004)
        weight = np.clip(facing @ d, 0, 1)
        seen += weight * (map_coordinates(depth, [at[:, 1] - 0.5, at[:, 0] - 0.5], order=0) - at[:, 2] < 2.0)
        total += weight
    return seen / np.maximum(total, 1e-6)


# ---------------------------------------------------------------- brushes
def flesh(p, warm=0.0):
    c = np.tile(FLESH, (len(p), 1)) * (1 + 0.05 * noise(p, 22, 1) + 0.04 * noise(p, 70, 2))[:, None]
    mix(c, [0.80, 0.42, 0.30], np.broadcast_to(warm, len(p)))
    return c


def face_paint(h, fear, lod):
    """The living face in head-frame metres."""
    v, w = h[:, 1], h[:, 2]
    a = np.abs(w)
    front = step(0.03, 0.08, h[:, 0])
    big = [1.0, 1.10, 1.22][lod]
    c = flesh(h)
    mix(c, [0.84, 0.40, 0.28], front * 0.36 * np.exp(-(((a - 0.072) / 0.028) ** 2) - ((v - 0.070) / 0.022) ** 2))
    mix(c, [0.70, 0.43, 0.29], 0.35 * step(0.020, -0.004, v))
    mix(c, [0.88, 0.46, 0.33], front * 0.6 * np.exp(-((a / 0.018) ** 4) - ((v - 0.090) / 0.014) ** 4))
    mix(c, [0.97, 0.74, 0.57], front * 0.6 * np.exp(-(((w - 0.004) / 0.006) ** 2) - ((v - 0.097) / 0.0045) ** 2))
    mix(c, [0.58, 0.28, 0.19], front * 0.55 * np.exp(-(((a - 0.007) / 0.0035) ** 2) - ((v - 0.0785) / 0.002) ** 2))
    for side in (-1, 1):
        x = (w * side - EYE_W)  # away from the nose
        y = v - EYE_V
        tall = 1.05 if fear else 1.0
        rw, rv = EYE_RW * 0.95 * big, EYE_RV * 1.03 * big * tall
        # An egg standing upright.
        e = np.hypot(x / rw, (y - x * 0.02) / (rv * np.where(y > 0, 1.0, 0.95)))
        mix(c, [0.62, 0.34, 0.22], front * 0.40 * step(1.32, 1.05, e))
        mix(c, [0.20, 0.105, 0.075], front * step(1.085, 1.04, e))
        white = front * step(1.03, 0.97, e)
        mix(c, [0.93, 0.91, 0.88], white)
        mix(c, [0.62, 0.60, 0.62], white * 0.65 * step(0.45, 0.95, y / rv))
        # Eyes look a little to his left, as in the picture; both sides alike so no squint.
        ix, iy = w + 0.0050 - side * (EYE_W - 0.004), y + 0.001
        # Tall irises.
        rx, ry = (0.0160, 0.0225) if fear else (0.0212, 0.0290)
        r = np.hypot(ix / (rx * big), iy / (ry * big))
        iris = white * step(1.04, 0.97, r)
        ray = np.arctan2(iy, ix)
        mix(c, [0.075, 0.055, 0.050], iris)
        inner = np.tile([0.30, 0.170, 0.085], (len(h), 1)) * (1 + 0.25 * np.sin(ray * 23) + 0.15 * np.sin(ray * 41 + 1))[:, None]
        k = iris * step(0.95, 0.82, r)
        c += (np.clip(inner, 0, 1) - c) * k[:, None]
        mix(c, [0.72, 0.43, 0.19], k * step(0.10, 0.75, -iy / (ry * big)) * step(0.40, 0.62, r) * (0.65 + 0.35 * np.sin(ray * 23)))
        mix(c, [0.055, 0.060, 0.080], k * 0.92 * step(-0.05, 0.55, iy / (ry * big)))
        mix(c, [0.020, 0.018, 0.022], iris * step(0.56, 0.47, np.hypot(ix / (rx * big), (iy + 0.001) / (ry * big * 0.92))))
        mix(c, [0.34, 0.42, 0.52], k * 0.55 * np.exp(-(((ix + 0.001) / (0.011 * big)) ** 2) - ((iy - 0.0195 * big) / (0.0045 * big)) ** 2))
        glint = np.hypot((ix - 0.0070) / 0.0046, (iy - 0.0120) / 0.0066) / big
        mix(c, [1, 1, 1], front * step(1.15, 0.85, glint))
        mix(c, [0.88, 0.86, 0.84], front * 0.85 * step(1.3, 0.7, np.hypot(ix + 0.0080, iy + 0.0110) / (0.0024 * big)))
        # The upper lid.
        lid = stroke(x, y, [(-rw * 1.03, 0.004, 0.0010), (-rw * 0.74, rv * 0.72, 0.0026), (0, rv * 1.04, 0.0036), (rw * 0.74, rv * 0.74, 0.0036), (rw * 1.08, rv * 0.06, 0.0014)])
        mix(c, [0.075, 0.045, 0.045], front * lid)
        up = 0.010 if fear else 0.0
        tilt = 0.012 if fear else 0.0
        brow = stroke(x, y, [(-0.029, 0.0500 + up + tilt, 0.0058), (-0.013, 0.0533 + up + tilt * 0.5, 0.0080), (0.010, 0.0525 + up, 0.0078), (0.034, 0.0420 + up, 0.0030)])
        mix(c, [0.150, 0.085, 0.058], front * brow * (0.92 + 0.16 * np.sin(x * 2600 + y * 900)))
    if fear:
        m = np.hypot(w / 0.0215, (v - 0.049) / 0.0180)
        mix(c, [0.80, 0.42, 0.34], front * step(1.30, 1.10, m) * 0.8)
        mix(c, [0.20, 0.045, 0.05], front * step(1.05, 0.95, m))
        mix(c, [0.68, 0.26, 0.25], front * step(1.0, 0.9, m) * step(0.041, 0.036, v))
        mix(c, [0.93, 0.89, 0.82], front * step(1.0, 0.9, m) * step(0.0585, 0.0600, v) * (a < 0.016))
    else:
        y = v - smile(w)
        inside = step(MOUTH_W * 0.86, MOUTH_W * 0.60, a)
        mix(c, [0.74, 0.36, 0.26], front * inside * line(y, -0.0065, 0.0048) * 0.30)
        mix(c, [0.76, 0.36, 0.28], front * inside * line(y, 0.0035, 0.0032) * 0.25)
        mix(c, [0.95, 0.70, 0.58], front * 0.25 * np.exp(-((w / 0.011) ** 2) - ((y + 0.0062) / 0.002) ** 2))
        mix(c, [0.36, 0.12, 0.09], front * step(MOUTH_W * 1.06, MOUTH_W * 0.94, a) * line(y, 0.0, [0.0021, 0.0034, 0.0050][lod]))
        mix(c, [0.60, 0.29, 0.20], front * 0.6 * np.exp(-(((a - MOUTH_W * 1.07) / 0.0026) ** 2) - ((v - 0.0625) / 0.0050) ** 2))
    return c


def hair_paint(h, local, kind, normal):
    c = np.zeros((len(h), 3))
    base, deep, mid_, gold = np.array([0.170, 0.090, 0.050]), np.array([0.045, 0.020, 0.012]), np.array([0.320, 0.185, 0.108]), np.array([0.660, 0.440, 0.285])
    for part in HAIR:
        rows = np.flatnonzero(kind == part)
        p = h[rows]
        if part == "lock":
            around, t = local[rows, 0] % 1, local[rows, 1]
            seed = np.floor(local[rows, 0]) * 0.137
            # Strands run down the lock and gather in its point.
            lane = np.column_stack([around + 0.04 * np.sin(t * 4 + seed * 9), t * 0.05 + seed, seed * 0.61])
            comb = np.sin(around * 2 * np.pi * 12 + 2.2 * noise(lane, 5, 14) + t * 1.2 + seed * 40)
            strand = 0.50 * comb + 0.16 * np.sin(around * 2 * np.pi * 27 + seed * 70) + 0.55 * noise(lane, 17, 12)
            ridge = 0.5 + 0.5 * np.cos(around * 2 * np.pi)
            light = 0.85 * ridge**2 * (np.exp(-(((t - 0.34) / 0.17) ** 2)) + 0.55 * np.exp(-(((t - 0.72) / 0.12) ** 2)))
            dark = 0.95 * step(0.60, 0.08, ridge) + 0.5 * step(0.20, 0.0, t)
        else:
            turn, k = np.arctan2(p[:, 2], p[:, 0] - body.HAIR_U), local[rows, 1]
            lane = np.column_stack([turn * 0.7, k * 0.10, 0 * k])
            strand, light, dark = 0.75 * np.sin(turn * 46 + 2 * noise(lane, 5, 21)) + 0.6 * noise(lane, 21, 22), 0 * k, 0.45 + 0 * k
        q = np.tile(base, (len(rows), 1))
        mix(q, mid_, step(-0.15, 0.55, strand + 0.8 * light))
        mix(q, deep, step(-0.05, -0.55, strand) * 0.92)
        mix(q, gold, step(0.45, 1.20, strand + 0.9 * light) * 0.90)
        mix(q, deep, np.clip(dark, 0, 0.9))
        # Lit from above.
        q *= (0.78 + 0.42 * step(-0.5, 0.8, normal[rows, 1]))[:, None]
        c[rows] = q
    # The game keeps only the lightness and lays his hair tone over it: draw the strands stronger.
    return np.clip(c, 0, 1)


def stitches(c, away, along, tint, half=0.0016, pitch=0.012):
    c *= (1 - 0.28 * np.exp(-((away / (half * 2.6)) ** 2)))[:, None]
    mix(c, tint, step(half * 1.3, half * 0.7, np.abs(away)) * ((along % pitch) < pitch * 0.66) * 0.9)


def seam(c, away, half=0.0020, depth=0.55):
    """A groove with the light caught on its lower lip."""
    c *= (1 - depth * np.exp(-((away / half) ** 2)) + 0.22 * np.exp(-(((away - half * 2.2) / half) ** 2)))[:, None]


def shoe_paint(p, local, kind, normal):
    c0, s0 = np.cos(body.YAW), np.sin(body.YAW)
    x, z = p[:, 0] - J["footR"][0], p[:, 2] - J["footR"][2] + 0.014
    a, w, y = x * c0 + z * s0, -x * s0 + z * c0, p[:, 1]
    white = np.array([0.760, 0.710, 0.655])
    c = np.tile(white, (len(p), 1)) * (1 + 0.10 * noise(p, 26, 31) + 0.08 * noise(p, 80, 32))[:, None]
    coal = np.array([0.125, 0.122, 0.125]) * (1 + 0.35 * noise(p, 90, 34) + 0.12 * np.sin((a + y) * 1300) * np.sin((a - y) * 1300))[:, None]
    grey = np.array([0.470, 0.455, 0.435])
    flank = np.abs(w)
    rows = np.flatnonzero(kind == "upper")
    q, a_, y_, w_, f_ = c[rows], a[rows], y[rows], w[rows], flank[rows]
    side_ = step(0.028, 0.036, f_)
    # Dark mesh: an oval by the toes, a slanted window in the middle, another at the ankle.
    oval = np.hypot((a_ - 0.098 - 0.55 * (y_ - 0.092)) / 0.042, (y_ - 0.092) / 0.023)
    slant = a_ - 0.030 + 0.75 * (y_ - 0.120)
    window = np.maximum(np.abs(slant) / 0.026, np.abs(y_ - 0.132) / 0.032)
    rear = np.maximum(np.abs(slant + 0.072) / 0.026, np.abs(y_ - 0.142) / 0.030)
    for shape in (oval, window, rear):
        mix(q, [0.30, 0.26, 0.23], side_ * step(1.20, 1.14, shape) * 0.30)
        k = side_ * step(1.02, 0.98, shape)
        q += (coal[rows] - q) * k[:, None]
    stripe = side_ * step(0.0065, 0.0045, np.abs(slant + 0.036)) * step(0.075, 0.085, y_) * step(0.180, 0.172, y_)
    q += (grey - q) * stripe[:, None]
    # The toe cap behind its curved seam, and the foxing above the sole.
    cap = a_ - (0.150 - 6.0 * w_**2) + 0.25 * (y_ - 0.08)
    seam(q, np.where(y_ > 0.066, cap, 1), 0.0024)
    stitches(q, np.where(y_ > 0.066, cap - 0.0075, 1), w_ + y_, [0.60, 0.50, 0.38])
    rise = y_ - 0.066 - 0.012 * np.sin(np.clip((a_ + 0.12) * 16, 0, np.pi))
    seam(q, np.where(cap < 0, rise, 1), 0.0022, 0.45)
    collar = y_ - 0.176
    seam(q, collar, 0.0022, 0.45)
    # Laces run through a stay with eyelets.
    stay = f_ - (0.031 + 0.06 * np.clip(0.15 - a_, 0, 1))
    zone = (a_ > 0.066) & (cap < -0.004)
    seam(q, np.where(zone, stay, 1), 0.0020, 0.45)
    mix(q, [0.09, 0.09, 0.095], zone * step(-0.008, -0.014, stay) * 0.85)
    dirt = noise(p[rows], 34, 35) + 0.6 * noise(p[rows], 90, 36)
    mix(q, [0.44, 0.35, 0.26], step(0.22, 0.50, dirt + 0.18 * step(0.10, 0.05, y_)) * 0.55)
    c[rows] = q
    rows = np.flatnonzero(kind == "sole")
    q, y_, a_ = c[rows] * 0.93, y[rows], a[rows]
    bumper = step(0.172, 0.177, a_ + 0.45 * (y_ - 0.02))
    q += (np.array([0.330, 0.310, 0.280]) - q) * (bumper * 0.95)[:, None]
    seam(q, y_ - 0.030 - 0.010 * step(0.02, 0.10, a_), 0.0024, 0.5)
    q *= (1 - 0.20 * step(0.35, 0.9, np.sin(a_ * 330)) * step(0.016, 0.010, y_))[:, None]
    mix(q, [0.42, 0.34, 0.26], step(0.012, 0.002, y_) * 0.5 + 0.45 * step(0.18, 0.5, noise(p[rows], 30, 37) + 0.5 * noise(p[rows], 80, 38)))
    c[rows] = q
    rows = np.flatnonzero(kind == "tongue")
    u, v = local[rows, 0], local[rows, 1]
    q = c[rows]
    pad = np.maximum(np.abs(u - 0.5) / 0.34, np.abs(v - 0.36) / 0.13)
    q += (coal[rows] - q) * step(1.08, 0.95, pad)[:, None]
    q *= (1 - 0.45 * step(0.55, 0.62, v))[:, None]
    c[rows] = q
    lace = kind == "lace"
    c[lace] = np.array([0.800, 0.775, 0.735]) * (1 + 0.16 * noise(p[lace], 120, 39))[:, None]
    return c


def knit(p, seed=0):
    """Heathered cloth with a fine slanting weave."""
    weave = np.sin((p[:, 1] + 0.8 * p[:, 2] + 0.4 * p[:, 0]) * 2 * np.pi / 0.0140) * np.sin((p[:, 1] - 0.8 * p[:, 2] - 0.4 * p[:, 0]) * 2 * np.pi / 0.0140)
    return np.array([0.640, 0.600, 0.505]) * (1 + 0.05 * noise(p, 9, 43 + seed) + 0.09 * noise(p, 75, 44 + seed) + 0.16 * noise(p, 150, 45 + seed) + 0.06 * weave)[:, None]


THREAD = np.array([0.800, 0.755, 0.650])


def dress_paint(where, normal, kind, local):
    out = np.zeros((len(where), 3))
    (cloth, _), (denim, _) = folds()
    # ---- polo
    rows = np.flatnonzero(kind == "shirt")
    p, n, turn, y = where[rows], normal[rows], local[rows, 0], local[rows, 1]
    c = knit(p)
    c *= np.exp(0.95 * shade(cloth, p, n, body.trunk_weights))[:, None]
    c *= (1 + 9 * body.shirt_fold(turn, y) * 1.4)[:, None]
    away = np.abs((turn + np.pi) % (2 * np.pi) - np.pi)
    seam(c, y - 0.681, 0.0026, 0.5)
    stitches(c, y - 0.6715, away * 0.17, THREAD, 0.0018)
    # Side seams, and the armholes.
    seam(c, np.where(y < 0.90, (away - np.radians(96)) * 0.16, 1), 0.0024, 0.45)
    hole = np.abs(p[:, 2]) - 0.139 - 0.10 * (1.04 - p[:, 1])
    seam(c, np.where((p[:, 1] > 0.90) & (np.abs(n[:, 2]) < 0.95), hole, 1), 0.0026, 0.5)
    # The white shirt between the points of the collar.
    s = np.linspace(-1, 1, 60)
    edge = body.collar_row(1, s)
    front = np.interp(p[:, 1], edge[s > 0.45][::-1][:, 1][np.argsort(edge[s > 0.45][::-1][:, 1])], edge[s > 0.45][::-1][:, 2][np.argsort(edge[s > 0.45][::-1][:, 1])])
    tee = step(0.004, -0.004, np.abs(p[:, 2]) - front) * (p[:, 0] > 0) * step(1.030, 1.036, p[:, 1])
    c += (np.array([0.735, 0.715, 0.680]) - c) * tee[:, None]
    out[rows] = c
    # White and teal keep their own colour; the polo takes the person's.
    kind[rows[tee > 0.5]] = "tee"
    # ---- collar: a teal lining, stitched round the edge
    rows = np.flatnonzero(kind == "collar")
    p, s, v = where[rows], local[rows, 0], local[rows, 1]
    c = knit(p, 3) * 1.06
    stitches(c, (v - 0.655) * 0.11, np.abs(s) * 0.36, THREAD, 0.0019)
    stitches(c, np.where((v > 0.28) & (v < 0.68), (0.955 - np.abs(s)) * 0.36, 1), v * 0.25, THREAD, 0.0019)
    mix(c, [0.5, 0.47, 0.40], 0.35 * line(v, 0.745, 0.018))
    teal = step(0.262, 0.235, v)
    c += (np.array([0.110, 0.400, 0.470]) * (1 + 0.2 * noise(p, 60, 46))[:, None] - c) * teal[:, None]
    c[v > 0.80] *= 0.55
    out[rows] = c
    kind[rows[teal > 0.5]] = "lining"
    for part in ("placket", "pocket"):
        rows = np.flatnonzero(kind == part)
        p, z, y = where[rows], local[rows, 0], local[rows, 1]
        half = 0.021 if part == "placket" else 0.036
        c = knit(p, 6) * (1.08 if part == "placket" else 1.03)
        c *= (1 - 0.45 * step(0.90, 1.0, np.abs(z) / half))[:, None]
        stitches(c, np.abs(z) - half * 0.76, y, THREAD, 0.0016)
        if part == "pocket":
            seam(c, y - 0.941, 0.0020, 0.5)
            stitches(c, y - 0.946, z, THREAD, 0.0016)
            stitches(c, y - 0.8765 - 0.0 * z, z, THREAD, 0.0016)
        else:
            stitches(c, y - 0.880, z, THREAD, 0.0016)
            stitches(c, y - 0.873, z, THREAD, 0.0016)
        out[rows] = c
    rows = np.flatnonzero(kind == "button")
    p, v = where[rows], local[rows, 1]
    c = np.tile([0.720, 0.690, 0.630], (len(p), 1))
    low = np.where(p[:, 1] > 0.947, 0.976, 0.918)
    away = np.hypot(p[:, 1] - low, p[:, 2] - 0.001)
    c *= (1 - 0.35 * line(away, 0.0085, 0.0016) - 0.45 * step(0.0118, 0.0135, away))[:, None]
    for dy, dz in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
        mix(c, [0.22, 0.18, 0.14], step(0.0021, 0.0012, np.hypot(p[:, 1] - low - dy * 0.0030, p[:, 2] - 0.001 - dz * 0.0030)))
    out[rows] = c
    # ---- white shirt under it
    rows = np.flatnonzero((kind == "tee") & ~out.any(1))
    p = where[rows]
    c = np.tile([0.735, 0.715, 0.680], (len(p), 1)) * (1 + 0.07 * noise(p, 20, 47) + 0.06 * noise(p, 90, 48))[:, None]
    stitches(c, np.where(p[:, 1] < 0.7, p[:, 1] - 0.619, 1), np.arctan2(p[:, 2], p[:, 0]) * 0.17, [0.55, 0.53, 0.50], 0.0014)
    stitches(c, np.where((p[:, 1] > 0.8) & (p[:, 1] < 0.92), (local[rows, 1] - 0.36) * 0.05, 1), local[rows, 0] * 0.5, [0.55, 0.53, 0.50], 0.0014)
    rim = np.where(p[:, 1] > 0.95, step(0.66, 1.0, local[rows, 1]) * 0.45, step(0.52, 0.80, local[rows, 1]) * 0.75)
    c *= (1 - rim)[:, None]
    out[rows] = c
    # ---- sleeves
    rows = np.flatnonzero(kind == "sleeve")
    p, n, around, t = where[rows], normal[rows], local[rows, 0], local[rows, 1]
    c = knit(p, 5)
    c *= np.exp(0.50 * shade(cloth, p, n, lambda q: [[("armR" if z[2] > 0 else "armL", 1.0)] for z in q]))[:, None]
    c *= (1 + 0.10 * np.sin(around * 2 * np.pi * 3 + t * 8) * step(0.1, 0.3, t) * step(0.72, 0.55, t))[:, None]
    seam(c, (t - 0.660) * 0.2, 0.0024, 0.55)
    stitches(c, (t - 0.760) * 0.2, around * 0.52, THREAD, 0.0018)
    c[t > 0.90] *= 0.6
    out[rows] = c
    # ---- jeans
    for part in ("leg", "seat"):
        rows = np.flatnonzero(kind == part)
        p, n, turn, y = where[rows], normal[rows], (local[rows, 0] + np.pi) % (2 * np.pi) - np.pi, local[rows, 1]
        weave = np.sin((p[:, 1] * 1.0 + turn * 0.075) * 2 * np.pi / 0.0085)
        c = np.array([0.225, 0.194, 0.172]) * (1 + 0.16 * weave + 0.30 * noise(p, 110, 51) + 0.22 * noise(p, 16, 52))[:, None]
        # Worn over the thigh and the knee, brown dust in the folds.
        front = np.cos(turn - 0.15)
        mix(c, [0.330, 0.285, 0.250], step(0.35, 1.0, front) * (np.exp(-(((y - 0.50) / 0.07) ** 2)) * 0.55 + np.exp(-(((y - 0.355) / 0.035) ** 2)) * 0.45) * (0.8 + 0.8 * noise(p, 30, 53)))
        mix(c, [0.280, 0.190, 0.140], 0.25 * step(0.05, 0.35, noise(p, 12, 54)))
        tan = [0.560, 0.400, 0.240]
        if part == "leg":
            hold = lambda q: [body.leg_weights(z, "R" if z[2] > 0 else "L") for z in q]
            c *= np.exp(0.9 * shade(denim, p, n, hold, -18.0))[:, None]
            c *= (1 + 42 * body.crease(turn, y))[:, None]
            seam(c, (turn - np.radians(92)) * 0.078, 0.0024, 0.6)
            stitches(c, (turn - np.radians(98)) * 0.078, y, tan, 0.0016)
            seam(c, (turn + np.radians(88)) * 0.078, 0.0024, 0.5)
            # The curved mouth of the front pocket.
            mouth = np.hypot((turn - np.radians(88)) * 0.085, (y - 0.640)) - 0.062
            on = (turn > 0) & (turn < np.radians(92)) & (y > 0.56)
            seam(c, np.where(on, mouth, 1), 0.0022, 0.6)
            stitches(c, np.where(on, mouth - 0.007, 1), turn * 0.09 + y, tan, 0.0016)
            # Back pocket.
            bz, by = (np.abs(turn) - np.radians(150)) * 0.09, y - 0.545
            box = np.maximum(np.abs(bz) / 0.036, np.abs(by) / 0.045)
            on = np.abs(turn) > np.radians(110)
            stitches(c, np.where(on, (box - 0.94) * 0.036, 1), bz + by, tan, 0.0016)
            seam(c, np.where(on, (box - 1.05) * 0.036, 1), 0.0020, 0.5)
        else:
            seam(c, np.where(p[:, 0] > 0, p[:, 2], 1), 0.0024, 0.6)
            fly = np.where((p[:, 0] > 0) & (p[:, 1] > 0.548), p[:, 2] + 0.030 - 0.9 * np.clip(0.575 - p[:, 1], 0, 1), 1)
            stitches(c, fly, p[:, 1], tan, 0.0016)
            seam(c, np.where(p[:, 0] < 0, p[:, 2], 1), 0.0024, 0.5)
        out[rows] = c
    rows = np.flatnonzero(kind == "cuff")
    p, turn, y = where[rows], local[rows, 0], local[rows, 1]
    weave = np.sin((p[:, 1] - turn * 0.085) * 2 * np.pi / 0.0085)
    c = np.array([0.450, 0.330, 0.200]) * (1 + 0.12 * weave + 0.26 * noise(p, 100, 55) + 0.20 * noise(p, 18, 56))[:, None]
    stitches(c, y - 0.2065, turn * 0.09, [0.68, 0.54, 0.35], 0.0017)
    c *= (1 - 0.35 * step(0.252, 0.260, y))[:, None]
    seam(c, np.where(y > 0.19, np.abs((turn + np.pi) % (2 * np.pi) - np.pi) * 0.09 - 0.14, 1), 0.0022, 0.4)
    c[y < 0.185] = [0.090, 0.070, 0.055]
    out[rows] = c
    out[kind == "sock"] = [0.095, 0.085, 0.080]
    # ---- watch
    rows = np.flatnonzero(kind == "strap")
    p, around, v = where[rows], local[rows, 0], local[rows, 1]
    c = np.array([0.215, 0.105, 0.062]) * (1 + 0.35 * noise(p, 60, 57) + 0.3 * noise(p, 130, 58))[:, None]
    for at in (0.42, 0.58):
        stitches(c, (v - at) * 0.09, around * 0.29, [0.48, 0.30, 0.18], 0.0012, 0.009)
    out[rows] = c
    rows = np.flatnonzero(kind == "watch")
    p, v = where[rows], local[rows, 1]
    far = np.linalg.norm(p - p[v > 0.98].mean(0), axis=1) if (v > 0.98).any() else 0 * v
    c = np.tile([0.250, 0.145, 0.095], (len(p), 1))
    mix(c, [0.62, 0.56, 0.49], step(0.62, 0.70, v))
    mix(c, [0.80, 0.76, 0.68], step(0.0225, 0.0210, far) * (v > 0.7))
    mix(c, [0.10, 0.08, 0.07], (v > 0.7) * step(0.0022, 0.0012, np.abs(p[:, 1] - 0.660)) * step(0.015, 0.013, far))
    out[rows] = c
    return out


# What the bench's midday light shows for each paint value.
SHOWN = [0.10, 0.13, 0.18, 0.24, 0.34, 0.42, 0.52, 0.62, 0.78, 1.0]
PAINT = [0.03, 0.07, 0.14, 0.22, 0.34, 0.43, 0.54, 0.65, 0.81, 1.0]


def near_tier(b, uv):
    picture(np.zeros((1, 3)), [[("hip", 1.0)]])
    used, face, bary = texels(b, uv, SIZE[0])
    at = lambda values: (values[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal, local = at(b.v), unit(at(normals(b.v, b.f))), at(b.local)
    kind = b.part[b.f[face][:, 0]]
    # Strand angles wrap once round a lock: finish the seam face on its own side.
    lock = kind == "lock"
    tri = b.local[b.f[face]][:, :, 0]
    wrap = lock & (np.ptp(tri, axis=1) > 0.5)
    lift = tri + (tri < tri.max(1, keepdims=True) - 0.5)
    local[wrap, 0] = (lift[wrap] * bary[wrap]).sum(1)
    for parts, whole in ((("sleeve", "tee"), 1.0), (("shirt", "leg", "seat", "cuff", "hair", "ear"), 2 * np.pi)):
        wrap = np.isin(kind, parts) & (np.ptp(tri, axis=1) > whole / 2)
        lift = tri + whole * (tri < tri.max(1, keepdims=True) - whole / 2)
        local[wrap, 0] = (lift[wrap] * bary[wrap]).sum(1)
    out = dress_paint(where, normal, kind, local)
    h = to_head(where)
    hairy = np.isin(kind, HAIR)
    out[hairy] = hair_paint(h[hairy], local[hairy], kind[hairy], normal[hairy])
    shoe = np.isin(kind, ("sole", "upper", "tongue", "lace"))
    out[shoe] = shoe_paint(where[shoe], local[shoe], kind[shoe], normal[shoe])
    p = where[kind == "plug"]
    c = np.tile([0.50, 0.05, 0.055], (len(p), 1)) * (0.9 + 1.0 * noise(p, 38, 111))[:, None]
    far = np.hypot(p[:, 0], p[:, 2])
    mix(c, [0.80, 0.70, 0.55], step(0.022, 0.017, far))
    mix(c, [0.16, 0.012, 0.016], step(0.009, 0.006, far))
    mix(c, [0.22, 0.17, 0.14], step(0.043, 0.047, far))
    out[kind == "plug"] = c
    # Bare skin.
    for part in ("neck", "ear", "arm", "finger"):
        rows = np.flatnonzero(kind == part)
        p = where[rows]
        warm = 0.0
        if part == "ear":
            warm = 0.62 * step(0.50, 0.80, local[rows, 1]) + 0.10
        if part == "arm":
            elbow = np.linalg.norm(p - J["foreArmR"], axis=1)
            warm = 0.30 * np.exp(-((elbow / 0.045) ** 2)) + 0.12 * step(0.72, 0.64, p[:, 1])
        c = flesh(p, warm)
        if part == "arm":
            # The palm: cushions and the two lines across it.
            q = p - body.WRIST
            t, a = q @ body.HAND_D, q @ body.HAND_T
            palm = (normal[rows] @ body.HAND_B < -0.2) * step(0.0, 0.01, t)
            mix(c, [0.80, 0.40, 0.29], palm * 0.45 * np.maximum(np.exp(-(((t - 0.034) / 0.024) ** 2) - ((a - 0.030) / 0.018) ** 2), np.exp(-(((t - 0.088) / 0.012) ** 2))))
            mix(c, [0.52, 0.26, 0.18], palm * 0.7 * np.maximum(line(np.hypot((t - 0.020) / 0.050, (a - 0.040) / 0.040), 1.0, 0.055) * (t > 0.015), line(t - 0.074 - 0.25 * a, 0, 0.0020) * (a < 0.028)))
            knuckle = (normal[rows] @ body.HAND_B > 0.2) * np.exp(-(((t - 0.082) / 0.009) ** 2))
            mix(c, [0.80, 0.40, 0.28], knuckle * 0.30 * (0.5 + 0.5 * np.cos((a - 0.013) * 2 * np.pi / 0.0245)))
        if part == "finger":
            t = local[rows, 1]
            up = normal[rows] @ body.HAND_B
            mix(c, [0.82, 0.42, 0.31], 0.55 * step(0.55, 0.95, t) + 0.25 * np.exp(-(((t - 0.5) / 0.08) ** 2)))
            mix(c, [0.60, 0.33, 0.23], 0.5 * line(t, 0.50, 0.015) * (up > 0.1) + 0.4 * line(t, 0.27, 0.015) * (up > 0.1))
            nail = step(0.35, 0.6, up) * step(0.78, 0.82, t)
            mix(c, [0.93, 0.70, 0.58], nail)
            mix(c, [0.62, 0.34, 0.25], 0.6 * line(t, 0.785, 0.018) * (up > 0.35))
        out[rows] = c
    face_rows = np.flatnonzero(kind == "face")
    fear = out.copy()
    out[face_rows] = face_paint(h[face_rows], False, 0)
    fear[face_rows] = face_paint(h[face_rows], True, 0)
    light = 0.46 + 0.62 * sky(apart(b.v, b.part), b.f, apart(where, kind), normal) ** 0.8
    light = np.minimum(light, 1.05)
    soft = np.where(np.isin(kind, SKIN), 0.60, np.where(np.isin(kind, ("shirt", "leg", "seat", "sleeve")), 0.70, 0.9))
    light = 1 - (1 - light) * soft
    light[kind == "plug"] = 1.0
    # The band of his undershirt shows below the sleeve, which would black it out.
    light[kind == "tee"] = np.maximum(light[kind == "tee"], 0.86)
    tone = lambda c: grade(np.clip(c * light[:, None] ** np.array([0.85, 1.05, 1.15]), 0, 1))
    # Linings stay out of the far tiers, which would smear them over the outside.
    inner = ((kind == "sleeve") & ((local[:, 1] > 0.88) | (local[:, 1] < 0.12))) | ((kind == "collar") & (local[:, 1] > 0.78)) | ((kind == "cuff") & (where[:, 1] < 0.20))
    plain = np.where(inner, "none", kind)
    return used, where, normal, kind, tone(out), tone(fear), plain


def apart(p, kind):
    """Arms held off the trunk for the shading."""
    limb = np.isin(kind, ("sleeve", "arm", "finger", "strap", "watch"))
    return p + np.column_stack([0 * limb, 0 * limb, np.sign(p[:, 2]) * limb * 0.12])


def grade(c):
    """Paint that comes out as the picture once the game's light is on it."""
    return np.interp(c, SHOWN, PAINT)


FAMILY = {"finger": "arm", "lock": "hair", "tongue": "upper", "sole": "upper", "lace": "upper", "placket": "shirt", "pocket": "shirt", "button": "shirt", "tee": "shirt", "seat": "leg", "cuff": "cuff", "sock": "none", "plug": "none"}
SHARED = ("ear", "sleeve", "arm", "finger", "leg", "cuff", "sole", "upper", "tongue", "lace")


def far_tier(b, uv, near):
    used, face, bary = texels(b, uv, SIZE[b.lod])
    at = lambda v: (v[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal = at(b.v), unit(at(normals(b.v, b.f)))
    kind = b.part[b.f[face][:, 0]]
    _, p, n, _, colour, _, k = near
    twin = np.isin(k, SHARED)
    p, n, k, colour = np.vstack([p, p[twin] * [1, 1, -1]]), np.vstack([n, n[twin] * [1, 1, -1]]), np.concatenate([k, k[twin]]), np.vstack([colour, colour[twin]])
    family = lambda a: np.array(["leg" if b.lod == 2 and x == "cuff" else FAMILY.get(x, x) for x in a])
    fk, fn = family(kind), family(k)
    out = np.zeros((len(where), 3))
    for part in np.unique(fk):
        mine, his = fk == part, np.flatnonzero(fn == part)
        his = his[:: max(1, len(his) // 150000)]
        _, i = cKDTree(np.c_[p[his], n[his] * 0.08]).query(np.c_[where[mine], normal[mine] * 0.08], k=(80 if part == "hair" else 30 if part == "upper" else 8) if b.lod == 1 else 24)
        out[mine] = colour[his][i].mean(1)
        if part == "hair":
            # Locks that are no longer modelled.
            q = to_head(where[mine])
            t = np.arctan2(q[:, 2], q[:, 0] - body.HAIR_U)
            wave = np.sin(t * 9 + 2.2 * np.sin(q[:, 1] * 42))
            out[mine] *= (1.04 - 0.30 * step(0.1, 1.0, -wave) + 0.22 * step(0.3, 1.0, wave))[:, None]
    rows = kind == "face"
    h = to_head(where[rows])
    fear = out.copy()
    out[rows], fear[rows] = grade(face_paint(h, False, b.lod)), grade(face_paint(h, True, b.lod))
    return used, where, normal, kind, out, fear, kind


# ---------------------------------------------------------------- maps
def spread(values, used):
    out = np.zeros((*used.shape, values.shape[1]))
    out[used] = values
    near = distance_transform_edt(~used, return_distances=False, return_indices=True)
    return out[tuple(near)]


def turned(colour, where, kind):
    """The infected panel of the residents, in their scan space: skin rots, hair and cloth stay his."""
    xyz = where / TALL
    head = np.isin(kind, ("face", "ear", *HAIR))
    neck = J["head"][1] / TALL
    h = to_head(where[head]) / TALL
    xyz[head] = np.column_stack([h[:, 0], h[:, 1] + neck, h[:, 2]])
    # The same landmarks as in infectedLandmarks.json: eyes in his own sockets, the snarl under his nose.
    config = {"face_band": (neck + 0.0132, neck + 0.0132 + 0.1427), "snarl": 0.15}
    bare = np.isin(kind, SKIN)
    sick, eyes = infected(colour[None] * 255.0, xyz.T[:, None], config, 23, bare[None])
    sick, eyes = sick[0] / 255.0, eyes[0]
    # The game draws the lit slit itself: outside it the painted glow would show as a second eye.
    outer = eyes & (np.abs(to_head(where)[:, 1] - EYE_V) > 0.011)
    sick[outer & (kind == "face")] = np.array([29, 12, 23]) / 255.0
    eyes &= ~outer
    # Only his skin carries the turned face; the fringe hangs in front of it.
    over = head & (kind != "face") & (kind != "ear")
    sick[over] = colour[over] * [0.88, 0.84, 0.79]
    return sick, eyes & (kind == "face")


def tiers(path, lod, used, where, kind, calm, fear):

    size = used.shape[0]
    bare, hairy, knitted = np.isin(kind, SKIN), np.isin(kind, HAIR), np.isin(kind, CLOTH)
    label = np.where(bare, 122, np.where(hairy, 39, np.where(knitted, 60, 126)))
    sick, eyes = turned(calm, where, kind)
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
        used, where, _, kind, calm, fear, _ = done
        path = WEB / f"skin.civilian-adult-m.lod{lod}.webp"
        tiers(path, lod, used, where, kind, calm, fear)
        flat = [(i, body.NAMES.index(n), w) for i, row in enumerate(b.w) for n, w in row]
        # Blender's texture origin is bottom left; the calm face takes the left half.
        up = uv * [0.5, -1] + [0, 1]
        np.savez(CACHE / f"civilian-adult-m.lod{lod}.npz", v=b.v, f=b.f, uv=up.reshape(-1, 2), w=np.array(flat), role=b.role, n=b.n)
        print(lod, len(b.f), "triangles", f"{used.mean():.2f} of the map used", [path.with_suffix(s).stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")


if __name__ == "__main__":
    main()
