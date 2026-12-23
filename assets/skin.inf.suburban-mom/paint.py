"""Surface of the infected suburban mother: the body of sculpt.py and an atlas that carries her target picture.

paint/view.npz holds the workbench camera and the joints' moves of the frame the picture shows. Every texel is posed,
seen through that camera and takes the picture's colour there, or its mirror twin's when it is hidden. What neither
side shows is painted garment by garment in the picture's colours. LOD1 and LOD2 take over LOD0's finished surface.
Called by tools/blender/figures/surface_transfer.py per LOD, LOD0 first. Paint tools: the nurse's and the football player's.
"""

from pathlib import Path
import importlib.util
import json
import sys

import cv2
import numpy as np
from PIL import Image
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import distance_transform_edt, gaussian_filter, maximum_filter
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
KEY = "inf.suburban-mom"


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    # Each paint.py asks for its own sculpt.py by the same name.
    sys.modules.pop("sculpt", None)
    sys.path.insert(0, str(path.parent))
    spec.loader.exec_module(module)
    sys.path.remove(str(path.parent))
    return module


body = load("mom_sculpt", HERE / "sculpt.py")
ball_player = load("football_paint", HERE.parent / "skin.inf.armored-football/paint.py")
kit = ball_player.kit
smooth, mix, line, noise, rough, sample, crease = body.smooth, kit.mix, kit.line, kit.noise, kit.rough, kit.sample, kit.crease
depths, cloth, hide, thread = ball_player.depths, ball_player.cloth, ball_player.hide, ball_player.thread

CACHE = HERE.parents[1] / ".cache/assets/figures"
SIZE = [2048, 512, 256]
W, H = 930, 1691
EYE, MOUTH = body.EYE, body.MOUTH
HAIR = ("lock", "shell", "liner")
# Columns of the shoes, how far along a piece turns in on itself, and where the face begins. The screamer has her own.
ROUND, INSIDE, FACE_FROM = {"shoe": 16, "sole": 12}, {"sleeve": 0.74, "shoe": 0.80, "cuff": 0.85}, 0.1
GROUPS = [("shirt", "collar"), ("sleeve",), ("arm",), ("hand", "finger"), ("leg", "cuff", "fray"), ("seat",), ("ankle",), ("shoe", "sole", "lace", "tongue"), ("bag", "strap"), ("lock", "shell"), ("neck",)]
TARGET = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB"))
# Spots of the face in upright head space (height, side) and in the picture.
FACE = [
    ((EYE[0], 0.064), (534, 333)), ((EYE[0], -0.064), (631, 364)), ((EYE[0] + 0.012, 0.096), (508, 318)), ((EYE[0] - 0.008, 0.034), (557, 346)), ((EYE[0] + 0.012, -0.096), (652, 356)), ((EYE[0] - 0.008, -0.034), (608, 362)),
    ((0.236, 0.0), (583, 380)), ((0.262, 0.0), (590, 353)), ((0.300, 0.0), (592, 325)), ((0.330, -0.055), (650, 305)), ((0.330, 0.055), (560, 290)),
    ((0.207, 0.0), (560, 405)), ((0.150, 0.0), (547, 460)), ((0.093, 0.0), (540, 512)), ((0.060, 0.0), (525, 535)), ((0.150, 0.059), (499, 445)), ((0.150, -0.059), (600, 460)),
    ((0.195, 0.045), (520, 412)), ((0.195, -0.045), (592, 425)), ((0.105, 0.045), (503, 487)), ((0.105, -0.045), (572, 508)), ((0.225, 0.095), (470, 385)), ((0.225, -0.095), (640, 420)), ((0.130, 0.095), (455, 470)), ((0.400, -0.05), (655, 255)),
]


def tone(c):
    """The picture is an evening: lift it to the colours it stands for."""
    return np.clip(c, 0, 1) ** 0.82 * 1.08


def picture():
    """The target with the figure's edge colours run out over the background."""
    mask = np.zeros(TARGET.shape[:2], np.uint8)
    cv2.setRNGSeed(1)
    cv2.grabCut(TARGET.copy(), mask, (118, 95, 700, 1475), np.zeros((1, 65)), np.zeros((1, 65)), 6, cv2.GC_INIT_WITH_RECT)
    inside = cv2.erode(((mask == 1) | (mask == 3)).astype(np.uint8), np.ones((7, 7), np.uint8))
    near = distance_transform_edt(inside == 0, return_distances=False, return_indices=True)
    return TARGET[tuple(near)].astype(float) / 255, gaussian_filter(inside.astype(float), 1.0)


def twins(sculpted):
    """Each point's place on the piece's mirror image: its other half, or the same piece of the other side."""
    points, _, _, _, names, grid, number = sculpted
    source = np.full(len(points), -1)
    pieces = {}
    for k in np.unique(number):
        rows = np.flatnonzero(number == k)
        z = points[rows, 2].mean()
        if names[rows[0]] in ("stub", "lock", "bag", "strap", "liner"):
            continue
        pieces.setdefault((names[rows[0]], 0 if abs(z) < 0.02 else int(np.sign(z))), []).append(rows)
    for (name, side), many in pieces.items():
        for rows, other in zip(many, pieces.get((name, -side), [])):
            if len(rows) != len(other):
                continue
            cols = int((grid[rows, 1] == grid[rows[0], 1]).sum())
            a, b = rows.reshape(-1, cols), other.reshape(-1, cols)
            mirrored = points[a] * [1, 1, -1]
            closed = np.allclose(points[a[:, 0]], points[a[:, -1]])
            n = cols - 1 if closed else cols
            i = np.arange(cols) % n
            choices = [(k - i) % n for k in range(n)] + [(k + i) % n for k in range(n)] if closed else [i, i[::-1]]
            centred = lambda p: p - p.mean(1, keepdims=True)
            best = min(choices, key=lambda j: np.linalg.norm(centred(mirrored) - centred(points[b[:, j]]), axis=2).sum())
            source[a] = b[:, best]
    return source


