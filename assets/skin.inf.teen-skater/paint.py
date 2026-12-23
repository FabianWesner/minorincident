"""Surface of the infected teen skater: the body of sculpt.py and an atlas that carries his target picture.

paint/view.npz holds the workbench camera and the joints' moves of the frame the picture shows. Every texel is posed,
seen through that camera and takes the picture's colour there, or its mirror twin's when it is hidden. What neither
side shows is painted garment by garment in the picture's colours. LOD1 and LOD2 take over LOD0's finished surface.
Called by tools/blender/figures/surface_transfer.py per LOD, LOD0 first. Paint tools: the suburban mother's.
"""

from pathlib import Path
import importlib.util
import json
import sys

import cv2
import numpy as np
from PIL import Image
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import distance_transform_edt, gaussian_filter, gaussian_filter1d, maximum_filter
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
KEY = "inf.teen-skater"


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules.pop("sculpt", None)
    spec.loader.exec_module(module)
    return module


body = load("teen_sculpt", HERE / "sculpt.py")
mom = load("mom_paint", HERE.parent / "skin.inf.suburban-mom/paint.py")
kit = mom.kit
smooth, mix, line, noise, rough, sample, crease = mom.smooth, mom.mix, mom.line, mom.noise, mom.rough, mom.sample, mom.crease
depths, cloth, hide, thread, skin, blood, unit, ragged = mom.depths, mom.cloth, mom.hide, mom.thread, mom.skin, mom.blood, mom.unit, mom.ragged

CACHE = HERE.parents[1] / ".cache/assets/figures"
SIZE = [2048, 512, 256]
W, H = 1001, 1572
EYE, MOUTH, BALL = body.EYE, body.MOUTH, body.BALL
HAIR = ("lock", "mop")
SKIN = ("head", "ear", "neck", "arm", "hand", "finger")
GROUPS = [("dome", "button", "bill"), ("strap", "pull"), ("lock", "mop"), ("shirt",), ("vest",), ("hood",), ("roll",), ("arm",), ("hand", "finger"), ("leg", "seat"), ("shoe", "sole", "lace", "tongue"), ("neck",)]
TARGET = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB"))
# Spots of the face (height, side) and in the picture.
FACE = [
    ((EYE[0], EYE[1]), (470, 402)), ((EYE[0], -EYE[1]), (567, 415)), ((EYE[0] - 0.006, 0.024), (498, 412)), ((EYE[0] - 0.006, -0.024), (551, 421)), ((EYE[0] + 0.006, 0.076), (442, 396)), ((EYE[0] + 0.006, -0.076), (586, 409)),
    ((1.058, 0.0), (529, 447)), ((1.094, 0.0), (526, 405)), ((1.114, 0.022), (516, 395)), ((1.114, -0.022), (551, 402)), ((1.134, -0.004), (556, 376)),
    ((MOUTH[0] + MOUTH[2], 0.0), (511, 471)), ((MOUTH[0] - MOUTH[2], 0.0), (490, 554)), ((MOUTH[0], MOUTH[1]), (462, 506)), ((MOUTH[0], -MOUTH[1]), (538, 510)), ((MOUTH[0], 0.0), (502, 514)),
    ((MOUTH[0] + 0.036, 0.031), (474, 484)), ((MOUTH[0] + 0.036, -0.031), (544, 479)), ((MOUTH[0] - 0.036, 0.031), (461, 533)), ((MOUTH[0] - 0.036, -0.031), (524, 546)),
    ((0.926, 0.0), (479, 569)), ((1.000, 0.086), (393, 486)), ((1.050, 0.092), (388, 438)), ((1.040, -0.085), (579, 463)),
]


def tone(c):
    """The picture is an evening: lift it to the colours it stands for."""
    return np.clip(c, 0, 1) ** 0.82 * 1.08


def picture():
    """The target with the figure's edge colours run out over the background."""
    mask = np.zeros(TARGET.shape[:2], np.uint8)
    cv2.setRNGSeed(1)
    cv2.grabCut(TARGET.copy(), mask, (105, 100, 790, 1370), np.zeros((1, 65)), np.zeros((1, 65)), 6, cv2.GC_INIT_WITH_RECT)
    figure = ((mask == 1) | (mask == 3)).astype(np.uint8)
    inside = cv2.erode(figure, np.ones((7, 7), np.uint8))
    near = distance_transform_edt(inside == 0, return_distances=False, return_indices=True)
    return TARGET[tuple(near)].astype(float) / 255, gaussian_filter(inside.astype(float), 1.0), figure


def edges(mask, top, low):
    """Left and right end of a shape per picture row, smoothed."""
    rows = np.arange(top, low)
    e = np.array([(np.flatnonzero(mask[r])[[0, -1]] if mask[r].any() else (0, W - 1)) for r in rows], float)
    return rows, gaussian_filter1d(e, 9, axis=0, mode="nearest")


