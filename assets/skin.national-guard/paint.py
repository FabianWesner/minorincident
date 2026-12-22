"""Dress the lofted guardsman: every texel is coloured from its place on the body.

    ~/.venvs/3dpipeline/bin/python assets/skin.national-guard/paint.py

Writes lod0..2.glb (plus the frightened map lod0..2.fear.png and the bare-skin mask lod0..2.skin.png)
where tools/blender/figures/reconstruction.py looks for a matched scan.
"""

from pathlib import Path
import sys
import numpy as np
from numba import njit
from PIL import Image
from scipy.ndimage import distance_transform_edt
import trimesh

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from sculpt import MID, flag_frame, proportion, sculpt, space

OUT = Path.home() / "Workspace/trellis-highs/astra-live-national-guard/sculpted/downstream/fal-trellis-2/matched"
SIZE = [2048, 512, 256]
SKIN = ("face", "ear", "neck", "forearm")
KIT = ("vest", "strap", "pouch", "lid", "sidepouch", "backpouch", "holster", "belt")
FLESH = np.array([214, 150, 108], float)


@njit(cache=True)
def raster(tri, w, h):
    """Nearest face and barycentric weights per pixel. tri: x, y, depth (larger is closer)."""
    face = np.full((h, w), -1, np.int32)
    depth = np.full((h, w), -1e9, np.float64)
    bary = np.zeros((h, w, 3), np.float64)
    for i in range(len(tri)):
        a, b, c = tri[i]
        det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(det) < 1e-9:
            continue
        x0, x1 = max(0, int(min(a[0], b[0], c[0]) - 1)), min(w - 1, int(max(a[0], b[0], c[0]) + 1))
        y0, y1 = max(0, int(min(a[1], b[1], c[1]) - 1)), min(h - 1, int(max(a[1], b[1], c[1]) + 1))
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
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


def normals(points, faces, part):
    """Smooth within a piece."""
    n = np.zeros_like(points)
    cross = np.cross(points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]])
    label = np.unique(part, return_inverse=True)[1]
    _, same = np.unique(np.column_stack([points.round(3), label]), axis=0, return_inverse=True)
    same = same.ravel()
    for k in range(3):
        np.add.at(n, same[faces[:, k]], -cross)
    n = n[same]
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def noise(where, cell, seed):
    """Smooth value noise in space, 0..1: it has no seams and no stretched side."""
    table = np.random.default_rng(seed).random(4096)
    p = where / cell
    base = np.floor(p).astype(np.int64)
    t = p - base
    t = t * t * (3 - 2 * t)
    total = 0
    for corner in range(8):
        o = np.array([corner & 1, corner >> 1 & 1, corner >> 2 & 1])
        i = base + o
        value = table[(i[:, 0] * 73 + i[:, 1] * 179 + i[:, 2] * 283 + i[:, 0] * i[:, 1] * 31) % 4096]
        total = total + value * np.prod(np.where(o, t, 1 - t), axis=1)
    return total


def camo(where, tones, cell):
    """Small blocky patches in three layers over a base tone, equally large all round."""
    out = np.tile(np.array(tones[0], float), (len(where), 1))
    step = cell / 4.5
    blocks = (np.floor(where / step) + 0.5) * step
    soft = where * 0.55 + blocks * 0.45
    for k, tone in enumerate(tones[1:]):
        n = noise(soft + 40 * k, cell * (1.05 - 0.13 * k), 11 + k)
        out += np.clip((n - 0.555) * 8, 0, 1)[:, None] * (np.array(tone, float) - out)
    return out


def line(value, at, half):
    """A stitched seam: coverage near `value == at`."""
    return np.clip(half + 0.8 - np.abs(value - at), 0, 1)


def ellipse(x, y, cx, cy, rx, ry, soft=1.4):
    far = np.hypot((x - cx) / rx, (y - cy) / ry)
    return np.clip((1 - far) * min(rx, ry) / soft + 0.5, 0, 1)


def stroke(x, y, points, width, soft=1.2):
    """Coverage of a line whose half width runs along `points` (x, y, half width)."""
    out = np.zeros(len(x))
    for (ax, ay, aw), (bx, by, bw) in zip(points[:-1], points[1:]):
        t = np.clip(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1)
        far = np.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay))
        out = np.maximum(out, np.clip(((aw + t * (bw - aw)) * width - far) / soft + 0.5, 0, 1))
    return out