class View:
    """The picture's camera, looking at the sculpt in the pose the picture shows."""

    def __init__(self, sculpted, s):
        points, faces, _, weights, names, _, _ = sculpted
        moves = np.array([body.PICTURE.get(j, body.PICTURE["hip"]) for j in body.lofts.JOINTS], float)
        self.posed = np.einsum("ij,ik,jlk->il", weights, np.column_stack([points, np.ones(len(points))]), moves)
        self.eye = body.CAMERA
        self.picture, self.inside = picture()
        depth = depths(self.screen(self.posed)[faces[~np.isin(names[faces[:, 0]], ("stub", "lace"))]], W, H)
        self.depth = maximum_filter(depth, 5)
        lit = kit.shading((self.posed, *sculpted[1:]))
        at = lambda q: (q[faces[s.face]] * s.bary[:, :, None]).sum(1)
        self.own = self.look(at(self.posed), at(lit), s, s.p)
        source = twins(sculpted)
        has = (source[faces[s.face]] >= 0).all(1)
        swap = lambda q: np.where(source[:, None] >= 0, q[source], q)
        colour, sure = self.look(at(swap(self.posed)), at(swap(lit)), s, at(swap(points)))
        self.twin = colour, sure * has
        # The side of a shoe she turns away: as its other side.
        self.across = np.arange(len(points))
        for k in np.unique(sculpted[6]):
            rows = np.flatnonzero(sculpted[6] == k)
            if names[rows[0]] in ("shoe", "sole"):
                n = ROUND[names[rows[0]]]
                a = rows.reshape(len(rows) // -(-len(rows) // len(np.unique(sculpted[5][rows, 1]))) , -1) if len(rows) % (n + 1) else rows.reshape(-1, n + 1)
                self.across[a] = a[:, (n - np.arange(a.shape[1])) % n]
        flip = self.across
        colour, sure = self.look(at(self.posed[flip]), at(lit[flip]), s, at(points[flip]))
        m = np.isin(s.kind, ("shoe", "sole"))
        best = m & (sure > self.twin[1])
        self.twin[0][best], self.twin[1][best] = colour[best], sure[best]
        # Or as the other shoe's inner side.
        far = np.where(source >= 0, source[flip], -1)
        swap = lambda q: np.where(far[:, None] >= 0, q[far], q)
        colour, sure = self.look(at(swap(self.posed)), at(swap(lit)), s, at(swap(points)))
        best = m & (far[faces[s.face]] >= 0).all(1) & (sure > self.twin[1])
        self.twin[0][best], self.twin[1][best] = colour[best], sure[best]

    def screen(self, p):
        c = np.column_stack([p, np.ones(len(p))]) @ body.SCREEN.T
        return np.column_stack([c[:, :2] / c[:, 2:], 1 / np.linalg.norm(p - self.eye, axis=1)])

    def look(self, p, n, s, bind):
        """Colour in the picture and how much of the point it shows."""
        kind, q = s.kind, self.screen(p)
        way = self.eye - p
        far = np.linalg.norm(way, axis=1)
        facing = (n * way).sum(1) / far / np.maximum(np.linalg.norm(n, axis=1), 1e-9)
        x, y = np.clip(q[:, 0].astype(int), 0, W - 1), np.clip(q[:, 1].astype(int), 0, H - 1)
        hidden = smooth(0.018, 0.038, far - 1 / np.maximum(self.depth[y, x], 1e-6))
        sure = smooth(0.18, 0.50, facing) * (1 - hidden)
        to = q[:, :2].copy()
        m = kind == "head"
        spots = np.array([a for a, _ in FACE], float)
        on = np.column_stack([on_face(spots[:, 0], spots[:, 1]), spots])[:, [0, 1, 2]]
        a = self.screen(np.column_stack([body.tipped(on), np.ones(len(on))]) @ body.MOVES["head"].T)[:, :2]
        move = np.array([b for _, b in FACE], float) - a
        self.drift = np.abs(move).max(0)
        # Beside the face the pull fades out.
        up = body.upright(bind[m])
        flat, front = up[:, 1:], smooth(0.02, 0.10, up[:, 0])
        to[m] += np.clip(RBFInterpolator(spots, move, kernel="thin_plate_spline", smoothing=1e-5)(flat), -45, 45) * front[:, None]
        c = sample(self.picture, to[:, 0] - 0.5, to[:, 1] - 0.5)
        sure = sure * np.where(np.isin(kind, HAIR), 1, smooth(0.15, 0.7, sample(self.inside[:, :, None], to[:, 0], to[:, 1])[:, 0]))
        warm = (c[:, 0] - c[:, 2]) / np.maximum(c[:, 0], 0.05)
        # The evening's orange edge is light, not paint.
        plain = ~np.isin(kind, HAIR + ("bag", "strap", "head"))
        glow = plain * smooth(0.40, 0.55, warm) * smooth(0.10, 0.18, c[:, 1] - c[:, 2])
        rim = np.isin(kind, ("leg", "cuff", "seat", "shoe", "sole", "tongue")) * smooth(0.09, 0.14, c[:, 1] - c[:, 2]) * smooth(0.45, 0.60, c[:, 0])
        glow = np.maximum(glow, rim)
        # Lit cloth that is no longer violet.
        pale = np.isin(kind, ("shirt", "sleeve")) * smooth(0.80, 0.92, c[:, 1] / np.maximum(c[:, 2], 0.05)) * smooth(0.24, 0.32, c[:, 1])
        glow = np.maximum(glow, pale * ((abs(bind[:, 2]) > 0.10) | (bind[:, 1] < 0.92)))
        skin, purple = smooth(0.02, 0.07, c[:, 1] - c[:, 2]), smooth(0.02, 0.07, c[:, 2] - c[:, 1])
        spill = np.zeros(len(c))
        # What hangs before a thing in the picture is not part of it.
        spill = np.maximum(spill, np.isin(kind, ("sleeve",)) * skin * (1 - smooth(0.3, 0.5, warm)))
        spill = np.maximum(spill, np.isin(kind, ("arm", "hand", "finger", "neck", "head", "ankle")) * smooth(0.05, 0.10, c[:, 2] - c[:, 1]) * smooth(0.0, 0.05, c[:, 2] - 0.18))
        spill = np.maximum(spill, np.isin(kind, ("leg", "cuff", "seat")) * smooth(0.10, 0.16, c[:, 2] - c[:, 1]))
        spill = np.maximum(spill, (kind == "collar") * smooth(0.03, 0.08, c[:, 1] - c[:, 2]) * smooth(0.45, 0.30, warm))
        # Fingers, and the picture's own bag strap, on the blouse.
        top = np.isin(kind, ("shirt", "sleeve", "collar"))
        spill = np.maximum(spill, top * smooth(0.76, 0.86, c[:, 1] / np.maximum(c[:, 2], 0.05)) * smooth(0.45, 0.30, warm) * ((kind != "shirt") | (abs(bind[:, 2]) > 0.09)))
        spill = np.maximum(spill, top * smooth(0.33, 0.42, c[:, 1] / np.maximum(c[:, 0], 0.05)) * smooth(0.35, 0.45, warm) * (abs(bind[:, 2]) > 0.06))
        spill = np.maximum(spill, np.isin(kind, ("bag",)) * (1 - smooth(0.30, 0.45, warm)))
        spill = np.maximum(spill, np.isin(kind, HAIR) * (1 - smooth(0.22, 0.36, warm)))
        spill = np.maximum(spill, np.isin(kind, ("shirt",)) * (bind[:, 1] < 0.92) * skin * (1 - smooth(0.35, 0.5, warm)))
        c = tone(c)
        c[np.isin(kind, ("shirt", "sleeve", "collar"))] *= 1.12
        # Sunset on her hair becomes plain auburn sheen.
        m = np.isin(kind, HAIR)
        r = np.maximum(c[m].max(1), 1e-3)
        c[m] *= (np.minimum(r, 0.74 + 0.25 * np.maximum(r - 0.74, 0)) / r)[:, None]
        c[m] += (c[m, :1] * [0.90, 0.47, 0.36] - c[m]) * (0.35 + 0.5 * smooth(0.50, 0.75, r))[:, None]
        return c, sure * (1 - glow) * (1 - spill)


_near = None


def on_face(v, z):
    """Depth of the face at a height and a side, in upright head space."""
    global _near
    if _near is None:
        g = body.sculpt(0, True)
        p = body.upright(next(q["grid"] for q in g.pieces if q["name"] == "head").reshape(-1, 3))
        _near = p[p[:, 0] > 0.05]
    d = (_near[:, 1] - np.asarray(v)[:, None]) ** 2 + (_near[:, 2] - np.asarray(z)[:, None]) ** 2 + 2e-6
    w = d**-1.5
    return (w * _near[:, 0]).sum(1) / w.sum(1)


# ---------------------------------------------------------------- what the picture does not show

LILAC, PINK, DENIM, LEATHER, BROWN = (0.56, 0.30, 0.55), (0.60, 0.24, 0.38), (0.47, 0.42, 0.365), (0.72, 0.65, 0.61), (0.47, 0.215, 0.11)


def weave(x, y, w, h):
    """The light and dark of a patch of the picture round 1."""
    image = TARGET[y : y + h, x : x + w].astype(float) / 255
    return np.clip(image / np.maximum(gaussian_filter(image, (11, 11, 0), mode="reflect"), 0.02), 0.5, 1.7)


SWATCH = {"shirt": weave(375, 655, 75, 85), "denim": weave(455, 850, 110, 90), "shoe": weave(225, 1452, 105, 40), "bag": weave(635, 775, 55, 75)}


def worn(c, name, x, y, amount=0.8):
    """The picture's own weave over plain paint, at the picture's scale (780 pixels a metre)."""
    swatch = SWATCH[name]
    h, w = swatch.shape[:2]
    fold = lambda v, n: np.clip(abs((v * 780 + n) % (2 * n) - n), 1, n - 2)
    q = sample(swatch, fold(x + 0.018 * np.sin(y * 19 + 1.7 * np.sin(x * 21)), w), fold(y + 0.018 * np.sin(x * 23 + 1.3 * np.sin(y * 17)), h))
    c *= 1 + (q - 1) * amount


def skin(q, seed, warm=0.0):
    """Pale green-grey dead skin, blotched and freckled with blood."""
    c = np.tile([0.62, 0.60, 0.455], (len(q), 1)) * (1 + 0.14 * rough(q, 16, seed) + 0.06 * noise(q, 130, seed + 1))[:, None]
    mix(c, [0.62, 0.44, 0.34], np.full(len(q), warm))
    mix(c, [0.47, 0.47, 0.33], smooth(0.05, 0.4, rough(q, 11, seed + 2)) * 0.55)
    mix(c, [0.55, 0.27, 0.21], smooth(0.14, 0.42, rough(q, 13, seed + 3)) * 0.55)
    mix(c, [0.42, 0.10, 0.08], smooth(0.36, 0.41, noise(q, 95, seed + 4)) * 0.7)
    return c


def blood(c, q, seed, at=0.30, share=0.8):
    """Soaked stains with spatter round them."""
    d = rough(q, 10, seed) + 0.25 * noise(q, 60, seed + 1)
    mix(c, [0.42, 0.06, 0.06], smooth(at, at + 0.12, d) * share)
    mix(c, [0.26, 0.02, 0.025], smooth(at + 0.12, at + 0.26, d) * share)
    mix(c, [0.45, 0.07, 0.07], smooth(0.37, 0.40, noise(q, 70, seed + 2)) * smooth(-0.1, 0.25, rough(q, 6, seed + 3)) * share)


def strands(s, m, shade):
    """Auburn hair: fine lit strands along each lock, dark between them."""
    lock, (a, t) = s.kind[m] == "lock", s.grid[m].T
    own = s.number[m]
    around = np.where(lock, a * 9, a * 58)
    run = np.where(lock, t * 2.4, t * 3.5 + 0.6 * np.sin(a * 21))
    base = np.column_stack([around + 0.7 * np.sin(run * 2.2 + own), run, own * 3.7])
    broad, fine = np.clip(2.4 * rough(base, 0.9, 121), -1, 1), np.clip(2.2 * noise(base * [5.5, 0.8, 1], 1.0, 122), -1, 1)
    c = np.tile([0.47, 0.215, 0.125], (m.sum(), 1))
    mix(c, [0.68, 0.36, 0.215], smooth(0.05, 0.85, broad) * 0.75)
    mix(c, [0.25, 0.095, 0.055], smooth(0.0, -0.8, broad) * 0.75)
    mix(c, [0.78, 0.46, 0.29], smooth(0.35, 0.95, fine) * 0.45)
    mix(c, [0.18, 0.065, 0.04], smooth(-0.30, -0.95, fine) * 0.55)
    # A lock is round: it darkens towards the ones below.
    up = s.n[m][:, 1] * 0.45 + 0.55 * np.clip((s.n[m] * unit(s.p[m] - [0.05, 1.32, 0])).sum(1), -1, 1)
    c *= (0.72 + 0.36 * smooth(-0.8, 0.9, up))[:, None]
    return c * np.asarray(shade)[:, None]


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9)