class View:
    """The picture's camera, looking at the sculpt in the pose the picture shows."""

    def __init__(self, sculpted, s):
        points, faces, _, weights, names, _, _ = sculpted
        moves = np.array([body.PICTURE.get(j, body.PICTURE["hip"]) for j in body.lofts.JOINTS], float)
        self.posed = np.einsum("ij,ik,jlk->il", weights, np.column_stack([points, np.ones(len(points))]), moves)
        self.eye = body.CAMERA
        self.picture, self.inside, figure = picture()
        kinds = names[faces[:, 0]]
        depth = depths(self.screen(self.posed)[faces[~np.isin(kinds, ("stub", "lace"))]], W, H)
        self.depth = maximum_filter(depth, 5)
        # The picture's trousers stand a little slimmer: row by row theirs lie on ours.
        own = depths(self.screen(self.posed)[faces[np.isin(kinds, ("leg", "seat"))]], W, H) > 0
        self.rows, self.ours = edges(own, 985, 1290)
        self.theirs = edges(figure[:, :720], 985, 1290)[1]
        lit = kit.shading((self.posed, *sculpted[1:]))
        at = lambda q: (q[faces[s.face]] * s.bary[:, :, None]).sum(1)
        self.own = self.look(at(self.posed), at(lit), s, s.p)
        source = mom.twins(sculpted)
        has = (source[faces[s.face]] >= 0).all(1)
        swap = lambda q: np.where(source[:, None] >= 0, q[source], q)
        colour, sure = self.look(at(swap(self.posed)), at(swap(lit)), s, at(swap(points)))
        self.twin = colour, sure * has
        # The side of a shoe he turns away: as its other side, or as the other shoe's.
        flip = np.arange(len(points))
        for k in np.unique(sculpted[6]):
            rows = np.flatnonzero(sculpted[6] == k)
            if names[rows[0]] in ("shoe", "sole"):
                a = rows.reshape(-1, 13)
                flip[a] = a[:, (12 - np.arange(13)) % 12]
        m = np.isin(s.kind, ("shoe", "sole"))
        far = np.where(source >= 0, source[flip], flip)
        for turn in (flip, far):
            colour, sure = self.look(at(self.posed[turn]), at(lit[turn]), s, at(points[turn]))
            best = m & (sure > self.twin[1])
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
        sure = np.where(np.isin(kind, ("dome", "bill", "vest", "hood")), smooth(0.20, 0.85, facing), smooth(0.18, 0.50, facing)) * (1 - hidden)
        to = q[:, :2].copy()
        m = kind == "head"
        spots = np.array([a for a, _ in FACE], float)
        on = np.column_stack([on_face(spots[:, 0], spots[:, 1]), spots[:, 0], spots[:, 1] + body.MIDDLE])
        move = np.array([b for _, b in FACE], float) - self.screen(np.column_stack([on, np.ones(len(on))]) @ body.MOVES["head"].T)[:, :2]
        self.drift = np.abs(move).max(0)
        flat = bind[m][:, 1:] - [0, body.MIDDLE]
        to[m] += np.clip(RBFInterpolator(spots, move, kernel="thin_plate_spline", smoothing=1e-5)(flat), -40, 40) * smooth(-0.06, 0.02, bind[m][:, 0])[:, None]
        m = np.isin(kind, ("leg", "seat"))
        # The rig's knees stand higher than the picture's and stretch the cloth below: his torn knee moves up onto the joint.
        y = bind[m, 1]
        to[m, 1] += (bind[m, 2] < 0) * np.interp(y, [0.13, 0.24, 0.32, 0.38, 0.50], [25, 72, 108, 88, 0])
        to[m, 1] -= (bind[m, 2] > 0) * np.maximum(to[m, 1] - 985, 0) * 0.07
        a, b = ([np.interp(q[m, 1], self.rows, e[:, i]) for i in (0, 1)] for e in (self.ours, self.theirs))
        to[m, 0] = b[0] + 4 + (q[m, 0] - a[0]) * (b[1] - b[0] - 8) / np.maximum(a[1] - a[0], 1)
        c = sample(self.picture, to[:, 0] - 0.5, to[:, 1] - 0.5)
        sure = sure * np.where(np.isin(kind, HAIR), 1, smooth(0.15, 0.7, sample(self.inside[:, :, None], to[:, 0], to[:, 1])[:, 0]))
        warm = (c[:, 0] - c[:, 2]) / np.maximum(c[:, 0], 0.05)
        green, blue = c[:, 1] - c[:, 2], c[:, 2] - c[:, 1]
        # The evening's orange edge is light, not paint.
        glow = ~np.isin(kind, HAIR + ("head",)) * smooth(0.42, 0.56, warm) * smooth(0.10, 0.17, green)
        glow = np.maximum(glow, np.isin(kind, ("leg", "seat", "shoe", "vest", "tongue", "dome")) * smooth(0.09, 0.14, green) * smooth(0.42, 0.55, c[:, 0]))
        glow = np.maximum(glow, np.isin(kind, ("dome", "bill", "vest", "torn")) * smooth(0.04, 0.09, green) * smooth(0.25, 0.35, c[:, 0]))
        glow = np.maximum(glow, np.isin(kind, ("leg", "seat", "vest", "shoe")) * smooth(0.04, 0.08, green) * smooth(0.72, 0.58, facing))
        glow = np.maximum(glow, np.isin(kind, ("hood", "roll")) * smooth(0.10, 0.17, green) * smooth(0.45, 0.60, c[:, 0]))
        # What hangs before a thing in the picture is not part of it.
        spill = np.isin(kind, ("vest",)) * smooth(0.03, 0.07, green) * (1 - smooth(0.4, 0.5, warm)) * (abs(bind[:, 2]) > 0.09)
        spill = np.maximum(spill, np.isin(kind, ("hood", "roll", "torn")) * smooth(-0.01, 0.03, blue))
        spill = np.maximum(spill, np.isin(kind, ("hood", "torn")) * smooth(0.30, 0.18, c.max(1)))
        # The shirt's hem hangs lower in the picture.
        spill = np.maximum(spill, np.isin(kind, ("leg", "seat")) * smooth(0.405, 0.43, bind[:, 1]) * (bind[:, 2] < 0.03))
        spill = np.maximum(spill, (kind == "head") * smooth(0.938, 0.930, bind[:, 1]))
        spill = np.maximum(spill, (kind == "head") * smooth(0.965, 0.955, bind[:, 1]) * smooth(-0.03, 0.01, blue))
        spill = np.maximum(spill, np.isin(kind, SKIN) * smooth(0.03, 0.08, blue))
        spill = np.maximum(spill, np.isin(kind, ("dome", "button", "bill")) * smooth(0.55, 0.40, warm) * smooth(0.40, 0.50, c[:, 1]))
        spill = np.maximum(spill, (kind == "shirt") * smooth(0.06, 0.12, blue) * smooth(0.40, 0.30, c[:, 1]))
        spill = np.maximum(spill, np.isin(kind, HAIR) * (1 - smooth(0.22, 0.36, warm)))
        spill = np.maximum(spill, (kind == "neck") * smooth(0.55, 0.65, warm))
        spill = np.maximum(spill, np.isin(kind, ("arm",)) * smooth(0.26, 0.16, c.max(1)))
        c = tone(c)
        # Sunset on hair becomes plain auburn sheen.
        m = np.isin(kind, HAIR)
        r = np.maximum(c[m].max(1), 1e-3)
        c[m] *= (np.minimum(r, 0.70 + 0.25 * np.maximum(r - 0.70, 0)) / r)[:, None]
        c[m] += (c[m, :1] * [0.92, 0.50, 0.38] - c[m]) * (0.30 + 0.5 * smooth(0.50, 0.75, r))[:, None]
        return c, sure * (1 - glow) * (1 - np.clip(spill, 0, 1))