def head(colour, where, facing, owner, fear, lod):
    """Skin, round eyes, arched brows, a lopsided smirk and a fine even stubble."""
    x, y, d = where.T
    u, side = np.abs(x - MID), np.sign(x - MID)
    skin = np.isin(owner, SKIN)
    tone = np.tile(FLESH, (len(x), 1)) * (1 + 0.05 * (noise(where, 30, 41) - 0.5))[:, None]
    tone *= (1 - 0.1 * np.clip(facing[:, 1], -0.5, 1))[:, None]
    colour[skin] = tone[skin]
    neck = owner == "neck"
    colour[neck] *= np.array([0.86, 0.8, 0.76]) - 0.16 * np.clip((335 - y[neck]) / 40, 0, 1)[:, None]
    ear = owner == "ear"
    colour[ear] *= np.array([0.98, 0.9, 0.87])
    inner = ear & (np.hypot((d + 13) / 11, (y - 219) / 15) < 1) & (np.abs(facing[:, 0]) > 0.5)
    colour[inner] *= [0.84, 0.72, 0.68]
    face = owner == "face"

    def draw(mask, tone):
        colour[face] += (mask * front)[face, None] * (np.array(tone, float) - colour[face])

    front = np.clip((d - 8) / 14, 0, 1)
    # Fine stubble along the whole jaw, chin and upper lip; freckles on the cheeks.
    fine = noise(where, 2.3, 7) - 0.5
    edge = 258 - 0.42 * np.clip(u - 34, 0, 60) - 14 * np.clip((u - 66) / 30, 0, 1)
    jaw = np.clip((y - edge) / 11, 0, 1) * np.clip((d + 30) / 46, 0, 1)
    jaw *= 1 - 0.75 * ellipse(x, y, MID, 264, 17, 6, 6)
    moustache = 0.8 * np.exp(-(((y - 243.5) / 4.8) ** 4) - (u / 27) ** 4)
    beard = np.maximum(jaw, moustache)
    reach = np.clip((d + 34) / 50, 0, 1)
    colour[face] += (np.clip(beard * (0.72 + 0.85 * fine), 0, 1) * reach)[face, None] * (np.array((74, 52, 42), float) - colour[face])
    cheeks = np.exp(-(((u - 58) / 24) ** 2) - ((y - 228) / 13) ** 2)
    draw(cheeks * 0.26, (226, 112, 84))
    freckle = np.zeros(len(x))
    for fx, fy in ((52, 224), (61, 229), (70, 223), (57, 235), (67, 234)):
        freckle = np.maximum(freckle, ellipse(u, y, fx, fy, 1.7, 1.7, 1.5))
    draw(freckle * 0.45, (150, 84, 52))
    # Nose: blushed ball, lit on top, shaded underneath.
    draw(np.exp(-((u / 17) ** 4) - ((y - 222) / 15) ** 4) * 0.4, (232, 134, 98))
    draw(np.exp(-(((x - MID + 5) / 6) ** 2) - ((y - 216) / 5) ** 2) * 0.55, (255, 208, 172))
    draw(np.exp(-((u / 15) ** 2) - ((y - 237) / 4) ** 2) * 0.55, (150, 82, 56))
    # Eyes.
    big = [1.0, 1.05, 1.18][lod]
    for s in (-1, 1):
        cx, cy = MID + s * 45, 191
        rx, ry = 22.5 * big, (29 if fear else 25.5) * big
        draw(np.exp(-((np.hypot((x - cx) / (rx + 7), (y - cy) / (ry + 6))) ** 6)) * 0.22, (176, 104, 72))
        draw(ellipse(x, y, cx, cy - 1.5, rx + 2.4, ry + 2.0), (66, 38, 26))
        white = ellipse(x, y, cx, cy + 1, rx, ry)
        draw(white, (255, 254, 250))
        draw(white * np.clip((cy - ry * 0.55 - y) / 9, 0, 1) * 0.16, (190, 186, 188))
        ix, iy, r = cx - s * 3.5 + 1, cy + 2, (12.0 if fear else 17.6) * big
        draw(white * ellipse(x, y, ix, iy, r, r * 1.08), (40, 20, 12))
        draw(white * ellipse(x, y, ix, iy + 1, r * 0.84, r * 0.92), (92, 48, 24))
        glow = np.exp(-(((x - ix) / (r * 0.62)) ** 2) - ((y - iy - r * 0.55) / (r * 0.4)) ** 2)
        draw(white * ellipse(x, y, ix, iy + 1, r * 0.8, r * 0.88) * glow * 0.85, (178, 108, 50))
        draw(white * ellipse(x, y, ix, iy, r * 0.5, r * 0.56), (16, 9, 8))
        draw(ellipse(x, y, ix - r * 0.36, iy - r * 0.42, 4.8 * big, 5.3 * big), (255, 255, 255))
        if lod == 0:
            draw(ellipse(x, y, ix + r * 0.4, iy + r * 0.48, 2.4, 2.6), (255, 236, 210))
        up = -6 if fear else 0
        slope = -4 if fear else 5
        brow = [(MID + s * 14, 159 + slope + up, 0.85), (MID + s * 32, 154 + slope * 0.4 + up, 1.1), (MID + s * 54, 149 + up, 1.0), (MID + s * 73, 155 + up, 0.5)]
        draw(stroke(x, y, brow, 6.6 * (1.15 if lod else 1)), (50, 29, 19))
    if fear:
        draw(ellipse(x, y, MID, 260, 17, 13), (122, 58, 44))
        draw(ellipse(x, y, MID, 261, 13, 9.5), (66, 16, 18))
    else:
        smile = [(MID - 28, 254, 0.8), (MID - 14, 259.5, 1.0), (MID + 4, 260, 1.0), (MID + 21, 255, 1.0), (MID + 32, 246, 0.9)]
        draw(stroke(x, y, smile, 2.6 * [1, 1.5, 2.2][lod]), (104, 52, 40))
        if lod == 0:
            draw(stroke(x, y, [(MID + 34, 242, 0.8), (MID + 37, 248, 0.6)], 1.8) * 0.6, (140, 78, 58))
            draw(stroke(x, y, [(MID - 9, 268, 0.7), (MID + 11, 268, 0.7)], 2.4) * 0.35, (150, 88, 66))
    # The helmet shades the brow softly, well above the eyes.
    colour[face] *= (1 - 0.22 * np.clip((146 - y[face]) / 18, 0, 1))[:, None]