def ragged(d, q, seed, tooth=0.010):
    return d + tooth * (np.abs(noise(q, 95, seed)) * 2 - 0.5)


def under(s):
    """Every piece painted all round in its own coordinates."""
    p, k, (x, y), (across, along) = s.p, s.kind, s.metres.T, s.grid.T
    c = np.zeros((len(p), 3))

    def on(names, paint):
        m = np.isin(k, names)
        if m.any():
            c[m] = paint(p[m], x[m], y[m], m)

    def fabric(q, x, y, seed):
        c = cloth(q, x, y, LILAC, seed, 0.05, 0.10)
        worn(c, "shirt", x, y)
        mix(c, PINK, smooth(0.0, 0.40, rough(q, 5, seed + 5)) * 0.18)
        blood(c, q, seed + 7, 0.34)
        return c

    def shirt(q, x, y, m):
        t, z, ahead = along[m], q[:, 2], s.n[m][:, 0] > 0
        c = fabric(q, x, y, 1)
        crease(c, np.sin(t * 40 + 4 * np.sin(z * 15) + 7 * noise(q, 6, 2)) * smooth(0.6, 0.1, t), 0.13, 0.06)
        crease(c, np.sin(z * 42 + 6 * t + 6 * noise(q, 5, 3)), 0.09, 0.05)
        # The dye has run out of the hem in pink.
        mix(c, PINK, smooth(0.24, 0.04, t + 0.10 * noise(q, 12, 4)) * 0.5)
        thread(c, (t - 0.035) * 0.55, x, dark=(0.25, 0.08, 0.16), light=(0.72, 0.42, 0.62))
        # The yoke's beaded zigzag, and a centre seam behind.
        yoke = t - 0.735 - 0.012 * abs(((z / 0.036) % 2) - 1)
        mix(c, [0.16, 0.08, 0.06], line(yoke, 0.012) * 0.9)
        mix(c, [0.72, 0.56, 0.34], line(yoke, 0.0065) * (np.sin(z * 900) > -0.1) * 0.8)
        thread(c, np.where(ahead, 1, z), q[:, 1], dark=(0.25, 0.10, 0.24), light=(0.70, 0.46, 0.68))
        # Skin in the open neck.
        bare = ahead * smooth(0.004, -0.004, abs(z + 0.012) - np.interp(t, [0.60, 0.80, 1.0], [0.0, 0.034, 0.090]))
        c += (skin(q, 31, 0.15) * 0.85 - c) * bare[:, None]
        return c * (1 - 0.35 * smooth(0.90, 1.0, t) * ~ahead)[:, None]

    on(("shirt",), shirt)
    on(("lining",), lambda q, x, y, m: cloth(q, x, y, LILAC, 9) * 0.55)

    def sleeve(q, x, y, m):
        t = along[m]
        c = fabric(q, x, y, 21)
        crease(c, np.sin(across[m] * 38 + 7 * t + 6 * noise(q, 7, 22)) * smooth(0.75, 0.3, t), 0.26, 0.12)
        mix(c, PINK, smooth(0.50, 0.72, t + 0.10 * noise(q, 12, 24)) * 0.35)
        thread(c, (t - 0.70) * 0.30, x, dark=(0.25, 0.08, 0.16), light=(0.74, 0.46, 0.62))
        thread(c, (t - 0.20) * 0.30, x, dark=(0.25, 0.08, 0.16), light=(0.70, 0.42, 0.62))
        return c * (1 - 0.68 * smooth(0.76, 0.82, t))[:, None]

    on(("sleeve",), sleeve)

    def collar(q, x, y, m):
        c = fabric(q, x, y, 41)
        # Grey and mouldy towards the neck, stitched along the edge.
        mix(c, [0.52, 0.47, 0.44], smooth(0.70, 0.30, along[m] + 0.3 * noise(q, 18, 42)) * 0.4)
        thread(c, (0.90 - along[m]) * 0.10, x, dark=(0.28, 0.10, 0.14), light=(0.78, 0.62, 0.66))
        return c * (1 - 0.5 * smooth(0.16, 0.0, along[m]))[:, None]

    on(("collar",), collar)

    def arm(q, x, y, m):
        c = skin(q, 51)
        blood(c, q * [1.2, 0.7, 1.2], 53, 0.26, 0.75)
        return c * (1 - 0.55 * smooth(0.30, 0.08, along[m]))[:, None]

    on(("arm",), arm)

    def claw(q, x, y, m):
        c = skin(q, 61, 0.12)
        finger, t = k[m] == "finger", along[m]
        for at in (0.40, 0.68):
            mix(c, [0.36, 0.27, 0.18], finger * line(t - at + 0.05 * noise(q, 60, 62), 0.016) * 0.22)
        # Blood on the tips, a split pale nail on the back of each.
        mix(c, [0.50, 0.09, 0.075], finger * smooth(0.70, 0.86, t + 0.12 * noise(q, 40, 63)) * 0.85)
        blood(c, q, 64, 0.30, 0.6)
        # A pale broken nail on the back of each finger.
        back = finger * smooth(0.45, 0.72, s.n[m] @ np.array([0.45, 0.87, 0.0]))
        mix(c, [0.25, 0.05, 0.04], back * smooth(0.70, 0.73, t) * smooth(0.95, 0.91, t) * 0.9)
        mix(c, [0.74, 0.58, 0.50], back * smooth(0.735, 0.755, t) * smooth(0.90, 0.88, t) * smooth(0.60, 0.80, s.n[m] @ np.array([0.45, 0.87, 0.0])))
        return c

    on(("hand", "finger"), claw)

    def jeans(q, x, y, m):
        h, a = q[:, 1], across[m]
        c = cloth(q, x, y, DENIM, 71, 0.05, 0.22)
        worn(c, "denim", x, y, 0.45)
        low = k[m] == "cuff"
        crease(c, np.sin(y * 62 + 2.6 * np.sin(a * 12.6 + 1) + 8 * noise(q, 5, 72)) * np.where(k[m] == "leg", smooth(0.45, 0.62, along[m]), 0.5) * smooth(-0.1, 0.4, noise(q, 7, 78)), 0.11, 0.05)
        crease(c, np.sin(y * 24 + a * 9 + 5 * noise(q, 5, 73)), 0.06, 0.03)
        tan = dict(dark=(0.22, 0.17, 0.13), light=(0.74, 0.62, 0.42))
        for at in (0.25, 0.75):
            thread(c, np.where(abs(a - at) < 0.1, (a - at) * 0.6, 1), y, **tan)
        thread(c, np.where((k[m] == "seat") & (q[:, 0] < -0.2), q[:, 2], 1), h, **tan)
        thread(c, np.where(low, (along[m] - 0.28) * 0.18, 1), x, **tan)
        # Back pockets.
        z = abs(q[:, 2]) - 0.105
        pocket = np.maximum(abs(z) / 0.058, abs(h - 0.745 + 0.10 * abs(z)) / 0.055)
        thread(c, np.where((k[m] != "cuff") & (q[:, 0] < -0.16) & (h > 0.66), (pocket - 1) * 0.05, 1), h + q[:, 2], **tan)
        blood(c, q, 75, 0.33, 0.7)
        mix(c, [0.30, 0.22, 0.15], smooth(0.10, 0.36, rough(q, 7, 79)) * 0.18)
        return c * np.where(low, 1 - 0.6 * smooth(0.82, 0.95, along[m]) - 0.45 * smooth(0.10, 0.0, along[m]), 1)[:, None]

    on(("leg", "cuff", "seat"), jeans)
    on(("ankle",), lambda q, x, y, m: skin(q, 81, 0.6) * 0.75)

    def shoe(q, x, y, m):
        side = np.where(s.side[m] > 0, 1, -1)
        c = hide(q, LEATHER, 91, 0.45)
        worn(c, "shoe", x, y, 0.35)
        mix(c, LEATHER, np.full(len(q), 0.35))
        ahead, h = np.zeros(len(q)), q[:, 1]
        for one in (1, -1):
            u, a = side == one, body.SPLAY[one]
            d = q[u] - body.ANKLE[one]
            ahead[u] = d[:, 0] * np.cos(a) + d[:, 2] * np.sin(a) - 0.02
        seam = dict(dark=(0.33, 0.25, 0.22), light=(0.86, 0.80, 0.75))
        if (k[m] == "shoe").any():
            for d in (ahead + 0.075 - 0.45 * (h - 0.12), ahead - 0.115 + 0.50 * (h - 0.09), np.where(ahead < 0.05, h - 0.165 + 0.25 * (ahead + 0.03), 1), np.where(ahead < 0.08, h - 0.105 - 0.35 * ahead, 1)):
                thread(c, np.where(k[m] == "shoe", d, 1), h + ahead, **seam)
        blood(c, q, 93, 0.33, 0.85)
        mix(c, [0.36, 0.22, 0.15], smooth(0.12, 0.38, rough(q, 9, 96)) * 0.35)
        rim = k[m] == "shoe"
        return c * np.where(rim, 1 - 0.65 * smooth(0.80, 0.90, along[m]), 1)[:, None]

    on(("shoe", "tongue"), shoe)

    def sole(q, x, y, m):
        c = hide(q, (0.60, 0.51, 0.45), 97, 0.5)
        mix(c, [0.30, 0.19, 0.13], smooth(0.030, 0.004, q[:, 1] + 0.012 * noise(q, 40, 98)) * 0.75)
        mix(c, [0.32, 0.22, 0.17], line(q[:, 1] - 0.040, 0.0045) * 0.6)
        blood(c, q, 99, 0.30, 0.6)
        return c

    on(("sole",), sole)
    on(("fray",), lambda q, x, y, m: cloth(q, x, y, (0.52, 0.45, 0.38), 89, 0.05, 0.25) * (0.55 + 0.6 * smooth(0.1, 0.6, along[m]))[:, None])
    on(("lace",), lambda q, x, y, m: cloth(q, x, y, (0.70, 0.62, 0.55), 88, 0.05, 0.2))

    def bag(q, x, y, m):
        c = hide(q, BROWN, 101, 0.40)
        worn(c, "bag", x, y, 0.2)
        r = q - body.BAG
        for at in (-0.062, 0.0, 0.062):
            thread(c, np.where(k[m] == "bag", r[:, 0] - at - 0.12 * r[:, 1] * np.sign(at), 1), r[:, 1], dark=(0.17, 0.06, 0.03), light=(0.66, 0.38, 0.20))
        thread(c, np.where(k[m] == "bag", r[:, 1] - 0.070 - 0.10 * r[:, 0], 1), x, dark=(0.17, 0.06, 0.03), light=(0.66, 0.38, 0.20))
        return c

    on(("bag", "strap"), bag)
    lift = np.where(k == "liner", 0.72, np.where(k == "shell", 0.80, 0.90 + 0.22 * ((s.number * 0.618) % 1)))
    on(HAIR, lambda q, x, y, m: strands(s, m, lift[m]))
    on(("head",), lambda q, x, y, m: skin(q * 1.2, 131))
    on(("ear",), lambda q, x, y, m: skin(q * 1.2, 133, 0.35) * (1 - 0.45 * smooth(0.60, 0.95, along[m]))[:, None])
    on(("neck",), lambda q, x, y, m: skin(q, 135, 0.10) * (0.78 + 0.16 * smooth(1.25, 1.12, q[:, 1]))[:, None])
    # Shade where cloth and limbs lie close: under the arms, between the thighs, below the hair.
    pit = np.isin(k, ("shirt", "sleeve")) * smooth(0.13, 0.05, np.linalg.norm(np.column_stack([p[:, 0] + 0.02, p[:, 1] - 1.0, abs(p[:, 2]) - 0.20]), axis=1))
    crotch = np.isin(k, ("leg", "seat")) * smooth(0.075, 0.02, abs(p[:, 2])) * smooth(0.80, 0.72, p[:, 1])
    nape = np.isin(k, ("shirt", "collar", "sleeve")) * (p[:, 0] < 0.06) * smooth(1.00, 1.09, p[:, 1]) * smooth(0.21, 0.15, abs(p[:, 2]))
    c *= (1 - 0.42 * np.maximum.reduce([pit, crotch, nape]))[:, None]
    m = k == "stub"
    q = np.array([0.34, 0.016, 0.020]) * (1 + 1.2 * rough(p[m], 34, 181))[:, None]
    mix(q, [0.55, 0.08, 0.07], smooth(0.05, 0.35, rough(p[m], 60, 183)) * 0.7)
    torn = along[m] + 0.30 * noise(p[m], 30, 184) + 0.12 * noise(p[m], 80, 185)
    mix(q, [0.66, 0.44, 0.28], line(torn - 0.48, 0.08) * 0.7)
    mix(q, [0.80, 0.68, 0.52], smooth(0.84, 0.88, torn) * 0.9)
    mix(q, [0.22, 0.02, 0.02], smooth(0.95, 0.98, torn) * 0.8)
    c[m] = q
    return c