_near = None


def on_face(v, z):
    """Depth of the face at a height and a side."""
    global _near
    if _near is None:
        g = body.sculpt(0, True)
        p = next(q["grid"] for q in g.pieces if q["name"] == "head").reshape(-1, 3) - [0, 0, body.MIDDLE]
        _near = p[p[:, 0] > 0.0]
    d = (_near[:, 1] - np.asarray(v)[:, None]) ** 2 + (_near[:, 2] - np.asarray(z)[:, None]) ** 2 + 2e-6
    w = d**-1.5
    return (w * _near[:, 0]).sum(1) / w.sum(1)


# ---------------------------------------------------------------- what the picture does not show

RED, HOOD, BLUE, PLUM, WHITE, SHOE, SOLE = (0.58, 0.165, 0.170), (0.55, 0.49, 0.43), (0.31, 0.32, 0.47), (0.33, 0.265, 0.30), (0.74, 0.69, 0.69), (0.27, 0.225, 0.225), (0.70, 0.62, 0.56)


def weave(x, y, w, h):
    """The light and dark of a patch of the picture round 1."""
    image = TARGET[y : y + h, x : x + w].astype(float) / 255
    return np.clip(image / np.maximum(gaussian_filter(image, (11, 11, 0), mode="reflect"), 0.02), 0.5, 1.7)


SWATCH = {"cap": weave(395, 215, 80, 90), "hood": weave(265, 470, 70, 60), "vest": weave(330, 690, 80, 110), "trousers": weave(310, 990, 90, 50), "shoe": weave(180, 1360, 110, 40)}


def worn(c, name, x, y, amount=0.8):
    """The picture's own weave over plain paint, at the picture's scale."""
    swatch = SWATCH[name]
    h, w = swatch.shape[:2]
    fold = lambda v, n: np.clip(abs((v * 1000 + n) % (2 * n) - n), 1, n - 2)
    q = sample(swatch, fold(x + 0.018 * np.sin(y * 19 + 1.7 * np.sin(x * 21)), w), fold(y + 0.018 * np.sin(x * 23 + 1.3 * np.sin(y * 17)), h))
    c *= 1 + (q - 1) * amount


def strands(s, m, shade):
    """Auburn hair: fine lit strands along each lock, dark between them."""
    lock, (a, t), own = s.kind[m] == "lock", s.grid[m].T, s.number[m]
    around, run = np.where(lock, a * 8, a * 44), np.where(lock, t * 2.4, t * 3.0 + 0.6 * np.sin(a * 21))
    base = np.column_stack([around + 0.7 * np.sin(run * 2.2 + own), run, own * 3.7])
    broad, fine = np.clip(2.4 * rough(base, 0.9, 121), -1, 1), np.clip(2.2 * noise(base * [5.5, 0.8, 1], 1.0, 122), -1, 1)
    c = np.tile([0.44, 0.215, 0.145], (m.sum(), 1))
    mix(c, [0.66, 0.37, 0.25], smooth(0.05, 0.85, broad) * 0.75)
    mix(c, [0.23, 0.095, 0.065], smooth(0.0, -0.8, broad) * 0.75)
    mix(c, [0.76, 0.47, 0.32], smooth(0.35, 0.95, fine) * 0.45)
    mix(c, [0.16, 0.06, 0.045], smooth(-0.30, -0.95, fine) * 0.55)
    up = s.n[m][:, 1] * 0.45 + 0.55 * np.clip((s.n[m] * unit(s.p[m] - [-0.07, 1.07, 0])).sum(1), -1, 1)
    c *= (0.70 + 0.38 * smooth(-0.8, 0.9, up))[:, None]
    return c * np.asarray(shade)[:, None]


def tear(p):
    """Below 1 inside a hole of the trousers: a long one down his right thigh, a round one on his left knee."""
    out = np.full(len(p), 9.0)
    for y, z, tall, wide, slant in ((0.318, 0.150, 0.066, 0.036, -0.35), (0.296, -0.160, 0.050, 0.044, 0.25)):
        u, v = p[:, 2] - z - slant * (p[:, 1] - y), p[:, 1] - y
        ragged_ = 1 + 0.34 * noise(p, 45, 201) + 0.30 * noise(p, 120, 202)
        d = np.hypot(u / wide, v / tall) / ragged_
        out = np.where((p[:, 0] > (0.0 if z > 0 else -0.05)) & (d < out), d, out)
    return out


def holes(q, c):
    d = tear(q)
    raw = np.tile([0.40, 0.030, 0.035], (len(q), 1)) * (1 + 0.9 * noise(q * [1, 0.4, 1], 60, 203))[:, None]
    mix(raw, [0.50, 0.45, 0.35], smooth(0.05, 0.5, rough(q * [1, 0.45, 1], 34, 204) + 0.12 * (q[:, 2] > 0)) * 0.8)
    mix(raw, [0.17, 0.008, 0.012], smooth(-0.15, -0.6, rough(q * [1, 0.5, 1], 40, 205)) * 0.8)
    raw *= (0.35 + 0.65 * smooth(1.0, 0.70, d + 1.5 * np.maximum(q[:, 1] - 0.31, 0) / 0.05 * 0.2))[:, None]
    mix(c, [0.36, 0.06, 0.06], smooth(1.6, 1.1, d + 0.5 * rough(q, 30, 206)) * 0.7)
    # Loose pale threads stand round the edge and hang across it.
    mix(c, [0.74, 0.60, 0.52], smooth(1.16, 1.05, d + 0.6 * noise(q, 170, 207)) * 0.6)
    c += (raw - c) * smooth(1.06, 0.98, d)[:, None]
    mix(c, [0.70, 0.58, 0.50], smooth(0.25, 0.6, noise(q * [1, 0.16, 1], 190, 208)) * smooth(0.55, 0.85, d - 0.8 * (q[:, 1] - 0.29)) * smooth(1.04, 0.98, d) * 0.7)