def dress(colour, where, facing, owner, local, lod):
    """Cloth, webbing and leather."""
    x, y, d = where.T
    off = np.abs(x - MID)
    grain = noise(where, 2.6, 3) - 0.5
    weave = noise(where, 9.0, 5) - 0.5

    def fill(parts, tone):
        rows = np.isin(owner, parts)
        colour[rows] = tone[rows] if np.ndim(tone) == 2 else tone
        return rows

    def shade(rows, mask, gain):
        colour[rows] *= (1 + (gain - 1) * np.clip(mask, 0, 1))[rows, None]

    def tint(rows, mask, tone):
        colour[rows] += (np.clip(mask, 0, 1)[:, None] * (np.array(tone, float) - colour))[rows]

    # Grey-green field shirt and helmet cover, sand trousers with a faint pattern of the same size.
    field = camo(where, [(108, 101, 74), (78, 84, 60), (134, 119, 87), (90, 72, 51)], 12.5)
    cloth = fill(["shirt", "sleeve", "collar"], field)
    helmet = fill(["helmet"], field * [0.98, 0.99, 0.97])
    legs = fill(["leg", "cargo", "flap", "pelvis"], camo(where, [(150, 115, 73), (136, 104, 66), (160, 126, 82), (128, 98, 62)], 14))
    kit = fill(KIT, (67, 63, 47))
    band = fill(["band", "rail"], (68, 64, 46))
    mount = fill(["mount", "lug"], (62, 63, 60))
    fill(["liner"], (30, 27, 20))
    hair = fill(["curl"], (52, 31, 20))
    colour[hair] += (np.clip((noise(where * [1, 0.45, 1], 6.5, 21) - 0.42) * 2.6, 0, 1)[:, None] * [38, 24, 14])[hair]
    # Wavy strands inside each lock.
    shade(hair, np.sin(x * 0.42 + d * 0.3 + 2.2 * np.sin(y * 0.16)) > 0.62, 0.66)

    # Sleeves: a rolled cuff, plain inside of the cloth, with two folds above it.
    sleeve = owner == "sleeve"
    tint(sleeve, np.clip((y - 541) / 5, 0, 1) * 0.6, (128, 107, 73))
    shade(sleeve, line(y, 541, 3), 0.45)
    shade(sleeve, line(y + 0.1 * x, 606, 2.2), 0.66)
    shade(sleeve, line(y + 0.1 * x, 625, 1.4), 1.14)
    fold = np.sin(y * 0.17 - x * 0.1 + noise(where, 40, 9) * 7) * np.clip((y - 430) / 60, 0, 1) * (y < 538)
    shade(sleeve, np.clip(fold, 0, 1), 0.7)
    shade(sleeve, np.clip(-fold, 0, 1), 1.16)
    shirt = owner == "shirt"
    shade(shirt, line(x, MID, 1.5) * (facing[:, 2] > 0.4), 0.6)
    leaf = owner == "collar"
    colour[leaf] = colour[leaf] * 0.8 + np.array([26, 20, 12])
    shade(leaf, line(local[:, 1] * 60, 54, 1.0), 0.62)

    # Helmet cover: panel seams, a stitched rim and dark webbing.
    seam = np.maximum(line(off, 52 + (y - 20) * 0.26, 1.5), line(y, 58, 1.3) * (off < 60))
    shade(helmet, seam, 0.6)
    shade(helmet, line(off, 55.5 + (y - 20) * 0.26, 1.2), 1.18)
    turn = np.degrees(np.abs(np.arctan2(x - MID, d + 10)))
    rim = np.interp(turn, [0, 32, 52, 72, 100, 130, 180], [131, 134, 152, 190, 208, 206, 200])
    level = (y - 20) / (rim - 20)
    shade(helmet, line(level * 100, 91, 1.2), 0.68)
    if lod:
        # The far shells carry the webbing in paint.
        tint(helmet, line(level * 100, 72, 8), (72, 70, 48))
        tint(helmet, ((off < 28) & (np.abs(y - 92) < 30) & (d > 20)).astype(float), (50, 51, 49))
        tint(helmet, ((off < 17) & (np.abs(y - 92) < 19) & (d > 20)).astype(float), (24, 25, 26))
    keeper = owner == "rail"
    colour[keeper] *= 1.1
    shade(owner == "band", ((turn % 15) < 1.8).astype(float), 0.66)
    shade(owner == "band", line(level * 100, 67.5, 1.0) + line(level * 100, 80.5, 1.0), 1.3)
    shade(keeper, line(level * 100, 61, 1.0) + line(level * 100, 89, 1.0), 0.6)
    shade(keeper, (turn > 100) & (turn < 103), 0.5)
    sunk = mount & (off < 19) & (np.abs(y - 93) < 22) & (d > 110) & (facing[:, 2] > 0.6)
    colour[sunk] = (30, 31, 33)
    frame = mount & ~sunk
    shade(frame, facing[:, 1] < -0.3, 1.3)
    shade(frame, np.clip(3 - np.hypot(off - 40, y - 103), 0, 1), 0.4)

    # Carrier: webbing rows with their stitching, a bound edge, a side panel.
    vest = owner == "vest"
    wide = 88
    for top in (486, 508, 530):
        row = np.clip((y - top) / 1.5, 0, 1) * np.clip((top + 14 - y) / 1.5, 0, 1) * (off < wide)
        shade(vest, row, 1.32)
        shade(vest, line(y, top + 16, 1.5) * (off < wide), 0.45)
        shade(vest, row * ((x - MID + 11) % 22 < 2.6), 0.5)
    shade(vest, line(off, 101, 1.8), 0.5)
    shade(vest, line(off, 97, 1.4), 1.25)
    shade(vest, (off > 103) & ((y % 19) < 2), 0.62)
    top_edge = 416 + 26 * np.clip(off / 110, 0, 1) ** 3
    shade(vest, line(y, top_edge + 5, 3.2), 1.28)
    shade(vest, line(y, top_edge + 10, 1.3), 0.5)
    strap = owner == "strap"
    length = np.where(d > 0, y, 2 * 330 - y)
    shade(strap, ((length + 400) % 24 < 2.6).astype(float), 0.5)
    shade(strap, ((length + 397) % 24 < 2.6).astype(float), 1.3)
    across = np.abs(off - np.interp(y, [330, 400, 460], [95, 90, 80]))
    shade(strap, line(across, 23, 1.4), 0.7)

    # Pouches: a lid with its shadow, a tab and a press stud.
    pouch, lid = owner == "pouch", owner == "lid"
    colour[pouch] *= [1.02, 1.03, 1.0]
    colour[lid] *= [1.24, 1.24, 1.2]
    if lod == 0:
        cu, cv = local[:, 0], local[:, 1]
        shade(pouch, np.clip((598 - y) / 8, 0, 1), 0.5)
        shade(lid, np.clip((y - 589) / 5, 0, 1) * (y < 598), 0.82)
        for cx in (0, -50, 50, -98, 98):
            tab = (np.abs(x - MID - cx) < 5.5) & (y > 582) & (d > 60)
            shade(lid | pouch, tab & (y < 608), 1.22)
            shade(lid | pouch, line(np.abs(x - MID - cx), 6.5, 0.8) * (y > 582) * (y < 608) * (d > 60), 0.55)
            stud = np.hypot(x - MID - cx, y - 593)
            tint(lid | pouch, np.clip(4.2 - stud, 0, 1) * (d > 60), (150, 134, 92))
            tint(lid | pouch, np.clip(1.6 - np.hypot(x - MID - cx, y - 594.5), 0, 1) * (d > 60), (60, 54, 38))
    else:
        around = np.degrees(np.arctan2(x - MID, d))
        cell = (around + 90) % 30
        shade(pouch, (np.abs(around) < 78) * line(cell, 0, 2.2) + (np.abs(around) < 78) * line(cell, 30, 2.2), 0.4)
        shade(pouch, (y < 594).astype(float), 1.25)
        shade(pouch, line(y, 596, 2.2), 0.5)
    belt = owner == "belt"
    shade(belt, line(y, 588, 1.2) + line(y, 616, 1.2), 1.35)
    holster = owner == "holster"
    shade(holster, line(y, 568, 2.2), 0.5)
    shade(holster, line(y, 563, 2.2), 1.3)
    chart = fill(["map"], (214, 196, 154))
    shade(chart, line((y + 0.25 * d) % 21, 10, 0.8) + line((d + 0.3 * y) % 17, 8, 0.7), 0.76)
    tint(chart, (noise(where, 13, 15) - 0.55) * 5, (150, 160, 116))
    pack = np.isin(owner, ["sidepouch", "backpouch"])
    shade(pack, line(y, 578, 2), 0.5)
    shade(pack, (y < 576).astype(float), 1.18)

    # Trousers: bunched folds at the knee and above the boot, side seams, big flapped pockets.
    leg = owner == "leg"
    crease = np.sin(y * 0.15 + noise(where, 38, 9) * 8 + 0.02 * x)
    bunched = np.exp(-(((y - 1016) / 46) ** 2)) + 0.65 * np.exp(-(((y - 925) / 34) ** 2)) + 0.4 * np.exp(-(((y - 740) / 20) ** 2))
    shade(leg, bunched * np.clip(crease, 0, 1), 0.64)
    shade(leg, bunched * np.clip(-crease, 0, 1), 1.2)
    shade(leg, line(y, 1047, 2.4), 0.58)
    shade(leg | (owner == "pelvis"), line(x, MID, 1.6) * (y > 640) * (d > 0), 0.6)
    turn_leg = np.degrees(np.arctan2(538 - np.minimum(x, 2 * MID - x), d - 8))
    cargo, flap = owner == "cargo", owner == "flap"
    colour[cargo] *= 0.97
    colour[flap] *= 1.08
    for piece, low, high, near, far in ((cargo, 0, 908, 12, 122), (flap, 726, 772, 8, 126)):
        stitch = line(y, high - 3, 1.2) + (line(y, low + 3, 1.2) if low else 0) + line(turn_leg, near + 3, 1.1) + line(turn_leg, far - 3, 1.1)
        shade(piece, stitch, 0.58)
    shade(cargo, np.clip((789 - y) / 9, 0, 1), 0.6)
    for at in (50, 84):
        shade(cargo, line(turn_leg, at, 1.4), 0.68)
        shade(cargo, line(turn_leg, at + 3.2, 1.2), 1.14)
    for at in (24, 110):
        spot = np.hypot((turn_leg - at) * 1.35, y - 763)
        tint(flap, np.clip(5 - spot, 0, 1), (92, 70, 42))
        tint(flap, np.clip(2.4 - np.hypot((turn_leg - at + 1) * 1.35, y - 761.5), 0, 1), (178, 142, 92))
    if lod == 1:
        shade(cargo, line(y, 777, 3), 0.5)

    # Boots: worn leather, stitched toe cap, crossed laces over a tongue, padded collar.
    boot = fill(["boot"], (124, 88, 60))
    scuff = noise(where, 13, 25)
    colour[boot] += (weave[:, None] * [34, 25, 16])[boot]
    tint(boot, (scuff - 0.62) * 3 * (d > 60), (172, 128, 84))
    bx = np.minimum(x, 2 * MID - x) - 500
    cap = d - 92 - 0.012 * bx**2
    shade(boot, line(cap, 0, 1.4), 0.48)
    shade(boot, line(cap, 3.4, 1.0), 1.25)
    shade(boot, np.clip(cap / 3, 0, 1), 0.92)
    tongue = (y > 1060) & (y < 1158) & (d > 8) & (cap < 0)
    half = 20 + (y - 1060) * 0.06
    shade(boot, tongue & (np.abs(bx) < half), 0.72)
    shade(boot, line(np.abs(bx), half + 1, 1.2) * tongue, 0.5)
    shade(boot, line(np.abs(bx), half + 16, 1.1) * tongue, 0.62)
    if lod < 2:
        pitch = 14.0
        phase = ((y - 1062) % pitch) / pitch * 2 - 1
        lace = np.clip(2.8 - np.abs(np.abs(bx) - np.abs(phase) * (half + 2)) * 0.72, 0, 1) * tongue
        shade(boot, np.clip(4.2 - np.abs(np.abs(bx) - np.abs(phase) * (half + 2)) * 0.72, 0, 1) * tongue * (1 - lace), 0.6)
        tint(boot, lace, (168, 136, 95))
        eye = np.hypot(np.abs(bx) - half - 5, (y - 1062 + pitch / 2) % pitch - pitch / 2)
        tint(boot, np.clip(3.6 - eye, 0, 1) * tongue, (58, 42, 30))
    shade(boot, line(d, -28, 1.4) * (y > 1090), 0.6)
    shade(boot, line(y, 1066, 1.6), 0.55)
    shade(boot, line(y, 1058, 4), 1.12)
    sole = fill(["sole"], (98, 68, 45)) if lod == 0 else boot & (y > 1198)
    if lod:
        colour[sole] = (98, 68, 45)
    colour[sole] += (weave[:, None] * 16)[sole]
    along = np.where(np.abs(facing[:, 0]) > 0.6, d, x)
    shade(sole, ((y > 1209) & (along % 19 < 6.5)).astype(float), 0.36)
    shade(sole, line(y, 1203, 1.3), 0.6)
    shade(sole, line(y, 1199, 1.6), 1.22)
    shade(sole, (y > 1210) & (np.abs(d + 14) < 13), 0.42)

    # Tactical gloves: strap at the wrist, stitched padded knuckle plate, finger joints.
    glove = fill(["glove"], (98, 66, 46))
    colour[glove] += (weave[:, None] * [26, 19, 13])[glove]
    gx = np.minimum(x, 2 * MID - x)
    down = (y - 640) * 0.92 - (gx - 362) * 0.4  # along the hand, from the wrist
    for at, wide_ in ((-17, 1.6), (8, 1.8), (72, 1.6), (101, 1.6), (124, 1.4)):
        shade(glove, line(down, at, wide_), 0.58)
        shade(glove, line(down, at + 3.4, 1.1), 1.16)
    colour[glove & (down > -12) & (down < 5)] *= 0.72
    pad = fill(["pad"], (107, 73, 52))
    pu, pv = gx - 321, y - 678
    pa, pb = pu * 0.934 + pv * 0.358, -pu * 0.358 + pv * 0.934
    for at in (-10, 0, 10):
        shade(pad, line(pa, at, 1.1) * (np.abs(pb) < 19), 0.6)
    shade(pad, line(np.abs(pb), 20, 1.0) + line(np.abs(pa), 24, 1.0), 0.58)

    fabric = cloth | helmet | legs | kit | band
    colour[fabric] *= 1 + (grain * 0.13 + weave * 0.08)[fabric, None]
    colour[boot | glove | pad] *= 1 + grain[boot | glove | pad, None] * 0.16
    # Light from above, baked softly so folds and ledges read from the game camera.
    dressed = ~np.isin(owner, SKIN)
    colour[dressed] *= (1 - 0.16 * np.clip(facing[:, 1], -0.7, 1))[dressed, None]
    # Contact shade: under the chin, the carrier, the pouches and the arms.
    contact = np.ones(len(x))
    contact[owner == "pelvis"] -= 0.4 * np.clip((650 - y[owner == "pelvis"]) / 26, 0, 1)
    contact[vest] -= 0.3 * np.clip((y[vest] - 554) / 16, 0, 1)
    contact[cloth & (owner == "shirt")] -= 0.25 * np.clip((d[owner == "shirt"] < 40), 0, 1) * np.clip((y[owner == "shirt"] - 380) / 40, 0, 1)
    contact[hair] -= 0.25 * np.clip((178 - y[hair]) / 30, 0, 1)
    colour *= contact[:, None]