def features(s, c):
    """What the game animates on the face: sockets under the burning eyes. The scream itself is the picture's."""
    m = s.kind == "head"
    u, q = body.upright(s.p[m]), c[m]
    z, h, front = abs(u[:, 2]), u[:, 1], u[:, 0] > 0.04
    slant = h - EYE[0] - 0.20 * (z - EYE[1])
    ball = np.hypot((z - EYE[1]) / 0.0275, slant / 0.0165)
    mix(q, [0.26, 0.10, 0.10], smooth(1.75, 1.10, ball) * front * 0.65)
    mix(q, [0.98, 0.09, 0.05], smooth(1.0, 0.82, ball) * front)
    mix(q, [1.0, 0.42, 0.28], smooth(0.62, 0.15, ball) * front)
    c[m] = q


GREEN = np.array([0.93, 0.97, 0.90])


def trims(s, c):
    """Small things the picture's texels are too coarse for: beads under the collar, the torn knees, hair over the brow."""
    m = s.kind == "collar"
    q, x, along = c[m], s.metres[m, 0], s.grid[m, 1]
    zigzag = along - 0.86 - 0.05 * abs(((x / 0.017) % 2) - 1)
    mix(q, [0.13, 0.06, 0.055], line(zigzag, 0.085) * 0.95)
    mix(q, [0.86, 0.66, 0.36], line(zigzag, 0.034) * smooth(-0.1, 0.35, np.sin(x * 1150)))
    c[m] = q
    # The left knee shows through its hole.
    middle, across, up = body.hole()
    m = (s.kind == "leg") & (s.p[:, 2] < 0) & (np.linalg.norm(s.p - middle, axis=1) < 0.16) & (s.n @ np.cross(across, up) * np.sign(np.cross(across, up)[0]) > -0.1)
    p, q = s.p[m], c[m]
    u, v = (p - middle) @ across / body.HOLE[0], (p - middle) @ up / body.HOLE[1]
    d = np.hypot(u, v)
    mix(q, [0.72, 0.63, 0.52], smooth(1.42, 1.20, ragged(d, p, 201, 0.22)) * (0.45 + 0.4 * (np.sin(np.arctan2(v, u) * 46 + 5 * d) > 0)))
    flesh = np.tile([0.66, 0.36, 0.28], (len(p), 1)) * (1 + 0.20 * rough(p, 22, 203) + 0.10 * noise(p, 90, 204))[:, None]
    mix(flesh, [0.78, 0.55, 0.42], smooth(0.75, 0.0, np.hypot(u + 0.15, v - 0.10)) * 0.75)
    mix(flesh, [0.46, 0.035, 0.03], smooth(-0.05, 0.30, rough(p, 26, 205) + 0.25 * smooth(0.0, -0.8, v)) * 0.85)
    mix(flesh, [0.10, 0.02, 0.02], smooth(0.62, 1.02, d + 0.12 * v) * 0.85)
    q += (flesh - q) * smooth(1.06, 0.99, d)[:, None]
    c[m] = q
    # Hair shades the brow and grows from it: no bare edge.
    m = np.isin(s.kind, ("head",))
    u, q = body.upright(s.p[m]), c[m]
    edge = u[:, 1] - 0.392 + 0.030 * smooth(0.05, 0.12, abs(u[:, 2])) + 0.010 * np.sin(u[:, 2] * 210 + 3 * np.sin(u[:, 2] * 60))
    mix(q, [0.22, 0.12, 0.08], smooth(-0.045, 0.0, edge) * 0.45)
    mix(q, [0.36, 0.14, 0.075], smooth(-0.006, 0.010, edge))
    # Behind the cheeks likewise.
    mix(q, [0.30, 0.12, 0.07], smooth(-0.05, -0.085, u[:, 0]))
    c[m] = q
    # Dead skin is green; blood, lips and teeth keep their colour.
    m = np.isin(s.kind, ("head", "ear", "neck", "arm", "hand", "finger"))
    q = c[m]
    pale = smooth(0.70, 0.84, q[:, 1] / np.maximum(q[:, 0], 0.05)) * smooth(0.10, 0.25, q[:, 1])
    inside = np.zeros(len(q))
    h = s.kind[m] == "head"
    u = body.upright(s.p[m][h])
    inside[h] = smooth(1.30, 1.10, body.mouth(u[:, 2] / MOUTH[1], (u[:, 1] - MOUTH[0]) / MOUTH[2])) * (u[:, 0] > 0.04)
    pale *= 1 - inside
    c[m] = q * (1 + (GREEN - 1) * pale[:, None])