def under(s):
    """Every piece painted all round in its own coordinates."""
    p, k, (x, y), (across, along) = s.p, s.kind, s.metres.T, s.grid.T
    c = np.zeros((len(p), 3))

    def on(names, paint):
        m = np.isin(k, names)
        if m.any():
            c[m] = paint(p[m], x[m], y[m], m)

    seam = dict(dark=(0.20, 0.03, 0.035), light=(0.80, 0.34, 0.30))

    def cap(q, x, y, m):
        c = hide(q, RED, 11, 0.35)
        worn(c, "cap", x, y, 0.3)
        shell = np.isin(k[m], ("dome", "bill"))
        # Old dirt has eaten dark patches into it.
        dirt = rough(q, 13, 13) + 0.2 * noise(q, 70, 14)
        mix(c, [0.24, 0.10, 0.085], shell * smooth(0.13, 0.20, dirt) * 0.85)
        mix(c, [0.36, 0.10, 0.10], smooth(0.05, 0.35, rough(q, 7, 15)) * 0.4)
        turn = np.arctan2(q[:, 2] - body.CAP[2], q[:, 0] - body.CAP[0])
        r = np.hypot(q[:, 2] - body.CAP[2], q[:, 0] - body.CAP[0])
        gap = ((turn + np.pi / 6) % (np.pi / 3) - np.pi / 6) * r
        on_dome = (k[m] == "dome") & (along[m] > 0.12)
        thread(c, np.where(on_dome, gap, 1), q[:, 1], **seam)
        for off in (-0.007, 0.007):
            thread(c, np.where(on_dome, gap + off, 1), q[:, 1], dark=(0.42, 0.06, 0.07), light=(0.82, 0.38, 0.34))
        thread(c, np.where(on_dome & (abs(turn) > body.ARCH), q[:, 1] - body.rim(turn) - 0.014, 1), x, **seam)
        # An eyelet in each panel.
        hole = np.hypot(((turn % (np.pi / 3)) - np.pi / 6) * r, q[:, 1] - 1.222)
        mix(c, [0.40, 0.06, 0.07], on_dome * smooth(0.011, 0.008, hole))
        mix(c, [0.08, 0.02, 0.02], on_dome * smooth(0.005, 0.0035, hole))
        # Rows of stitching on the bill.
        for at in (0.25, 0.40, 0.55, 0.70, 0.90):
            thread(c, np.where(k[m] == "bill", (along[m] - at) * 0.16, 1), x, **seam)
        inner = (k[m] == "dome") & (along[m] < 0.10)
        return c * np.where(inner, 0.45, 1)[:, None]

    on(("dome", "button", "bill"), cap)

    def strap(q, x, y, m):
        c = hide(q, (0.42, 0.09, 0.09), 17, 0.4)
        t = across[m]
        for at in (0.18, 0.34, 0.50, 0.66, 0.82):
            d = np.hypot((t - at) * 0.17, q[:, 1] - body.rim(np.arctan2(q[:, 2], q[:, 0] - body.CAP[0])) - 0.009)
            mix(c, [0.13, 0.05, 0.05], smooth(0.0075, 0.006, d))
            mix(c, [0.62, 0.56, 0.52], smooth(0.0050, 0.0035, d))
        return c

    on(("strap",), strap)
    on(("inside",), lambda q, x, y, m: np.tile([0.13, 0.06, 0.05], (len(q), 1)))

    def shirt(q, x, y, m):
        c = cloth(q, x, y, WHITE, 1, 0.03, 0.12)
        crease(c, np.sin(q[:, 2] * 42 + 6 * q[:, 1] + 6 * noise(q, 5, 3)), 0.10, 0.05)
        blood(c, q, 7, 0.20, 0.9)
        thread(c, q[:, 1] - 0.512, x, dark=(0.38, 0.28, 0.28), light=(0.86, 0.80, 0.80))
        bare = smooth(0.868, 0.878, q[:, 1])
        c += (skin(q, 31) * 0.8 - c) * bare[:, None]
        return c

    on(("shirt",), shirt)

    def vest(q, x, y, m):
        c = cloth(q, x, y, BLUE, 21, 0.05, 0.10)
        worn(c, "vest", x, y, 0.35)
        mix(c, [0.36, 0.25, 0.32], smooth(0.70, 0.50, q[:, 1] + 0.16 * rough(q, 8, 22)) * 0.45)
        crease(c, np.sin(q[:, 2] * 38 + 9 * q[:, 1] + 6 * noise(q, 5, 23)) * smooth(0.84, 0.74, q[:, 1]) * smooth(-0.4, 0.5, noise(q, 6, 24)), 0.09, 0.05)
        blood(c, q, 25, 0.30, 0.7)
        # Behind: a yoke, folds from the shoulder blades, grime, and three claw marks torn through to the shirt.
        back = smooth(0.02, -0.06, q[:, 0])
        crease(c, back * np.sin(q[:, 2] * 15 * (1.6 - q[:, 1]) + 7 * q[:, 1] + 7 * noise(q, 6, 28)) * smooth(-0.3, 0.4, noise(q, 5, 32)), 0.13, 0.07)
        mix(c, [0.17, 0.12, 0.14], back * smooth(0.10, 0.55, rough(q * [1, 0.7, 1], 9, 29)) * 0.75)
        mix(c, [0.44, 0.10, 0.10], back * smooth(0.12, 0.40, rough(q * [1, 0.5, 1], 13, 30)) * smooth(0.80, 0.66, q[:, 1]) * 0.8)
        for i in range(3):
            u = q[:, 2] - 0.045 + 0.042 * i + 0.45 * (q[:, 1] - 0.66)
            long = smooth(0.105, 0.075, abs(q[:, 1] - 0.665 + 0.012 * i))
            wide = 0.0085 * long * (1 + 0.8 * noise(q, 70, 31 + i))
            mix(c, [0.62, 0.52, 0.52], back * smooth(wide + 0.008, wide + 0.003, abs(u)) * long * 0.8)
            mix(c, [0.30, 0.03, 0.035], back * smooth(wide + 0.002, wide - 0.002, abs(u)) * long)
        pale = dict(dark=(0.12, 0.09, 0.14), light=(0.62, 0.55, 0.60))
        thread(c, q[:, 1] - 0.532, x, **pale)
        thread(c, np.where(q[:, 0] < 0, q[:, 1] - 0.752 - 0.10 * abs(q[:, 2]), 1), q[:, 2], **pale)
        # Zip: a dark tape with brass teeth down both edges.
        edge = np.minimum(across[m], 1 - across[m]) * 0.95
        mix(c, [0.11, 0.08, 0.09], smooth(0.024, 0.020, edge))
        mix(c, [0.80, 0.62, 0.38], smooth(0.018, 0.015, edge) * smooth(0.004, 0.006, edge) * smooth(-0.35, 0.05, np.sin(q[:, 1] * 560 + np.pi * (across[m] > 0.5))))
        mix(c, [0.55, 0.46, 0.42], smooth(0.012, 0.004, along[m] + 0.02 * noise(q, 90, 26)) * 0.6)
        return c

    on(("vest",), vest)
    on(("lining",), lambda q, x, y, m: cloth(q, x, y, (0.28, 0.23, 0.29), 9) * 0.8)

    def hood(q, x, y, m):
        c = cloth(q, x, y, HOOD, 41, 0.06, 0.25)
        worn(c, "hood", x, y, 0.3)
        t = along[m]
        crease(c, np.sin(t * 22 + 3 * np.sin(across[m] * 19) + 5 * noise(q, 6, 43)), 0.07, 0.04)
        thread(c, (t - 0.30) * 0.25, x, dark=(0.26, 0.20, 0.17), light=(0.72, 0.65, 0.58))
        blood(c, q, 45, 0.26, 0.7)
        behind = smooth(-0.10, -0.18, q[:, 0])
        crease(c, behind * np.sin(q[:, 1] * 70 + 26 * abs(q[:, 2]) + 5 * noise(q, 7, 46)), 0.22, 0.12)
        mix(c, [0.27, 0.21, 0.17], smooth(0.02, 0.5, rough(q, 11, 47)) * 0.7)
        thread(c, np.where(behind > 0.3, q[:, 2], 1), q[:, 1], dark=(0.20, 0.15, 0.13), light=(0.70, 0.62, 0.54))
        return c * (1 - 0.55 * smooth(0.20, 0.05, t) - 0.4 * smooth(0.88, 0.97, t))[:, None]

    on(("hood",), hood)

    def cord(q, x, y, m):
        c = np.tile([0.46, 0.075, 0.08], (len(q), 1))
        twist = np.sin(along[m] * 75 + np.where((across[m] * 2) % 1 < 0.5, 1, -1) * ((across[m] * 4) % 1) * 3)
        return c * (0.80 + 0.32 * np.clip(1.5 * twist, -1, 1))[:, None] * (1 - 0.35 * smooth(0.86, 0.95, along[m]))[:, None]

    on(("cord",), cord)
    on(("pull",), lambda q, x, y, m: np.tile([0.40, 0.31, 0.22], (len(q), 1)) * (0.8 + 0.5 * noise(q, 90, 27))[:, None])

    def rag(q, x, y, m):
        c = cloth(q, x, y, (0.53, 0.46, 0.39), 51, 0.06, 0.30)
        worn(c, "hood", x, y, 0.3)
        crease(c, np.sin(along[m] * 30 + 3 * np.sin(across[m] * 12.6) + 5 * noise(q, 9, 52)), 0.24, 0.12)
        blood(c, q, 53, 0.10, 0.85)
        edge = np.where(k[m] == "roll", np.minimum(abs(along[m] - 0.12), abs(along[m] - 0.80)), abs(along[m] - 0.62))
        fringe = smooth(0.09, 0.02, edge + 0.06 * noise(q, 120, 54))
        mix(c, np.where((k[m] == "torn")[:, None], [0.80, 0.42, 0.22], [0.66, 0.50, 0.38]), fringe * np.where(k[m] == "torn", 0.85, 0.5))
        crease(c, fringe * np.clip(1.6 * noise(np.column_stack([across[m] * 1.1, along[m] * 0.12, 0 * x]), 130, 55), -1, 1), 0.34, 0.16)
        return c * (1 - 0.65 * np.where(k[m] == "torn", smooth(0.70, 0.90, along[m]), smooth(0.86, 0.96, along[m])))[:, None]

    on(("roll", "torn"), rag)

    def arm(q, x, y, m):
        c = skin(q, 61)
        blood(c, q * [1.2, 0.7, 1.2], 63, 0.24, 0.75)
        return c * (1 - 0.45 * smooth(0.14, 0.02, along[m]))[:, None]

    on(("arm",), arm)

    def claw(q, x, y, m):
        c = skin(q, 71, 0.05)
        finger, t = k[m] == "finger", along[m]
        for at in (0.42, 0.68):
            mix(c, [0.36, 0.27, 0.18], finger * line(t - at + 0.05 * noise(q, 60, 72), 0.016) * 0.3)
        # Bones and veins under thin skin, grime between the fingers.
        mix(c, [0.40, 0.36, 0.26], smooth(0.0, 0.7, np.sin(across[m] * 44 + 5 * noise(q, 20, 75))) * ~finger * smooth(0.3, 0.7, t) * 0.45)
        mix(c, [0.36, 0.38, 0.33], line(rough(q, 16, 76), 0.05) * 0.45)
        mix(c, [0.30, 0.20, 0.14], smooth(0.05, 0.4, rough(q, 20, 77)) * 0.5)
        blood(c, q, 74, 0.20, 0.7)
        mix(c, [0.50, 0.14, 0.11], finger * smooth(0.74, 0.92, t) * 0.55)
        back = finger * smooth(0.45, 0.72, s.n[m] @ np.array([0.80, 0.55, 0.2]))
        mix(c, [0.30, 0.07, 0.06], back * smooth(0.74, 0.77, t) * smooth(0.97, 0.94, t) * 0.9)
        mix(c, [0.70, 0.42, 0.36], back * smooth(0.78, 0.80, t) * smooth(0.94, 0.91, t))
        return c

    on(("hand", "finger"), claw)

    def trousers(q, x, y, m):
        h, a = q[:, 1], across[m]
        c = cloth(q, x, y, PLUM, 81, 0.05, 0.20)
        worn(c, "trousers", x, y, 0.7)
        crease(c, np.sin(h * 75 + 2.6 * np.sin(a * 12.6 + 1) + 8 * noise(q, 5, 82)) * smooth(0.36, 0.22, h), 0.22, 0.12)
        crease(c, np.sin(h * 26 + a * 9 + 5 * noise(q, 5, 83)), 0.10, 0.06)
        pale = dict(dark=(0.13, 0.09, 0.10), light=(0.58, 0.46, 0.42))
        for at in (0.25, 0.75):
            thread(c, np.where((k[m] == "leg") & (abs(a - at) < 0.1), (a - at) * 0.6, 1), y, **pale)
        thread(c, np.where((k[m] == "seat"), q[:, 2], 1), h, **pale)
        # Back pockets.
        z = abs(q[:, 2]) - 0.098
        pocket = np.maximum(abs(z) / 0.050, abs(h - 0.440 + 0.10 * abs(z)) / 0.045)
        thread(c, np.where((q[:, 0] < -0.06) & (h > 0.37), (pocket - 1) * 0.045, 1), h + q[:, 2], **pale)
        blood(c, q, 85, 0.36, 0.6)
        holes(q, c)
        mix(c, [0.50, 0.38, 0.32], smooth(0.012, 0.0, abs(along[m] - 0.905) * 0.45 + 0.01 * noise(q, 110, 86)) * (k[m] == "leg") * 0.6)
        return c * np.where(k[m] == "leg", 1 - 0.6 * smooth(0.935, 0.98, along[m]), 1.0)[:, None]

    on(("leg", "seat"), trousers)

    def shoe(q, x, y, m):
        side = np.where(s.side[m] > 0, 1, -1)
        c = hide(q, SHOE, 91, 0.45)
        worn(c, "shoe", x, y, 0.4)
        ahead, h = np.zeros(len(q)), q[:, 1]
        for one in (1, -1):
            u, a = side == one, body.SPLAY[one]
            d = q[u] - body.ANKLE[one]
            ahead[u] = d[:, 0] * np.cos(a) + d[:, 2] * np.sin(a)
        pale = dict(dark=(0.10, 0.07, 0.07), light=(0.55, 0.44, 0.40))
        upper = k[m] == "shoe"
        for d in (ahead + 0.045 - 0.45 * (h - 0.12), ahead - 0.125 + 0.50 * (h - 0.09), np.where(ahead < 0.10, h - 0.155 + 0.25 * ahead, 1)):
            thread(c, np.where(upper, d, 1), h + ahead, **pale)
        blood(c, q, 93, 0.36, 0.7)
        # The pale flash on each side.
        u = (ahead + 0.035) / 0.125
        curve = h - 0.074 - 0.050 * np.clip(u, 0, 1) ** 1.6
        wide = 0.017 * np.clip(1 - u, 0, 1) ** 0.7 + 0.001
        flash = upper * (u > 0.0) * (u < 1.0) * (h < 0.15)
        mix(c, [0.13, 0.09, 0.09], flash * smooth(wide + 0.005, wide + 0.002, abs(curve)))
        mix(c, [0.76, 0.66, 0.60], flash * smooth(wide + 0.001, wide - 0.001, abs(curve)))
        return c * np.where(upper, 1 - 0.65 * smooth(0.86, 0.95, along[m]), 1)[:, None]

    on(("shoe", "tongue"), shoe)

    def sole(q, x, y, m):
        c = hide(q, SOLE, 97, 0.5)
        mix(c, [0.30, 0.19, 0.15], smooth(0.020, 0.002, q[:, 1] + 0.012 * noise(q, 40, 98)) * 0.6)
        mix(c, [0.36, 0.26, 0.22], line(q[:, 1] - 0.044, 0.004) * 0.7)
        mix(c, [0.45, 0.35, 0.30], line(q[:, 1] - 0.016, 0.003) * 0.4)
        blood(c, q, 99, 0.32, 0.6)
        return c

    on(("sole",), sole)
    on(("lace",), lambda q, x, y, m: cloth(q, x, y, (0.62, 0.55, 0.50), 88, 0.05, 0.15))
    lift = np.where(k == "mop", 0.72, 0.90 + 0.22 * ((s.number * 0.618) % 1))
    on(HAIR, lambda q, x, y, m: strands(s, m, lift[m]))
    on(("head",), lambda q, x, y, m: skin(q * 1.2, 131))
    on(("ear",), lambda q, x, y, m: skin(q * 1.2, 133, 0.35) * (1 - 0.45 * smooth(0.60, 0.95, along[m]))[:, None])
    on(("neck",), lambda q, x, y, m: skin(q, 135, 0.05) * (0.30 + 0.30 * smooth(0.92, 0.86, q[:, 1]))[:, None])
    # Shade where cloth and limbs lie close.
    pit = np.isin(k, ("vest", "arm")) * smooth(0.10, 0.04, np.linalg.norm(np.column_stack([p[:, 0] + 0.04, p[:, 1] - 0.72, abs(p[:, 2]) - 0.19]), axis=1))
    crotch = np.isin(k, ("leg", "seat")) * smooth(0.065, 0.015, abs(p[:, 2])) * smooth(0.50, 0.42, p[:, 1])
    hem = np.isin(k, ("leg", "seat")) * smooth(0.475, 0.51, p[:, 1])
    c *= (1 - np.maximum.reduce([0.42 * pit, 0.25 * crotch, 0.42 * hem]))[:, None]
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
    u, q = s.p[m] - [0, 0, body.MIDDLE], c[m]
    z, h, front = abs(u[:, 2]), u[:, 1], u[:, 0] > 0.0
    slant = h - EYE[0] - 0.24 * (z - EYE[1])
    ball = np.hypot((z - EYE[1]) / BALL[0], slant / BALL[1])
    mix(q, [0.24, 0.07, 0.08], smooth(1.70, 1.10, ball) * front * 0.65)
    mix(q, [0.98, 0.09, 0.05], smooth(1.0, 0.82, ball) * front)
    mix(q, [1.0, 0.42, 0.28], smooth(0.62, 0.15, ball) * front)
    # Hair stands in the cap's opening, over the strap.
    hair = np.tile([0.34, 0.165, 0.11], (len(u), 1)) * (1 + 0.9 * noise(u * [1, 0.12, 1] + [0, 0, 1] * (0.02 * np.sin(h * 45))[:, None], 190, 3) + 0.7 * noise(u * [1, 0.15, 1], 75, 4))[:, None]
    q += (hair - q) * smooth(1.148, 1.153, h)[:, None]
    # Under the cap's edge at the temples.
    q += (hair - q) * (smooth(0.066, 0.080, z) * smooth(1.098, 1.114, h + 0.02 * noise(u, 60, 7)))[:, None]
    # Sideburns and nape.
    q += (hair - q) * np.maximum(smooth(-0.075, -0.095, u[:, 0]) * smooth(0.96, 1.0, h), smooth(-0.018, -0.036, u[:, 0] + 0.02 * noise(u, 60, 5)) * smooth(1.055, 1.080, h + 0.03 * noise(u, 50, 6)))[:, None]
    # The nose is lit by the evening.
    mix(q, [0.60, 0.52, 0.41], np.exp(-((h - 1.056) / 0.012) ** 2 - (z / 0.016) ** 2) * front * 0.5)
    c[m] = q