def badges(colour, where, owner, lod):
    """Shoulder flag, back flag and the tally patch on the chest."""
    x, y, d = where.T

    def flag(rows, u, v):
        u, v = u[rows], v[rows]
        a = np.clip((u - 0.07) / 0.86, 0, 0.999)
        b = np.clip((v - 0.1) / 0.8, 0, 0.999)
        out = np.where((np.floor(b * 7).astype(int) % 2 == 0)[:, None], [186, 42, 42], [236, 228, 212]).astype(float)
        # The union sits at the top on the viewer's right, as in the target.
        union = (a > 0.56) & (b < 0.57)
        out[union] = (42, 54, 110)
        star = union & (np.mod(a * 13, 1.0) > 0.45) & (np.mod(b * 8.8, 1.0) > 0.45)
        out[star] = (226, 226, 228)
        edge = (u < 0.07) | (u > 0.93) | (v < 0.1) | (v > 0.9)
        out[edge] = (120, 104, 70)
        colour[rows] = out

    centre, right, down, out, along = flag_frame()
    if lod == 0:
        rows = owner == "flag"
        lift = (where - centre) @ along
        across = where - centre - lift[:, None] * along
        axis = np.cross(out, along)
        bend = np.arctan2(across @ axis, across @ out) * 58
        a, b = right @ axis, right @ along
        e, f = down @ axis, down @ along
        flag(rows, (bend * a + lift * b) / 62 + 0.5, (bend * e + lift * f) / 42 + 0.5)
    elif lod == 1:
        rel = where - centre
        u, v = rel @ right / 62 + 0.5, rel @ down / 46 + 0.5
        flag((owner == "sleeve") & (rel @ out > 0) & (u > 0) & (u < 1) & (v > 0) & (v < 1), u, v)
    # Seen from behind the union belongs at the top left.
    back = (owner == "vest") & (d < -40) & (np.abs(x - MID) < 42) & (np.abs(y - 462) < 27)
    flag(back, 1 - (MID + 42 - x) / 84, (y - 435) / 54)
    patch = (owner == "vest") & (d > 40) & (np.abs(x - MID) < 48) & (np.abs(y - 457) < 27)
    u, v = (x - MID) / 1.2, (y - 457) / 1.2
    colour[patch] = (188, 168, 124)
    colour[patch] *= (1 + 0.16 * (noise(where, 7, 33) - 0.5))[patch, None]
    colour[patch & ((np.abs(u) > 36.5) | (np.abs(v) > 18.5))] = (112, 100, 70)
    tally = np.zeros(len(x))
    for k in (-15, -5, 5, 15):
        tally = np.maximum(tally, np.clip(2.6 - np.abs(u - k - v * 0.06), 0, 1) * (np.abs(v) < 12.5))
    tally = np.maximum(tally, np.clip(2.6 - np.abs(v + u * 0.12), 0, 1) * (np.abs(u) < 24))
    colour[patch] += (tally[:, None] * (np.array([84, 40, 28]) - colour))[patch]


