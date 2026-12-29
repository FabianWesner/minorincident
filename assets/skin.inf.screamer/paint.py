"""Surface of the infected screamer: sculpt.py's body and an atlas that carries her target picture.

The suburban mother's painter does the work (skin.inf.suburban-mom/paint.py): projection, mirror twins, far tiers.
Here is what differs: the picture and its landmarks, what in it is evening light or another garment, and the paint of
her hoodie, shorts, bare legs and shoes where the picture does not show them.
"""

from pathlib import Path
import importlib.util
import json
import sys

import cv2
import numpy as np
from PIL import Image
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import distance_transform_edt, gaussian_filter
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules.pop("sculpt", None)
    spec.loader.exec_module(module)
    return module


body = load("screamer_sculpt", HERE / "sculpt.py")
base = load("mom_paint", HERE.parent / "skin.inf.suburban-mom/paint.py")
smooth, mix, line, noise, rough, sample, crease = base.smooth, base.mix, base.line, base.noise, base.rough, base.sample, base.crease
cloth, hide, thread, skin, blood, worn, weave = base.cloth, base.hide, base.thread, base.skin, base.blood, base.worn, base.weave
EYE, MOUTH, HAIR = body.EYE, body.MOUTH, base.HAIR

base.body, base.KEY, base.EYE, base.MOUTH = body, "inf.screamer", EYE, MOUTH
base.ROUND, base.INSIDE, base.FACE_FROM = body.ROUND, {"shoe": 0.86, "rib": 0.70}, -0.12
base.TARGET = TARGET = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB"))
base.H, base.W = H, W = TARGET.shape[:2]
base.SWATCH = {"red": weave(300, 480, 60, 60), "grey": weave(500, 560, 60, 60), "denim": weave(520, 800, 60, 40), "shoe": weave(560, 1225, 80, 40)}
base.GROUPS = [("trunk",), ("hood", "sack"), ("sleeve",), ("rib",), ("arm",), ("hand", "finger"), ("leg",), ("seat", "short", "fray"), ("shoe", "sole", "lace", "tongue"), ("lock", "shell"), ("neck",)]
# Spots of the face in upright head space (height, side) and in the picture.
base.FACE = [
    ((EYE[0], 0.070), (402, 277)), ((EYE[0], -0.070), (473, 268)), ((0.290, 0.104), (384, 277)), ((0.283, 0.036), (421, 281)), ((0.296, -0.100), (484, 262)), ((0.281, -0.040), (460, 279)),
    ((0.236, 0.0), (455, 295)), ((0.262, 0.0), (448, 275)), ((0.300, 0.0), (447, 250)), ((0.325, -0.055), (472, 240)), ((0.325, 0.055), (415, 252)),
    ((0.207, 0.0), (453, 315)), ((0.146, 0.0), (441, 338)), ((0.087, 0.0), (437, 364)), ((0.060, 0.0), (437, 377)), ((0.146, 0.052), (411, 344)), ((0.146, -0.052), (469, 330)),
    ((0.190, 0.040), (428, 325)), ((0.190, -0.040), (470, 315)), ((0.105, 0.040), (416, 359)), ((0.105, -0.040), (461, 355)), ((0.225, 0.095), (385, 312)), ((0.225, -0.095), (490, 296)), ((0.130, 0.085), (392, 345)), ((0.385, -0.05), (462, 205)),
]
RED, GREY, PALE, DENIM, WHITE = (0.66, 0.165, 0.14), (0.60, 0.565, 0.62), (0.66, 0.585, 0.565), (0.30, 0.275, 0.31), (0.70, 0.62, 0.59)
DEAD = np.array([0.76, 0.765, 0.80])  # Her hands are as dark and green as her face.
CLOTH = ("trunk", "hood", "sack", "sleeve", "rib", "short", "seat")


def picture():
    """The target with the figure's edge colours run out over the background."""
    mask = np.zeros(TARGET.shape[:2], np.uint8)
    cv2.setRNGSeed(1)
    cv2.grabCut(TARGET.copy(), mask, (92, 82, 925, 1238), np.zeros((1, 65)), np.zeros((1, 65)), 6, cv2.GC_INIT_WITH_RECT)
    inside = cv2.erode(((mask == 1) | (mask == 3)).astype(np.uint8), np.ones((5, 5), np.uint8))
    # The night behind her is bluer than any of her cloth in shade.
    r, _, b = TARGET.astype(float).transpose(2, 0, 1) / 255
    inside[(gaussian_filter(b - r, 1) > 0.045) & (gaussian_filter(r, 1) < 0.33)] = 0
    near = distance_transform_edt(inside == 0, return_distances=False, return_indices=True)
    return TARGET[tuple(near)].astype(float) / 255, gaussian_filter(inside.astype(float), 1.0)