def trims(s, c):
    """Things the picture shows once: the torn thigh and knee keep their fringe, dead skin its green."""
    m = np.isin(s.kind, SKIN)
    q = c[m]
    pale = smooth(0.70, 0.84, q[:, 1] / np.maximum(q[:, 0], 0.05)) * smooth(0.10, 0.25, q[:, 1])
    h = s.kind[m] == "head"
    u = s.p[m][h] - [0, 0, body.MIDDLE]
    pale[h] *= 1 - smooth(1.30, 1.10, body.mouth(u[:, 2] / MOUTH[1], (u[:, 1] - MOUTH[0]) / MOUTH[2])) * (u[:, 0] > 0)
    c[m] = q * (1 + (np.array([0.92, 0.98, 0.96]) - 1) * pale[:, None])


def project(s, view):
    """The picture over the paint underneath, matched to each other piece kind by piece kind."""
    base = under(s)
    (own, a), (twin, b) = view.own, view.twin
    fixed = np.isin(s.kind, ("stub", "lace", "lining", "inside", "cord", "strap", "button", "tongue", "pull"))
    a, b = np.where(fixed, 0, a), np.where(fixed | np.isin(s.kind, HAIR + ("finger", "hand", "neck", "shirt")), 0, b)
    u = s.p - [0, 0, body.MIDDLE]
    head = (s.kind == "head") & (u[:, 0] > 0)
    a = np.where(head & (body.mouth(u[:, 2] / MOUTH[1], (u[:, 1] - MOUTH[0]) / MOUTH[2]) < 1.4), np.maximum(a, 0.98), a)
    # Hood lies over the far side of his chin in the picture.
    chin = head & (u[:, 1] < 0.965) & (u[:, 2] < 0) & (body.mouth(u[:, 2] / MOUTH[1], (u[:, 1] - MOUTH[0]) / MOUTH[2]) > 1.25)
    a = np.where(chin, a * 0.05, a)
    # The torn thigh is his right one's alone; behind, both legs are plain.
    b = np.where((s.kind == "leg") & (s.n[:, 0] > 0.2), b * 0.5, b)
    # The torn holes are painted on the knees themselves: seen through the picture they smear.
    whole = np.where(s.kind == "leg", smooth(1.7, 2.2, tear(s.p)), 1)
    # Its blood runs elsewhere on these legs.
    whole *= np.where(s.kind == "leg", smooth(0.62, 0.72, own[:, 1] / np.maximum(own[:, 0], 0.03)), 1)
    a, b = a * whole, b * whole
    share = b * (1 - a)
    seen = a + share
    shown = (own * a[:, None] + twin * share[:, None]) / np.maximum(seen, 1e-6)[:, None]
    for names in [("leg", "seat"), ("head", "ear"), ("shirt",), ("vest",), ("hood",), ("roll", "torn"), ("hand", "finger"), ("arm",), ("shoe",), ("sole",), HAIR, ("neck",), ("dome", "bill")]:
        m = np.isin(s.kind, names)
        good = m & (seen > 0.7)
        if names[0] in ("head", "arm", "hand", "neck"):
            good &= (shown[:, 1] > 0.86 * shown[:, 0]) & (shown.sum(1) > 0.6)
        if names[0] in ("vest", "leg", "roll", "hood"):
            good &= shown[:, 1] > 0.62 * shown[:, 0]
        if names[0] in ("vest", "leg"):
            good &= (shown[:, 2] > shown[:, 1]) & (shown[:, 1] > 0.68 * shown[:, 0])
        if good.sum() < 200:
            continue
        gain = np.median(shown[good], 0) / np.maximum(np.median(base[good], 0), 0.02)
        print(names[0], int(good.sum()), gain.round(2))
        gain = np.clip(gain, 0.6, 1.5)
        if names[0] == "neck":
            continue  # It stays in the shade of the hood.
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
        if names[0] in ("hand", "arm"):
            gain = gain * [0.74, 0.72, 0.72]
        if names[0] == "dome":
            gain = gain * [0.70, 0.62, 0.62]
        base[m] *= gain if names[0] not in HAIR else gain[0]
    c = base + (shown - base) * smooth(0.05, 0.70, seen)[:, None]
    # Sunset caught on the far side of cloth and leather is no stain.
    m = np.isin(s.kind, ("leg", "seat", "shoe", "vest")) & (tear(s.p) > 1.6)
    q = c[m]
    warm = smooth(0.24, 0.42, (q[:, 0] - q[:, 2]) / np.maximum(q[:, 0], 0.05)) * smooth(0.52, 0.62, q[:, 1] / np.maximum(q[:, 0], 0.05))
    c[m] += (q.mean(1, keepdims=True) * [1.10, 0.96, 0.94] - q) * warm[:, None] * 0.85
    # The game's light is brighter on these than the picture's evening.
    c[np.isin(s.kind, ("dome", "bill", "button"))] *= [0.90, 0.86, 0.86]
    c[np.isin(s.kind, ("shoe", "tongue"))] *= [0.84, 0.84, 0.80]
    c[np.isin(s.kind, ("hood", "roll", "torn"))] *= [0.88, 0.92, 0.90]
    return c