def shelves(sizes, scale, gap):
    """Place the charts in rows over a map twice as wide as high (the game tiers halve the height)."""
    order = np.argsort([-h for w, h in sizes])
    spots, x, y, tall = [None] * len(sizes), gap, gap, 0
    for i in order:
        w, h = sizes[i][0] * scale, sizes[i][1] * scale
        if w > 2 - 2 * gap:
            return None
        if x + w + gap > 2:
            x, y, tall = gap, y + tall + gap, 0
        if y + h + gap > 1:
            return None
        spots[i] = (x, y)
        x += w + gap
        tall = max(tall, h)
    return spots


def layout(charts, size):
    """Every chart upright or lying, whichever is flatter, at one common density."""
    lying = [h > w for w, h, _ in charts]
    sizes = [(max(w, h), min(w, h)) for w, h, _ in charts]
    gap = 8.0 / size * 2 if size > 1000 else 3.0 / size * 2
    low, high = 0.0, 0.02
    for _ in range(30):
        mid = (low + high) / 2
        low, high = (mid, high) if shelves(sizes, mid, gap) else (low, mid)
    return lying, shelves(sizes, low, gap), low


def spread(colour, used, size):
    texture = np.zeros((size, size, 3))
    texture[used] = colour
    nearest = distance_transform_edt(~used, return_distances=False, return_indices=True)
    return texture[tuple(nearest)].clip(0, 255).round().astype(np.uint8)