class View(base.View):
    def look(self, p, n, s, bind):
        kind, q = s.kind, self.screen(p)
        way = self.eye - p
        far = np.linalg.norm(way, axis=1)
        facing = (n * way).sum(1) / far / np.maximum(np.linalg.norm(n, axis=1), 1e-9)
        x, y = np.clip(q[:, 0].astype(int), 0, W - 1), np.clip(q[:, 1].astype(int), 0, H - 1)
        hidden = smooth(0.016, 0.034, far - 1 / np.maximum(self.depth[y, x], 1e-6))
        sure = smooth(0.18, 0.50, facing) * (1 - hidden)
        to = q[:, :2].copy()
        m = kind == "head"
        spots = np.array([a for a, _ in base.FACE], float)
        on = np.column_stack([base.on_face(spots[:, 0], spots[:, 1]), spots])
        a = self.screen(np.column_stack([body.tipped(on), np.ones(len(on))]) @ body.MOVES["head"].T)[:, :2]
        move = np.array([b for _, b in base.FACE], float) - a
        self.drift = np.abs(move).max(0)
        up = body.upright(bind[m])
        to[m] += np.clip(RBFInterpolator(spots, move, kernel="thin_plate_spline", smoothing=1e-5)(up[:, 1:]), -40, 40) * smooth(0.02, 0.10, up[:, 0])[:, None]
        # Her hoodie reaches lower than where the picture's falls on it.
        m = kind == "trunk"
        to[m, 1] -= 1110 * (drawn(bind[m, 1]) - bind[m, 1])
        m = np.isin(kind, ("short", "seat"))
        to[m, 1] -= 770 * (np.interp(bind[m, 1], [0.560, 0.700], [0.606, 0.722]) - bind[m, 1])
        m = kind == "head"
        c = sample(self.picture, to[:, 0] - 0.5, to[:, 1] - 0.5)
        sure = sure * np.where(np.isin(kind, HAIR), 1, smooth(0.15, 0.7, sample(self.inside[:, :, None], to[:, 0], to[:, 1])[:, 0]))
        r, g, b = c.T
        warm = (r - b) / np.maximum(r, 0.05)
        # The evening's orange edge is light, not paint.
        plain = ~np.isin(kind, HAIR + ("head",))
        bare = np.isin(kind, ("leg", "arm", "hand", "finger", "neck"))
        drop = plain * np.where(bare, smooth(0.28, 0.40, warm) * np.where(kind == "leg", smooth(0.085, 0.13, g - b), smooth(0.12, 0.17, g - b)), smooth(0.42, 0.56, warm) * smooth(0.075, 0.13, g - b))
        # What hangs before a thing in the picture is not part of it.
        flesh = smooth(0.05, 0.09, g - b) * (1 - smooth(0.55, 0.70, warm))
        drop = np.maximum(drop, np.isin(kind, CLOTH) * flesh * smooth(0.3, 0.4, g))
        drop = np.maximum(drop, (kind == "leg") * (bind[:, 1] > 0.50) * smooth(0.02, -0.02, r - b - 0.06))
        drop = np.maximum(drop, (kind == "leg") * np.maximum(smooth(0.500, 0.525, bind[:, 1]), smooth(0.300, 0.275, bind[:, 1])))
        drop = np.maximum(drop, bare * smooth(0.04, 0.0, r - b))
        drop = np.maximum(drop, np.isin(kind, ("short", "seat")) * smooth(0.625, 0.650, bind[:, 1]))  # The hem hangs before the waistband.
        drop = np.maximum(drop, (kind == "sole") * smooth(0.24, 0.14, r))
        drop = np.maximum(drop, (kind == "neck") * smooth(1.6, 2.1, r / np.maximum(g, 0.05)))
        drop = np.maximum(drop, np.isin(kind, HAIR) * (1 - smooth(0.20, 0.34, warm)))
        drop = np.maximum(drop, np.isin(kind, HAIR) * smooth(0.13, 0.05, r))
        # A lock's shadow or a strand over the brow.
        high = np.zeros(len(c))
        high[m] = smooth(0.315, 0.335, up[:, 1])
        drop = np.maximum(drop, high * smooth(0.42, 0.50, warm))
        c = base.tone(c)
        m = np.isin(kind, HAIR)
        c[m] *= [0.76, 0.76, 0.80]
        top = np.maximum(c[m].max(1), 1e-3)
        c[m] *= (np.minimum(top, 0.58 + 0.25 * np.maximum(top - 0.58, 0)) / top)[:, None]
        c[m] += (c[m, :1] * [0.94, 0.53, 0.46] - c[m]) * (0.35 + 0.5 * smooth(0.45, 0.70, top))[:, None]
        return c, sure * (1 - drop)


def drawn(h):
    """A height on the hoodie, on the picture's shorter one."""
    return np.interp(h, body.WORN, body.DRAWN)


def ribs(c, across, count, m=1.0):
    """Knitted cuffs and hem: ridges along the arm."""
    crease(c, np.sin(across * 2 * np.pi * count) * m, 0.34, 0.12)


def drips(c, q, x, y, seed, share):
    """Blood that ran down the front."""
    run = np.column_stack([q[:, 0], y * 0.22, q[:, 2] + seed])
    mix(c, [0.40, 0.055, 0.055], smooth(0.18, 0.32, rough(run, 17, seed) + 0.15 * noise(q, 70, seed + 1)) * share)
    blood(c, q, seed + 3, 0.30, share)


def soiled(c, q, seed):
    """Worn red cloth: old blood has dried nearly black in ragged spots, the pile is rubbed pale between them."""
    mix(c, [0.25, 0.035, 0.04], smooth(0.16, 0.27, rough(q, 13, seed) + 0.22 * noise(q, 85, seed + 1)) * 0.75)
    mix(c, [0.82, 0.36, 0.30], smooth(0.20, 0.42, rough(q * [1, 0.5, 1], 24, seed + 2) + 0.15 * noise(q, 150, seed + 3)) * 0.45)
    crease(c, noise(q, 170, seed + 4) * 1.4, 0.16, 0.08)