def finish(c, kind):
    """The game's flat midday light eats contrast and colour."""
    c = np.clip(c, 0, 1)
    grey = (c @ [0.3, 0.59, 0.11])[:, None]
    return np.clip(((grey + (c - grey) * np.where(np.isin(kind, HAIR), 1.0, 1.14)[:, None]) * 1.02 - 0.34) * 1.12 + 0.34, 0, 1)


def take_over(s, source, lod):
    """Coarse surfaces sit off LOD0's: hand them its finished colour. The face is laid flat onto its planes."""
    pool_kind = source["k"]
    for names in GROUPS:
        rows, pool = np.isin(s.kind, names), np.isin(pool_kind, names)
        if rows.any():
            _, pick = cKDTree(np.c_[source["p"][pool], source["n"][pool] * 0.03]).query(np.c_[s.p[rows], s.n[rows] * 0.03], k=5 if lod == 1 else 10)
            s.colour[rows] = source["c"][pool][pick].mean(1)
    # The cap's opening and its strap are only drawn on.
    m = s.kind == "dome"
    turn, up = np.arctan2(s.p[m, 2] - body.CAP[2], s.p[m, 0] - body.CAP[0]), s.p[m, 1]
    up = up - body.rim(turn)
    q = s.colour[m]
    gap = abs(turn) < body.ARCH * np.sqrt(np.clip(1 - (up / 0.066) ** 2, 0, 1))
    mix(q, [0.30, 0.15, 0.10], gap * (up > 0.020) * 1.0)
    mix(q, [0.36, 0.08, 0.08], (abs(turn) < body.ARCH) * (up <= 0.020) * 1.0)
    s.colour[m] = q
    m = s.kind == "head"
    u, w = s.p[m], source["p"]
    pool = pool_kind == "head"
    flat = lambda q: np.column_stack([np.arctan2(q[:, 2] - body.MIDDLE, q[:, 0] + 0.10) * 0.15, q[:, 1]])
    _, pick = cKDTree(flat(w[pool])).query(flat(u), k=4)
    s.colour[m] = source["c"][pool][pick].mean(1)
    s.colour[s.kind == "stub"] = [0.45, 0.05, 0.05]
    s.colour[s.kind == "inside"] = [0.13, 0.06, 0.05]
    m = s.kind == "finger"
    s.colour[m] += ([0.50, 0.14, 0.11] - s.colour[m]) * smooth(0.55, 0.95, s.grid[m, 1])[:, None] * 0.6
    s.colour[s.kind == "seat"] *= 0.7