def project(s, view):
    """The picture over the paint underneath, matched to each other piece kind by piece kind."""
    base = under(s)
    (own, a), (twin, b) = view.own, view.twin
    fixed = np.isin(s.kind, ("stub", "lace", "fray", "liner", "strap", "lining"))
    a, b = np.where(fixed, 0, a), np.where(fixed | np.isin(s.kind, ("finger", "hand", "bag", "lock", "neck")), 0, b)
    u = body.upright(s.p)
    # The turned-away half of the face is narrow but shows her brow; only its far edge comes from the near half.
    m = (s.kind == "head") & (u[:, 0] > 0)
    lips = m & (body.mouth(u[:, 2] / MOUTH[1], (u[:, 1] - MOUTH[0]) / MOUTH[2]) < 1.4)
    a = np.where(lips, np.maximum(a, 0.98), a)
    # Her fringe hangs before the right brow in the picture: that side takes the left one's.
    fringe = m & (u[:, 1] > 0.305) & (u[:, 2] > -0.005)
    a = np.where(fringe, a * smooth(0.318, 0.305, u[:, 1]), a)
    # Buttons and the open neck are not mirrored.
    b = np.where((s.kind == "shirt") & (s.n[:, 0] > 0), b * smooth(0.07, 0.13, abs(s.p[:, 2])), b)
    share = b * (1 - a)
    seen = a + share
    shown = (own * a[:, None] + twin * share[:, None]) / np.maximum(seen, 1e-6)[:, None]
    for names in [("leg", "seat", "cuff"), ("head", "ear"), ("shirt",), ("sleeve",), ("collar",), ("hand", "finger"), ("arm",), ("shoe", "tongue"), ("sole",), ("bag", "strap"), ("lock", "shell"), ("ankle",), ("neck",)]:
        m = np.isin(s.kind, names)
        good = m & (seen > 0.7)
        if names[0] in ("head", "arm", "hand", "neck"):
            good = good & (shown[:, 1] > 0.86 * shown[:, 0]) & (shown.sum(1) > 0.6)
        if good.sum() < 200:
            continue
        middle = np.median(shown[good], 0)
        if names[0] == "shirt":
            violet = middle = np.median(shown[good & (shown[:, 2] > 0.92 * shown[:, 0])], 0)
        if names[0] in ("sleeve", "collar"):
            middle = violet
        gain = middle / np.maximum(np.median(base[good], 0), 0.02)
        print(names[0], int(good.sum()), gain.round(2))
        gain = np.clip(gain, 0.6, 1.5)
        if names[0] == "head":
            # Skin goes on in the tone of the seen skin next to it.
            near_by = m & (seen > 0.7) & (shown[:, 1] > 0.78 * shown[:, 0]) & (shown.sum(1) > 0.35)
            rows, some = np.flatnonzero(m), np.flatnonzero(near_by)[:: max(1, near_by.sum() // 6000)]
            coarse = rows[::40]
            _, near = cKDTree(s.p[some]).query(s.p[coarse], k=150)
            local = np.median(shown[some][near], 1) / np.maximum(np.median(base[some][near], 1), 0.05)
            _, back = cKDTree(s.p[coarse]).query(s.p[rows], k=12)
            base[rows] *= np.clip(0.9 * local[back].mean(1) + 0.1 * gain, 0.5, 1.4)
            continue
        if names[0] in ("shirt", "sleeve", "collar"):
            gain = gain * ([0.82, 0.86, 0.84] if names[0] == "shirt" else [0.76, 0.82, 0.78])
        if names[0] in ("leg", "hand", "arm"):
            gain = gain * ([0.90, 0.94, 0.98] if names[0] == "leg" else [0.80, 0.80, 0.78])
        base[m] *= gain if names[0] not in ("bag", "lock") else gain[0]
    c = base + (shown - base) * smooth(0.05, 0.70, seen)[:, None]
    # The game's warm light reddens leather and hair once more.
    c[np.isin(s.kind, ("bag", "strap"))] *= [0.90, 0.92, 1.0]
    c[np.isin(s.kind, HAIR)] *= [0.96, 0.98, 0.94]
    return c


def finish(c, kind):
    """The game's flat midday light eats contrast and colour."""
    c = np.clip(c, 0, 1)
    grey = (c @ [0.3, 0.59, 0.11])[:, None]
    return np.clip(((grey + (c - grey) * np.where(np.isin(kind, HAIR), 0.98, np.where(kind == "sleeve", 1.0, 1.14))[:, None]) * 1.02 - 0.34) * 1.12 + 0.34, 0, 1)


def take_over(s, source, lod):
    """Coarse surfaces sit off LOD0's: hand them its finished colour. The face is laid flat onto its planes."""
    pool_kind = source["k"]
    for names in GROUPS:
        rows, pool = np.isin(s.kind, names), np.isin(pool_kind, names)
        if rows.any():
            _, pick = cKDTree(np.c_[source["p"][pool], source["n"][pool] * 0.03]).query(np.c_[s.p[rows], s.n[rows] * 0.03], k=5 if lod == 1 else 10)
            s.colour[rows] = source["c"][pool][pick].mean(1)
    m = s.kind == "head"
    u, w = body.upright(s.p[m]), body.upright(source["p"])
    pool = pool_kind == "head"
    flat = lambda q: np.column_stack([np.arctan2(q[:, 2], q[:, 0] + 0.05) * 0.16, q[:, 1]])
    _, pick = cKDTree(flat(w[pool])).query(flat(u), k=4)
    s.colour[m] = source["c"][pool][pick].mean(1)
    s.colour[s.kind == "stub"] = [0.45, 0.05, 0.05]
    # Spikes for fingers: their tips stay bloody. The wedge that closes the hips lies in shade.
    m = s.kind == "finger"
    s.colour[m] += ([0.50, 0.08, 0.07] - s.colour[m]) * smooth(0.35, 0.62, s.grid[m, 1])[:, None]
    s.colour[s.kind == "seat"] *= 0.6


def surface(lod):
    size = SIZE[lod]
    sculpted = body.sculpt(lod)
    points, faces, uv, _, _, _, number = sculpted
    uv = np.column_stack([uv[:, 0], 1 - uv[:, 1]])[faces]
    s = kit.Spot(sculpted, uv, size)
    _, s.face, s.bary = kit.texels(faces, uv, size)
    middle = np.bincount(number, points[:, 2]) / np.bincount(number)
    s.side = np.where(middle > 0, 1, -1)[s.number]
    saved = CACHE / f"{KEY}.paint.npz"
    if lod == 0:
        view = View(sculpted, s)
        print("face drift", view.drift.round(1))
        c = project(s, view)
        trims(s, c)
        features(s, c)
        s.colour = finish(c, s.kind)
        # What only shows inside a hem is no outside to a coarser body.
        along = s.grid[:, 1]
        turned_in = np.any([(s.kind == name) & (along > at) for name, at in INSIDE.items()], 0) | ((s.kind == "arm") & (along < 0.2))
        kind = np.where(turned_in, "inside", s.kind)
        np.savez(saved, p=s.p[::2], n=s.n[::2], c=s.colour[::2], k=kind[::2])
    else:
        take_over(s, np.load(saved), lod)
    texture = np.zeros((size, size, 3))
    texture[s.used] = s.colour
    texture = texture[tuple(distance_transform_edt(~s.used, return_distances=False, return_indices=True))]
    if lod == 0:
        # The half-size map cannot hold every thread: only the face stays pin sharp, and the gutters are plain.
        soft = gaussian_filter(texture, (0.9, 0.9, 0))
        face = np.zeros((size, size))
        face[s.used] = (s.kind == "head") & (s.p[:, 0] > FACE_FROM)
        texture += (soft - texture) * (1 - gaussian_filter(face, 3))[:, :, None]
        out = distance_transform_edt(~s.used)
        texture += (gaussian_filter(texture, (24, 24, 0)) - texture) * smooth(8, 14, out)[:, :, None]
        texture = np.clip(texture + 0.12 * (texture - gaussian_filter(texture, (1.6, 1.6, 0))), 0, 1)
    return sculpted, uv, texture


def paint(state):
    """Called by tools/blender/figures/surface_transfer.py per LOD, LOD0 first."""
    lod = int(str(state["atlas"]).split(".lod")[-1][0])
    (points, faces, _, weights, names, _, _), uv, texture = sculpted = surface(lod)
    size = len(texture)
    rgb = np.zeros((len(points), 3))
    rgb[faces.ravel()] = sample(texture, uv[:, :, 0].ravel() * size - 0.5, (1 - uv[:, :, 1].ravel()) * size - 0.5)
    CACHE.mkdir(parents=True, exist_ok=True)
    (CACHE / f"{KEY}.finish.lod{lod}.json").write_text(json.dumps(dict(normals=kit.shading(sculpted[0]).tolist())))
    order = np.argsort(-weights, axis=1)[:, :4]
    top = np.take_along_axis(weights, order, 1)
    state.update(points=points, faces=faces, uv=uv, texture=texture, rgb=rgb, indices=order, weights=top / top.sum(1, keepdims=True))
    return state