def bake(lod, fear=False):
    g = sculpt(lod)
    points, faces, part = np.array(g.v), np.array(g.f), np.array(g.part)
    normal = normals(points, faces, part)
    size = SIZE[lod]
    lying, spots, scale = layout(g.charts, size)
    chart, uv = np.array(g.chart), np.array(g.uv, float)
    local = uv / np.array([[max(w, 1e-6), max(h, 1e-6)] for w, h, _ in g.charts])[chart][:, None]
    turn = np.array(lying)[chart]
    uv[turn] = uv[turn][:, :, ::-1]
    uv = (uv * scale + np.array(spots)[chart][:, None]) / [2, 1]
    own = ~np.array(g.twin)
    flat = np.concatenate([uv[own] * size, np.zeros((own.sum(), 3, 1))], 2)
    face, _, bary = raster(flat, size, size)
    used = face >= 0
    corner = faces[own][face[used]]
    weight = bary[used][:, :, None]
    where = (points[corner] * weight).sum(1)
    facing = (normal[corner] * weight).sum(1)
    facing /= np.maximum(np.linalg.norm(facing, axis=1, keepdims=True), 1e-9)
    owner = part[corner[:, 0]]
    inside = (local[own][face[used]] * weight).sum(1)
    colour = np.zeros((len(where), 3))
    dress(colour, where, facing, owner, inside, lod)
    head(colour, where, facing, owner, fear, lod)
    badges(colour, where, owner, lod)
    texture = spread(colour, used, size)
    skin = spread(np.isin(owner, SKIN)[:, None] * np.array([255.0] * 3), used, size)[:, :, 0]
    # Vertices split where a corner has another place on the map.
    keys = np.column_stack([faces.reshape(-1, 1), (uv.reshape(-1, 2) * 1e6).round().astype(np.int64)])
    unique, inverse = np.unique(keys, axis=0, return_inverse=True)
    if not fear:
        print(lod, len(faces), "triangles", len(unique), "corners", "density", round(scale * size / 4, 3), "used", round(used.mean(), 3))
    return points, part, unique[:, 0], inverse.reshape(-1, 3), unique[:, 1:] / 1e6, texture, skin


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for lod in range(3):
        Image.fromarray(bake(lod, True)[5]).save(OUT / f"lod{lod}.fear.png")
        points, part, mapping, indices, uv, texture, skin = bake(lod)
        Image.fromarray(skin).save(OUT / f"lod{lod}.skin.png")
        points = proportion(points, part)
        material = trimesh.visual.material.PBRMaterial(baseColorTexture=Image.fromarray(texture), metallicFactor=0)
        flipped = np.column_stack([uv[:, 0], 1 - uv[:, 1]])
        mesh = trimesh.Trimesh(space(points)[mapping], indices, process=False, visual=trimesh.visual.TextureVisuals(uv=flipped, material=material))
        mesh.export(OUT / f"lod{lod}.glb")
        # Same axes and unit height as surface_transfer.paint.
        scan = space(points)[:, [2, 1, 0]] * [1, 1, -1]
        scan[:, 1] -= scan[:, 1].min()
        np.savez(OUT / f"lod{lod}.pieces.npz", points=scan / scan[:, 1].max(), part=part)