def surface(lod):
    size = SIZE[lod]
    sculpted = body.sculpt(lod)
    points, faces, uv, weights, names, _, number = sculpted
    uv = np.column_stack([uv[:, 0], 1 - uv[:, 1]])[faces]
    s = kit.Spot(sculpted, uv, size)
    _, s.face, s.bary = kit.texels(faces, uv, size)
    middle = np.bincount(number, points[:, 2]) / np.bincount(number)
    s.side = np.where(middle > 0, 1, -1)[s.number]
    # Arms and legs are two shells each: count along the whole limb.
    t = s.grid[:, 1]
    for name, share, low in (("arm", 0.62, np.isin(s.number, [k for k in np.unique(number[names == "arm"]) if (names[number == k] == "arm").all() and np.ptp(weights[number == k][:, body.lofts.P["torso"]]) < 1e-6])), ("leg", 0.45, s.p[:, 1] < body.KNEE)):
        m = s.kind == name
        s.grid[m, 1] = np.where(low, share + (1 - share) * t, share * t)[m]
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
        kind = np.where(((s.kind == "roll") & (along > 0.84)) | ((s.kind == "shoe") & (along > 0.86)) | ((s.kind == "leg") & (along > 0.93)) | ((s.kind == "hood") & ((along < 0.2) | (along > 0.9))) | ((s.kind == "dome") & (along < 0.12)), "inner", s.kind)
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
        face[s.used] = (s.kind == "head") & (s.p[:, 0] > 0.0)
        texture += (soft - texture) * (1 - gaussian_filter(face, 3))[:, :, None]
        out = distance_transform_edt(~s.used)
        texture += (gaussian_filter(texture, (24, 24, 0)) - texture) * smooth(8, 14, out)[:, :, None]
        texture = np.clip(texture + 0.12 * (texture - gaussian_filter(texture, (1.6, 1.6, 0))), 0, 1)
    return sculpted, uv, texture