def under(s):
    """Every piece painted all round in its own coordinates."""
    p, k, (x, y), (across, along) = s.p, s.kind, s.metres.T, s.grid.T
    c = np.zeros((len(p), 3))

    def on(names, paint):
        m = np.isin(k, names)
        if m.any():
            c[m] = paint(p[m], x[m], y[m], m)

    def knit(q, x, y, tint, seed, swatch):
        c = cloth(q, x, y, tint, seed, 0.05, 0.10)
        # Little of the red weave: its folds repeat as a pattern on wide cloth.
        worn(c, swatch, x, y, 0.2 if swatch == "red" else 0.6)
        crease(c, smooth(0.0, 0.4, rough(q * [1, 0.6, 1], 11, seed + 50)) * 2 - 1, 0.10, 0.07)
        return c

    def trunk(q, x, y, m):
        h, z = drawn(q[:, 1]), q[:, 2]
        c = knit(q, x, y, GREY, 1, "grey")
        mix(c, PALE, smooth(0.86, 0.74, h + 0.03 * noise(q, 7, 2)) * 0.8)
        crease(c, np.sin(h * 70 + 5 * np.sin(z * 14) + 6 * noise(q, 6, 3)) * smooth(0.86, 0.74, h), 0.16, 0.06)
        band = smooth(0.724, 0.716, h)
        ribs(c, across[m], 60, band)
        thread(c, h - 0.722, x, dark=(0.30, 0.20, 0.22), light=(0.74, 0.66, 0.66))
        drips(c, q, x, y, 5, 0.8)
        # Red raglan shoulders, a seam between.
        seam = abs(z) - np.interp(h, [0.84, 0.90, 0.96, 1.09], [0.300, 0.145, 0.128, 0.080])
        red = knit(q, x, y, RED, 9, "red")
        blood(red, q, 11, 0.40, 0.5)
        c += (red - c) * smooth(-0.002, 0.002, seam)[:, None]
        mix(c, [0.20, 0.06, 0.07], line(seam, 0.004) * 0.8)
        return c

    on(("trunk",), trunk)
    on(("lining",), lambda q, x, y, m: cloth(q, x, y, (0.34, 0.27, 0.28), 13) * 0.6)

    def hood(q, x, y, m):
        c = knit(q, x, y, RED, 21, "red")
        crease(c, np.sin(across[m] * 44 + 5 * noise(q, 7, 22)), 0.12, 0.06)
        blood(c, q, 23, 0.38, 0.55)
        soiled(c, q, 24)
        ring = k[m] == "hood"
        # The sack falls in folds from under the roll and is sewn down its middle.
        crease(c, np.cos(6 * np.arctan2(q[:, 2], -(q[:, 0] + 0.19)) + 2 * noise(q, 6, 24)) * ~ring * smooth(0.0, 0.3, along[m]), 0.12, 0.08)
        c *= (1 - 0.24 * smooth(1.030, 1.085, q[:, 1]) * ~ring - 0.14 * smooth(0.90, 1.0, along[m]) * ring)[:, None]
        # Dark inside and in the furrow between the rolls.
        dark = np.maximum(smooth(0.50, 0.24, along[m]), 0.55 * line(along[m] - 0.60, 0.10)) * ring
        mix(c, [0.16, 0.03, 0.035], dark * 0.8)
        thread(c, np.where(ring, (along[m] - 0.42) * 0.3, np.where(q[:, 0] < -0.19, q[:, 2], 1)), x, dark=(0.28, 0.05, 0.05), light=(0.80, 0.34, 0.28))
        return c

    on(("hood", "sack"), hood)

    def sleeve(q, x, y, m):
        t = along[m] + 0.02 * noise(q, 9, 31)
        c = knit(q, x, y, RED, 32, "red")
        blood(c, q, 33, 0.40, 0.5)
        soiled(c, q, 38)
        pale = knit(q, x, y, PALE, 34, "grey")
        # Old stripes, half worn off.
        for at, wide in ((0.655, 0.05), (0.76, 0.05), (0.90, 0.04)):
            mix(pale, [0.62, 0.15, 0.13], line(t - at, wide) * smooth(-0.25, 0.10, noise(q, 11, 35)) * 0.95)
        blood(pale, q, 36, 0.33, 0.6)
        c += (pale - c) * smooth(0.565, 0.59, t)[:, None]
        crease(c, np.sin(across[m] * 30 + 8 * t + 6 * noise(q, 7, 37)) * smooth(0.6, 0.3, t), 0.14, 0.07)
        crease(c, np.cos((along[m] - 0.60) * 2 * np.pi / 0.115) * smooth(0.55, 0.62, along[m]), 0.24, 0.08)
        return c

    on(("sleeve",), sleeve)

    def rib(q, x, y, m):
        c = knit(q, x, y, PALE, 41, "grey") * 0.92
        ribs(c, across[m], 26)
        blood(c, q, 42, 0.30, 0.6)
        return c * (1 - 0.65 * smooth(0.60, 0.75, along[m]))[:, None]

    on(("rib",), rib)

    def arm(q, x, y, m):
        c = skin(q, 51) * DEAD
        blood(c, q, 53, 0.28, 0.75)
        return c * (1 - 0.6 * smooth(0.34, 0.16, along[m]))[:, None]

    on(("arm",), arm)

    def claw(q, x, y, m):
        c = skin(q, 61) * DEAD
        finger, t = k[m] == "finger", along[m]
        # Sinews on the back of the hand, darker between the fingers and in the palm's hollow.
        crease(c, np.cos(across[m] * 2 * np.pi * 7 + noise(q, 30, 63)) * ~finger * smooth(0.25, 0.6, t), 0.16, 0.08)
        crease(c, np.cos(across[m] * 2 * np.pi) * finger + 0.4 * noise(q, 40, 64), 0.12, 0.08)
        for at in (0.40, 0.66):
            mix(c, [0.33, 0.29, 0.20], finger * line(t - at + 0.05 * noise(q, 60, 62), 0.018) * 0.3)
        # Knuckles and the bend of each finger stand out pale and raw, sinews run back to the wrist, hollows lie between them.
        lum = np.ones(len(q))
        for one in (1, -1):
            root = body.claw(one, body.PALM[one][0])
            for f in body.FINGERS[one][:4]:
                top, bend = body.claw(one, f[0]), body.claw(one, f[1])
                way = top - root
                run = np.clip(((q - root) @ way) / (way @ way), 0, 1)
                off = np.linalg.norm(q - root - run[:, None] * way, axis=1)
                lum += ~finger * smooth(0.25, 0.6, run) * (0.22 * line(off, 0.004) - 0.30 * line(off - 0.012, 0.005) * smooth(1.0, 0.8, run))
                for spot, wide in ((top, 0.017), (bend, 0.015)):
                    near = smooth(wide, wide * 0.35, np.linalg.norm(q - spot, axis=1))
                    lum += 0.34 * near
                    mix(c, [0.60, 0.36, 0.29], near * 0.35)
        # Each finger is round: dark below and where it leaves the hand.
        lum += 0.10 * rough(q, 45, 66) + finger * (0.20 * s.n[m][:, 1] - 0.40 * smooth(0.20, 0.0, t)) - 0.30 * ~finger * smooth(0.25, 0.0, t)
        for at in (0.36, 0.44, 0.62):
            lum -= finger * line(t - at + 0.03 * noise(q, 60, 62), 0.014) * 0.48
        c *= np.clip(lum, 0.62, 1.45)[:, None]
        blood(c, q, 65, 0.34, 0.6)
        # Long red nails: an oval bed on the back of each fingertip, the end of the nail beyond the flesh.
        back = np.zeros(len(q))
        for one in (1, -1):
            tips = [[body.claw(one, spot) for spot in f[:3]] for f in body.FINGERS[one]]
            here = np.flatnonzero(finger & (s.side[m] * one > 0))
            # Fingers are modelled in the order they are listed in.
            near = np.unique(s.number[m][here], return_inverse=True)[1]
            ups = []
            for a, b, e in tips:
                end = body.unit(e - b)
                up = b - (a + e) / 2
                ups.append((body.unit(up - end * (up @ end)), end))
            hand = body.unit(sum(u for u, _ in ups[:4]))
            for j, (up, end) in enumerate(ups):
                # The little finger and the thumb are too straight to tell their back by: they look as the hand does.
                up = up if 0 < j < 3 else up * 0.5 + hand
                up = body.unit(up - end * (up @ end))
                back[here[near == j]] = s.n[m][here[near == j]] @ up
        # The left thumb is short: its nail begins further down.
        near_thumb = np.zeros(len(q))
        near_thumb[here[near == 4]] = 0.14
        t = t + near_thumb * smooth(0.3, 0.5, t)
        bed = np.maximum(smooth(-0.05, 0.25, back - 0.9 * smooth(0.80, 0.70, t)) * smooth(0.695, 0.72, t), smooth(0.90, 0.93, t - near_thumb))
        mix(c, [0.24, 0.05, 0.04], finger * smooth(0.0, 0.45, bed) * 0.85)
        nail = finger * smooth(0.5, 0.9, bed)
        mix(c, [0.70, 0.085, 0.08], nail)
        mix(c, [0.90, 0.36, 0.32], nail * smooth(0.80, 0.97, back) * 0.5)
        return c

    on(("hand", "finger"), claw)

    def leg(q, x, y, m):
        h = q[:, 1]
        c = skin(q, 71, 0.45) * [1.10, 0.98, 0.90]
        mix(c, [0.60, 0.33, 0.26], smooth(0.045, 0.0, abs(h - 0.355)) * (s.n[m][:, 0] > 0) * 0.35)
        drips(c, q, x, y, 73, 0.75)
        mix(c, [0.36, 0.24, 0.17], smooth(0.30, 0.20, h + 0.03 * noise(q, 14, 75)) * 0.4)
        return c * (1 - 0.55 * smooth(0.545, 0.585, h) - 0.4 * smooth(0.235, 0.205, h))[:, None]

    on(("leg",), leg)

    def shorts(q, x, y, m):
        h, a, piece = q[:, 1], across[m], k[m]
        c = knit(q, x, y, DENIM, 81, "denim")
        crease(c, np.sin(y * 55 + 3 * np.sin(a * 12) + 7 * noise(q, 6, 82)), 0.14, 0.09)
        tan = dict(dark=(0.13, 0.11, 0.13), light=(0.62, 0.54, 0.48))
        thread(c, np.where((piece == "short") & (abs(a - 0.25) < 0.1), (a - 0.25) * 0.6, 1), y, **tan)
        z = abs(q[:, 2]) - 0.080
        pocket = np.maximum(abs(z) / 0.045, abs(h - 0.615 + 0.12 * abs(z)) / 0.036)
        thread(c, np.where(q[:, 0] < -0.03, (pocket - 1) * 0.04, 1), h + q[:, 2], **tan)
        thread(c, np.where(piece == "seat", q[:, 2], 1), h, **tan)
        # Worn pale towards the torn edge.
        mix(c, [0.56, 0.49, 0.47], smooth(0.80, 1.0, along[m] + 0.15 * noise(q, 40, 83)) * (piece == "short") * 0.7)
        blood(c, q, 84, 0.36, 0.6)
        return c

    on(("short", "seat"), shorts)

    def fray(q, x, y, m):
        c = cloth(q, x, y, (0.60, 0.51, 0.47), 89, 0.05, 0.25)
        crease(c, np.sin(x * 900 + 5 * noise(q, 45, 87)) * smooth(-0.7, 0.1, noise(q, 90, 86)), 0.60, 0.10)
        blood(c, q, 90, 0.32, 0.5)
        return c * (0.50 + 0.34 * smooth(0.1, 0.8, along[m]))[:, None] * (1 + 0.3 * noise(q, 60, 88))[:, None]

    on(("fray",), fray)

    def shoe(q, x, y, m):
        side = np.where(s.side[m] > 0, 1, -1)
        ahead, across, h = np.zeros(len(q)), np.zeros(len(q)), q[:, 1]
        for one in (1, -1):
            u, a = side == one, body.SPLAY[one]
            d = q[u] - body.FOOT[one]
            ahead[u], across[u] = d[:, 0] * np.cos(a) + d[:, 2] * np.sin(a), d[:, 2] * np.cos(a) - d[:, 0] * np.sin(a)
        upper = k[m] == "shoe"
        c = hide(q, WHITE, 91, 0.45)
        worn(c, "shoe", x, y, 0.3)
        red = hide(q, (0.58, 0.15, 0.13), 92, 0.5)
        # Red quarters and collar, a white toe cap, eyelet stay and flash.
        cap = ahead - 0.085 + 0.45 * (h - 0.06)
        stay = ahead - np.interp(h, [0.08, 0.13, 0.17, 0.24], [0.085, 0.070, 0.035, 0.015])
        flash = abs(h - 0.105 - 0.55 * (ahead + 0.02)) - 0.012
        # Behind: a pale heel counter and a pull strap up to the collar.
        heel = np.where(ahead < -0.03, np.minimum(np.maximum(ahead + 0.074 - 0.5 * np.maximum(h - 0.06, 0), h - 0.118), np.maximum(abs(across) - 0.013, ahead + 0.06)), 1)
        quarter = np.minimum.reduce([-cap, -stay, flash, heel])
        c += (red - c) * (upper * smooth(-0.0015, 0.0015, quarter))[:, None]
        seam = dict(dark=(0.26, 0.13, 0.12), light=(0.84, 0.76, 0.72))
        for d in (cap, np.where(cap < 0, stay, 1), np.where((cap < 0) & (stay < 0), flash, 1), np.where(stay < 0, h - 0.205 - 0.1 * abs(ahead), 1), np.where(ahead < -0.03, heel, 1)):
            thread(c, np.where(upper, d, 1), h + ahead, **seam)
        if (~upper).any():
            mix(c, [0.60, 0.50, 0.48], (~upper) * 0.4)
        blood(c, q, 93, 0.34, 0.8)
        mix(c, [0.36, 0.22, 0.16], smooth(0.10, 0.36, rough(q, 10, 96)) * 0.4)
        return c * np.where(upper, 1 - 0.65 * smooth(0.90, 0.97, along[m]), 1)[:, None]

    on(("shoe", "tongue"), shoe)

    def sole(q, x, y, m):
        c = hide(q, (0.63, 0.54, 0.50), 97, 0.5)
        mix(c, [0.30, 0.19, 0.14], smooth(0.024, 0.004, q[:, 1] + 0.010 * noise(q, 40, 98)) * 0.75)
        mix(c, [0.34, 0.22, 0.19], line(q[:, 1] - 0.036, 0.004) * 0.7)
        blood(c, q, 99, 0.30, 0.6)
        return c

    on(("sole",), sole)
    on(("lace",), lambda q, x, y, m: cloth(q, x, y, (0.66, 0.60, 0.57), 88, 0.05, 0.2))

    def string(q, x, y, m):
        c = cloth(q, x, y, (0.44, 0.115, 0.105), 101, 0.05, 0.2)
        crease(c, np.sin(y * 420 + across[m] * 6.3), 0.25, 0.08)
        mix(c, [0.62, 0.54, 0.46], smooth(0.90, 0.92, along[m]))
        return c

    on(("string",), string)

    def chain(q, x, y, m):
        c = np.tile([0.20, 0.15, 0.14], (len(q), 1))
        link = 0.5 - 0.5 * np.cos(along[m] * 12 * np.pi)
        mix(c, [0.44, 0.39, 0.36], smooth(0.35, 0.8, link))
        mix(c, [0.70, 0.64, 0.58], smooth(0.8, 1.0, link) * smooth(0.0, 0.6, s.n[m][:, 1]) * 0.7)
        return c

    on(("chain",), chain)
    lift = np.where(k == "liner", 0.70, np.where(k == "shell", 0.92, 0.90 + 0.22 * ((s.number * 0.618) % 1)))

    def locks(q, x, y, m):
        c = base.strands(s, m, lift[m]) * [0.74, 0.78, 1.0]
        # Each lock is many hairs: fine lines along it, dark where it dives under at its edges.
        lock, rim = k[m] == "lock", np.minimum(across[m], 1 - across[m])
        hairs = noise(np.column_stack([np.where(lock, across[m] * 46, across[m] * 300) + 1.5 * np.sin(along[m] * 5), along[m] * 2.2, s.number[m] * 3.1]), 1.0, 151)
        crease(c, hairs * 1.6, 0.30, 0.16)
        return c * (1 - 0.38 * lock * smooth(0.21, 0.33, rim))[:, None]

    on(HAIR, locks)
    on(("head",), lambda q, x, y, m: skin(q * 1.5, 131))
    on(("ear",), lambda q, x, y, m: skin(q * 1.5, 133, 0.25) * (1 - 0.45 * smooth(0.60, 0.95, along[m]))[:, None])

    def neck(q, x, y, m):
        c = skin(q, 135) * DEAD * 1.1
        # Sinews strain on both sides of the throat.
        crease(c, np.cos(across[m] * 2 * np.pi * 5) * smooth(1.07, 1.10, q[:, 1]), 0.22, 0.10)
        blood(c, q, 137, 0.34, 0.6)
        return c * (0.92 - 0.30 * smooth(1.15, 1.20, q[:, 1]) - 0.45 * smooth(1.040, 1.00, q[:, 1]))[:, None]

    on(("neck",), neck)
    # Shade where cloth and limbs lie close: under the arms and the hood, between the thighs, on the nape.
    pit = np.isin(k, ("trunk", "sleeve")) * smooth(0.12, 0.05, np.linalg.norm(np.column_stack([p[:, 0] + 0.03, p[:, 1] - 0.925, abs(p[:, 2]) - 0.150]), axis=1))
    crotch = np.isin(k, ("leg", "seat", "short")) * smooth(0.07, 0.02, abs(p[:, 2])) * smooth(0.68, 0.60, p[:, 1])
    nape = np.isin(k, ("hood", "sack")) * (p[:, 0] < -0.14) * smooth(1.10, 1.17, p[:, 1])
    lap = np.isin(k, ("seat", "short")) * smooth(0.612, 0.645, p[:, 1])
    c *= (1 - 0.42 * np.maximum.reduce([pit, crotch, nape, lap]))[:, None]
    m = k == "stub"
    q = np.array([0.34, 0.016, 0.020]) * (1 + 1.2 * rough(p[m], 34, 181))[:, None]
    mix(q, [0.55, 0.08, 0.07], smooth(0.05, 0.35, rough(p[m], 60, 183)) * 0.7)
    mix(q, [0.80, 0.68, 0.52], smooth(0.84, 0.88, along[m] + 0.2 * noise(p[m], 40, 184)) * 0.9)
    c[m] = q
    return c


def project(s, view):
    """The picture over the paint underneath, matched to each other piece kind by piece kind."""
    below = under(s)
    (own, a), (twin, b) = view.own, view.twin
    fixed = np.isin(s.kind, ("stub", "lace", "fray", "liner", "lining", "string", "chain", "hand", "finger", "arm"))
    a, b = np.where(fixed, 0, a), np.where(fixed | np.isin(s.kind, ("finger", "hand", "lock", "shell", "neck", "ear")), 0, b)
    # In the picture the hood's shade lies on the base of her throat, which a howl lays bare.
    a = np.where(s.kind == "neck", a * smooth(1.115, 1.150, s.p[:, 1]), a)
    # What the picture shows inside the hood is broken shade and blood: its lining is plain.
    lined = np.where(s.kind == "hood", smooth(0.44, 0.50, s.grid[:, 1]), s.kind != "sack")
    a, b = a * lined, b * lined
    # Seen aslant, the picture's shoe is a smear: its sides are painted.
    boot = np.isin(s.kind, ("shoe", "sole"))
    a, b = np.where(boot, smooth(0.60, 0.95, a), a), np.where(boot, 0, b)
    u = body.upright(s.p)
    face = (s.kind == "head") & (u[:, 0] > 0)
    lips = face & (body.mouth(u[:, 2] / MOUTH[1], (u[:, 1] - MOUTH[0]) / MOUTH[2]) < 1.4)
    a = np.where(lips, np.maximum(a, 0.98), a)
    # The fringe hangs before her right brow in the picture: that side takes the left one's.
    a = np.where(face & (u[:, 1] > 0.31) & (u[:, 2] > -0.01), a * smooth(0.325, 0.31, u[:, 1]), a)
    # Pouch, cords and blood on the chest are not mirrored.
    b = np.where((s.kind == "trunk") & (s.n[:, 0] > 0), b * smooth(0.07, 0.13, abs(s.p[:, 2])), b)
    share = b * (1 - a)
    seen = a + share
    shown = (own * a[:, None] + twin * share[:, None]) / np.maximum(seen, 1e-6)[:, None]
    for names in [("leg",), ("head", "ear"), ("trunk",), ("sleeve",), ("hood", "sack"), ("rib",), ("hand", "finger"), ("arm",), ("seat", "short"), ("shoe", "tongue"), ("sole",), ("lock", "shell"), ("neck",)]:
        m = np.isin(s.kind, names)
        good = m & (seen > 0.7)
        if good.sum() < 200:
            continue
        match = lambda q, w: np.clip(np.median(shown[q], 0) / np.maximum(np.median(below[w], 0), 0.02), 0.6, 1.5)
        gain = match(good, good)
        if names[0] == "head":
            # Skin goes on in the tone of the seen skin next to it.
            near_by = good & (shown[:, 1] > 0.78 * shown[:, 0]) & (shown.sum(1) > 0.35)
            rows, some = np.flatnonzero(m), np.flatnonzero(near_by)[:: max(1, near_by.sum() // 6000)]
            coarse = rows[::40]
            _, near = cKDTree(s.p[some]).query(s.p[coarse], k=150)
            local = np.median(shown[some][near], 1) / np.maximum(np.median(below[some][near], 1), 0.05)
            _, back = cKDTree(s.p[coarse]).query(s.p[rows], k=12)
            below[rows] *= np.clip(0.9 * local[back].mean(1) + 0.1 * gain, 0.5, 1.4)
            continue
        # Red and pale cloth are matched each to its own.
        red = lambda q: q[:, 0] > 1.7 * q[:, 1]
        if names[0] in ("trunk", "hood", "sleeve", "shoe"):
            tint = red(below)
            for part in (~tint, tint):
                there = good & part & (red(shown) == part)
                if there.sum() > 200:
                    # The hood lies in the last sun: it is as red as the sleeves.
                    dye = match(there, there) if names[0] != "hood" else dye
                    if names[0] == "trunk" and part is not tint:
                        dye = dye.mean() * np.array([1.02, 0.975, 1.03])  # Pale all round, not pink behind.
                    below[m & part] *= dye
            continue
        below[m] *= gain
    return below + (shown - below) * smooth(0.05, 0.70, seen)[:, None]


def trims(s, c):
    """Hair shades the brow and grows from it; dead skin is green above the hoodie."""
    m = s.kind == "head"
    u, q = body.upright(s.p[m]), c[m]
    edge = u[:, 1] - 0.415 + 0.10 * smooth(0.03, 0.13, abs(u[:, 2])) + 0.010 * np.sin(u[:, 2] * 210 + 3 * np.sin(u[:, 2] * 60))
    mix(q, [0.20, 0.11, 0.09], smooth(-0.045, 0.0, edge) * 0.45)
    mix(q, [0.19, 0.085, 0.07], smooth(-0.006, 0.010, edge))
    mix(q, [0.19, 0.085, 0.07], smooth(-0.03, -0.07, u[:, 0]))
    # The picture's lips end at the mouth: beyond, its red runs over a cheek it hardly sees.
    ring = body.mouth(u[:, 2] / MOUTH[1], (u[:, 1] - MOUTH[0]) / MOUTH[2])
    beside = smooth(1.10, 1.22, ring) * smooth(4.0, 3.0, ring) * smooth(0.205, 0.185, u[:, 1]) * smooth(0.026, 0.040, abs(u[:, 2]))
    red = beside * smooth(1.10, 1.35, q[:, 0] / np.maximum(q[:, 1], 0.04))
    grey = (0.16 + 0.55 * (q @ [0.3, 0.59, 0.11]))[:, None]
    q += (grey * np.array([1.08, 1.02, 0.80]) - q) * red[:, None]
    c[m] = q
    pouch(s, c)
    # Bare legs: only blood is red. What the sunset and its shade tint pink and violet is warm skin.
    m = s.kind == "leg"
    q = c[m]
    wet = smooth(1.85, 2.35, q[:, 0] / np.maximum(q[:, 1], 0.04))[:, None]
    c[m] = q * wet + (0.12 + 0.80 * (q @ [0.3, 0.59, 0.11]))[:, None] * np.array([1.21, 0.95, 0.77]) * (1 - wet)
    knees(s, c)
    # No blood on the shorts is brighter than what has dried there.
    m = np.isin(s.kind, ("short", "seat"))
    c[m] *= 1 - 0.55 * (smooth(0.40, 0.60, c[m][:, 0]) * smooth(1.7, 2.4, c[m][:, 0] / np.maximum(c[m][:, 1], 0.04)))[:, None]
    m = np.isin(s.kind, ("head", "ear", "neck", "arm", "hand", "finger"))
    q = c[m]
    pale = smooth(0.70, 0.84, q[:, 1] / np.maximum(q[:, 0], 0.05)) * smooth(0.10, 0.25, q[:, 1])
    h = s.kind[m] == "head"
    u = body.upright(s.p[m][h])
    pale[h] *= 1 - smooth(1.30, 1.10, body.mouth(u[:, 2] / MOUTH[1], (u[:, 1] - MOUTH[0]) / MOUTH[2])) * (u[:, 0] > 0.04)
    c[m] = q * (1 + (base.GREEN - 1) * pale[:, None])
    # Throat, arms and hands are of the same flesh as her face: its hue, their own light and shade.
    light = np.array([0.3, 0.59, 0.11])
    u = body.upright(s.p)
    seen = (s.kind == "head") & (u[:, 0] > 0.03) & (u[:, 1] > 0.09) & (u[:, 1] < 0.36) & (c[:, 1] > 0.88 * c[:, 0]) & (c[:, 1] > 0.2)
    flesh = np.median(c[seen], 0)
    for names in (("neck",), ("arm", "hand", "finger")):
        m = np.isin(s.kind, names)
        q = c[m]
        bare = smooth(1.75, 1.35, q[:, 0] / np.maximum(q[:, 1], 0.04))
        level = np.median(q[bare > 0.5] @ light) / (flesh @ light)
        c[m] = q + ((q @ light / (flesh @ light) / level)[:, None] * flesh * (0.97 if names == ("neck",) else np.array([1.02, 1.10, 1.30])) - q) * (0.80 * bare)[:, None]
    # What of the hoodie's neck and shoulders shows inside the hood is as dark as the lining round it.
    m, lining = np.isin(s.kind, ("trunk", "sleeve", "sack")), (s.kind == "hood") & (s.grid[:, 1] < 0.30)
    c[m] += (np.median(c[lining], 0) - c[m]) * (smooth(1.055, 1.070, s.p[m][:, 1]) * smooth(-0.020, -0.034, s.p[m][:, 0]) * smooth(0.125, 0.110, abs(s.p[m][:, 2])) * smooth(-0.235, -0.215, s.p[m][:, 0]))[:, None]
    # Her nape lies in the hair's shade.
    m = s.kind == "neck"
    c[m] += (np.array([0.17, 0.085, 0.07]) - c[m]) * (0.85 * smooth(0.015, -0.010, body.raised(s.p[m])[:, 0]))[:, None]
    # Hair she turns away from the picture is as dark as what it shows, darkest in the gaps between the locks.
    m = np.isin(s.kind, HAIR)
    away = smooth(0.03, -0.08, body.raised(s.p[m])[:, 0])
    loose = (s.kind[m] == "lock") * smooth(1.12, 1.45, np.linalg.norm((body.raised(s.p[m]) - body.MASS) / body.WIDE, axis=1))
    c[m] *= 1 + 0.22 * loose[:, None] - away[:, None] * np.array([0.10, 0.20, 0.20]) - (away * (s.kind[m] != "lock") * 0.06)[:, None]


def knees(s, c):
    """Light on the knee cap with a fold above and below it, the shin's edge, the hollow and the calf behind, old bruises."""
    m = s.kind == "leg"
    p, q = s.p[m], c[m]
    h, side = p[:, 1], np.where(p[:, 2] > 0, 1, -1)
    axis = np.column_stack([np.interp(-h, -body.LEG[:, 1], body.LEG[:, k]) for k in (0, 2)])
    d = np.column_stack([p[:, 0] - axis[:, 0], p[:, 2] * side - axis[:, 1]])
    ahead = d[:, 0] / np.maximum(np.linalg.norm(d, axis=1), 1e-6)
    front, behind, across = smooth(0.1, 0.7, ahead), smooth(-0.1, -0.7, ahead), d[:, 1] / 0.050
    cap = np.hypot(across / 0.62, (h - 0.357) / 0.031)
    lum = 1 + front * (0.24 * smooth(1.0, 0.25, cap) - 0.13 * line(cap - 1.25, 0.55) * smooth(0.366, 0.340, h) - 0.08 * line(h - 0.398, 0.014))
    lum += 0.14 * front * line(across, 0.35) * smooth(0.33, 0.30, h) * smooth(0.21, 0.24, h) + 0.12 * front * line(across, 0.7) * smooth(0.40, 0.44, h)
    # The hollow of the knee is a soft shade between its two sinews, no crease across the leg.
    lum -= behind * (0.10 * smooth(0.042, 0.0, abs(h - 0.345)) * smooth(0.62, 0.10, abs(across)) + 0.16 * line(across, 0.25) * smooth(0.33, 0.28, h)) + 0.12 * smooth(0.55, 0.95, abs(across)) * (1 - behind)
    lum += 0.10 * rough(p, 20, 171) + 0.07 * noise(p, 120, 172)
    q *= lum[:, None]
    mix(q, [0.58, 0.27, 0.22], front * smooth(1.25, 0.4, cap) * 0.30)
    mix(q, [0.36, 0.24, 0.27], smooth(0.22, 0.42, rough(p, 9, 173)) * 0.35)
    c[m] = q


def pouch(s, c):
    """The pocket on her belly: a stitched edge, two slanting openings dark inside, and the hem's ribs below."""
    m = (s.kind == "trunk") & (s.p[:, 0] > 0.05)
    p, q = s.p[m], c[m]
    h, z = drawn(p[:, 1]), abs(p[:, 2])
    mouth = np.interp(h, [0.742, 0.812], [0.118, 0.056]) - 0.010 * np.sin((h - 0.742) / 0.070 * np.pi)  # How far out the opening lies at each height.
    tall = smooth(0.736, 0.744, h) * smooth(0.816, 0.808, h)
    open_ = z - mouth
    mix(q, [0.13, 0.045, 0.055], line(open_ - 0.002, 0.0055) * tall * 0.75)
    mix(q, [0.80, 0.70, 0.70], line(open_ + 0.007, 0.005) * tall * 0.55)
    mix(q, [0.30, 0.17, 0.20], line(open_ + 0.013, 0.0022) * tall * 0.6)
    top = smooth(0.060, 0.054, z)
    mix(q, [0.20, 0.11, 0.14], line(h - 0.814, 0.004) * top * 0.75)
    mix(q, [0.80, 0.72, 0.73], line(h - 0.807, 0.004) * top * 0.6)
    c[m] = q
    # Knit: fine wales run along every part of the hoodie.
    for name, count in (("trunk", 84), ("sleeve", 52), ("hood", 90), ("sack", 60)):
        m = s.kind == name
        q = c[m]
        crease(q, np.sin(s.grid[m][:, 0] * 2 * np.pi * count + 1.2 * noise(s.p[m], 30, 141)) * smooth(-0.5, 0.3, noise(s.p[m], 12, 142)), 0.22, 0.09)
        c[m] = q
    m = s.kind == "trunk"
    q = c[m]
    band = smooth(0.724, 0.716, drawn(s.p[m][:, 1]))
    ribs(q, s.grid[m][:, 0], 46, band * 1.7)
    q *= (1 - 0.35 * line(drawn(s.p[m][:, 1]) - 0.724, 0.008))[:, None]
    c[m] = q


def features(s, c):
    """Wide burning eyes in dark sockets, as the game lights them."""
    m = s.kind == "head"
    u, q = body.upright(s.p[m]), c[m]
    z, h, front = abs(u[:, 2]), u[:, 1], u[:, 0] > 0.04
    slant = h - EYE[0] - 0.16 * (z - EYE[1])
    ball = np.hypot((z - EYE[1]) / 0.031, slant / 0.0215)
    mix(q, [0.17, 0.075, 0.075], smooth(2.15, 1.10, ball) * front * 0.80)
    mix(q, [0.36, 0.03, 0.03], line(ball - 1.12, 0.16) * front * 0.8)
    mix(q, [0.98, 0.07, 0.05], smooth(1.0, 0.84, ball) * front)
    mix(q, [1.0, 0.36, 0.26], smooth(0.55, 0.10, ball) * front)
    c[m] = q


base.picture, base.View, base.under, base.project, base.trims, base.features = picture, View, under, project, trims, features
surface = base.surface


def paint(state):
    """Hair takes the light as one mass more than lock by lock, so that no lock shows as a three-edged bar."""
    base.paint(state)
    lod = int(str(state["atlas"]).split(".lod")[-1][0])
    if lod == 0:
        points, _, _, _, names, _, _ = body.sculpt(0)
        saved = base.CACHE / f"{base.KEY}.finish.lod0.json"
        normals = np.array(json.loads(saved.read_text())["normals"])
        q = body.raised(points) - body.MASS
        # Loose ends lie in the light from above, not in the shade of their own undersides.
        loose = smooth(1.12, 1.45, np.linalg.norm(q / body.WIDE, axis=1))
        out = q / body.WIDE**2
        out = out / np.linalg.norm(out, axis=1)[:, None] + np.outer(0.9 * loose, body.raised(body.HEAD + [0, 1, 0]))
        out = out / np.linalg.norm(out, axis=1)[:, None] @ np.linalg.inv([body.raised(body.HEAD + e) for e in np.eye(3)])
        share = np.maximum(np.where(out[:, 0] > 0.3, 0.35, 0.60), 0.70 * loose) * np.isin(names, ("lock", "shell"))
        normals += (out - normals) * share[:, None]
        normals /= np.maximum(np.linalg.norm(normals, axis=1), 1e-9)[:, None]
        saved.write_text(json.dumps(dict(normals=normals.tolist())))
    return state