def sewn(sculpted):
    """Normals that run on over the seam between a limb's two shells."""
    lit, points, names, number = kit.shading(sculpted), sculpted[0], sculpted[4], sculpted[6]
    for name in ("arm", "leg"):
        rows = np.flatnonzero(names == name)
        for a, b in cKDTree(points[rows]).query_pairs(0.0016):
            a, b = rows[a], rows[b]
            if number[a] != number[b]:
                lit[a] = lit[b] = lit[a] + lit[b]
    return lit / np.maximum(np.linalg.norm(lit, axis=1), 1e-9)[:, None]


def paint(state):
    """Called by tools/blender/figures/surface_transfer.py per LOD, LOD0 first."""
    lod = int(str(state["atlas"]).split(".lod")[-1][0])
    (points, faces, _, weights, names, _, _), uv, texture = sculpted = surface(lod)
    size = len(texture)
    rgb = np.zeros((len(points), 3))
    rgb[faces.ravel()] = sample(texture, uv[:, :, 0].ravel() * size - 0.5, (1 - uv[:, :, 1].ravel()) * size - 0.5)
    CACHE.mkdir(parents=True, exist_ok=True)
    (CACHE / f"{KEY}.finish.lod{lod}.json").write_text(json.dumps(dict(normals=sewn(sculpted[0]).tolist(), stumps=body.stumps(lod))))
    order = np.argsort(-weights, axis=1)[:, :4]
    top = np.take_along_axis(weights, order, 1)
    state.update(points=points, faces=faces, uv=uv, texture=texture, rgb=rgb, indices=order, weights=top / top.sum(1, keepdims=True))
    return state
