"""Unwrap the lofted guardsman and project the four orthographic paintings onto him.

    ~/.venvs/3dpipeline/bin/python assets/skin.national-guard/paint.py

Writes lod0..2.glb (plus the frightened map lod0..2.fear.png) where
tools/blender/figures/reconstruction.py looks for a matched scan.
"""

from pathlib import Path
import sys
import numpy as np
from numba import njit
from PIL import Image
from scipy.ndimage import binary_erosion, distance_transform_edt, gaussian_filter, map_coordinates, maximum_filter, minimum_filter
from scipy.spatial import cKDTree
import trimesh
import xatlas

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from sculpt import MID, proportion, sculpt, space

OUT = Path.home() / "Workspace/trellis-highs/astra-live-national-guard/sculpted/downstream/fal-trellis-2/matched"
WIDTH = HEIGHT = 1254
# Both sides of these pieces share one stretch of the map. The flag keeps the sleeves apart.
SHARED = ("leg", "cargo", "boot", "forearm", "glove")
SIZE = [2048, 512, 256]
# The paintings only dress the skin. Cloth, leather and hair are drawn from their place on the body,
# so they stay equally sharp all round.
TINT = {"face": (0.95, 0.94, 0.94), "ear": (0.93, 0.9, 0.89), "neck": (0.84, 0.8, 0.77), "forearm": (0.95, 0.93, 0.91)}
SKIN = ("face", "ear", "neck", "forearm")
# Picture right, view axis and centre column of each painting, in (x, y, d).
VIEWS = {
    "front": ((1, 0, 0), (0, 0, 1), MID),
    "back": ((-1, 0, 0), (0, 0, -1), MID),
    "left": ((0, 0, 1), (-1, 0, 0), 610.0),
    "right": ((0, 0, -1), (1, 0, 0), 615.0),
}
EYES = [(578.0, 189.0), (673.0, 189.0)]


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


def picture(points, name):
    right, axis, centre = VIEWS[name]
    p = points - [MID, 0, 0]
    return np.column_stack([centre + p @ np.array(right, float), points[:, 1], p @ np.array(axis, float)])


def normals(points, faces):
    n = np.zeros_like(points)
    cross = np.cross(points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]])
    # Join the caps and seams that share a position.
    _, same = np.unique(points.round(3), axis=0, return_inverse=True)
    same = same.ravel()
    for k in range(3):
        np.add.at(n, same[faces[:, k]], -cross)
    n = n[same]
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def magnify(rgb, cx, cy, radius, gain):
    """Swell a round patch of the painting; the rim stays put."""
    r = int(radius)
    y, x = np.mgrid[-r : r + 1, -r : r + 1].astype(float)
    far = np.clip(np.hypot(x, y) / radius, 0, 1)
    k = 1 - (1 - 1 / gain) * (1 - far**2) ** 2
    at = [cy + y * k, cx + x * k]
    patch = np.stack([map_coordinates(rgb[:, :, i], at, order=1) for i in range(3)], -1)
    rgb[int(cy) - r : int(cy) + r + 1, int(cx) - r : int(cx) + r + 1] = patch


def oval_mask(x, y, cx, cy, rx, ry, soft=1.2):
    """Coverage of an ellipse, softened over `soft` pixels."""
    far = np.hypot((x - cx) / rx, (y - cy) / ry)
    return np.clip((1 - far) * min(rx, ry) / soft + 0.5, 0, 1)


def stroke(x, y, points, width):
    """Coverage of a tapering line through `points`."""
    far = np.full(x.shape, 1e9)
    for (ax, ay), (bx, by) in zip(points[:-1], points[1:]):
        t = np.clip(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1)
        far = np.minimum(far, np.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)))
    return np.clip(width - far + 0.5, 0, 1)


def draw(rgb, mask, colour):
    rgb += mask[:, :, None] * (np.array(colour, np.float32) - rgb)


def face(rgb, fear):
    """Big round eyes, arched brows, a lopsided smirk and stubble along the whole jaw."""
    y, x = np.mgrid[0:HEIGHT, 0:WIDTH].astype(np.float32)
    skin_tone = np.median(rgb[216:232, 566:590].reshape(-1, 3), axis=0)
    # Wipe the painted eyes, brows, mouth and chin strap; the nose stays.
    wipe = np.zeros((HEIGHT, WIDTH), np.float32)
    for side in (-1, 1):
        wipe = np.maximum(wipe, oval_mask(x, y, MID + side * 47, 186, 40, 42, 8))
    wipe = np.maximum(wipe, oval_mask(x, y, MID, 258, 48, 22, 7))
    wipe = np.maximum(wipe, ((abs(x - MID) > 74) & (y > 130) & (y < 302) & (abs(x - MID) < 120)).astype(np.float32))
    wipe = np.maximum(wipe, ((y > 272) & (y < 306) & (abs(x - MID) < 80)).astype(np.float32))
    wipe = np.maximum(wipe, ((abs(x - MID) > 58) & (y > 236) & (y < 302) & (abs(x - MID) < 120)).astype(np.float32))
    shade = skin_tone * (1 - 0.1 * np.clip((y - 250) / 50, 0, 1))[:, :, None]
    rgb += wipe[:, :, None] * (shade - rgb)
    for side in (-1, 1):
        cx, cy = MID + side * 47, 190
        ry = 30 if fear else 27
        draw(rgb, oval_mask(x, y, cx, cy - 2, 30, ry + 3), (70, 38, 26))  # lash line
        draw(rgb, oval_mask(x, y, cx, cy + 1, 27, ry), (250, 247, 240))  # sclera
        white = oval_mask(x, y, cx, cy + 1, 27, ry)
        ix, r = cx - side * 3, 13 if fear else 19.5
        draw(rgb, white * oval_mask(x, y, ix, cy + 2, r, r), (62, 30, 14))
        draw(rgb, white * oval_mask(x, y, ix, cy + 5, r * 0.78, r * 0.72), (128, 68, 28))
        draw(rgb, white * oval_mask(x, y, ix, cy + 1, r * 0.52, r * 0.52), (22, 10, 6))
        draw(rgb, oval_mask(x, y, ix - 7, cy - 6, 5.5, 5.5), (255, 255, 255))
        draw(rgb, oval_mask(x, y, ix + 7, cy + 9, 2.5, 2.5), (255, 236, 214))
        lift = -7 if fear else 0
        inner, mid_, outer = (MID + side * 17, 155 + lift), (MID + side * 48, 144 + lift), (MID + side * 79, 154 + lift)
        draw(rgb, stroke(x, y, [inner, mid_], 6.5), (52, 28, 16))
        draw(rgb, stroke(x, y, [mid_, outer], 4.5), (52, 28, 16))
    # Stubble along the whole jaw, chin and upper lip, with a few freckles.
    noise = np.random.default_rng(7).random((HEIGHT, WIDTH)).astype(np.float32)
    grain = np.clip((gaussian_filter(noise, 0.9) - 0.5) * 5 + 0.5, 0, 1)
    u = abs(x - MID)
    jaw = np.clip((y - (262 - 0.55 * np.maximum(u - 30, 0))) / 9, 0, 1) * np.clip((104 - u) / 14, 0, 1)
    moustache = np.exp(-(((y - 243) / 4.5) ** 4) - ((x - MID) / 27) ** 4)
    beard = np.maximum(jaw, 0.75 * moustache) * np.clip((y - 222) / 10, 0, 1)
    draw(rgb, beard * (0.24 + 0.52 * grain), (86, 62, 50))
    cheeks = oval_mask(x, y, MID - 62, 226, 26, 12, 6) + oval_mask(x, y, MID + 62, 226, 26, 12, 6)
    draw(rgb, cheeks * 0.22, (226, 112, 86))
    draw(rgb, cheeks * np.clip((gaussian_filter(noise, 1.2) - 0.6) * 14, 0, 1) * 0.45, (142, 80, 48))
    # Nose: a lit tip and a shadow under it.
    draw(rgb, gaussian_filter(oval_mask(x, y, MID, 222, 13, 11), 3) * 0.55, (236, 150, 112))
    draw(rgb, gaussian_filter(oval_mask(x, y, MID - 3, 217, 4, 3), 1) * 0.7, (255, 206, 170))
    draw(rgb, gaussian_filter(oval_mask(x, y, MID, 235, 11, 3), 1) * 0.6, (150, 74, 48))
    if fear:
        draw(rgb, oval_mask(x, y, MID, 259, 17, 15), (120, 52, 40))
        draw(rgb, oval_mask(x, y, MID, 260, 12, 10), (66, 14, 16))
    else:
        draw(rgb, stroke(x, y, [(MID - 27, 253), (MID - 12, 259), (MID + 6, 259), (MID + 22, 254), (MID + 31, 246)], 2.8), (116, 56, 40))
        draw(rgb, stroke(x, y, [(MID - 10, 267), (MID + 12, 266)], 2.0) * 0.6, (176, 92, 66))


def painting(name, fear=False):
    rgb = np.asarray(Image.open(HERE / "paint" / f"{name}.webp").convert("RGB")).astype(np.float32).copy()
    plain = np.median(rgb[:40, :40].reshape(-1, 3), axis=0)
    figure = abs(rgb - plain).max(-1) > 17
    if name == "front":
        face(rgb, fear)
    # Pull colour from just inside the outline over its antialiased rim.
    inside = binary_erosion(figure, iterations=3)
    near = distance_transform_edt(~inside, return_distances=False, return_indices=True)
    return rgb[tuple(near)], distance_transform_edt(~figure) < 7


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
    """Three layered blotches over a base tone."""
    out = np.tile(np.array(tones[0], float), (len(where), 1))
    for k, tone in enumerate(tones[1:]):
        n = noise(where, cell * (1 - 0.12 * k), 11 + k)
        m = np.clip((n - 0.57) * 16, 0, 1)[:, None]
        out += m * (np.array(tone, float) - out)
    return out


def line(value, at, half):
    """A stitched seam: coverage near `value == at`."""
    return np.clip(half + 0.8 - np.abs(value - at), 0, 1)


def dress(colour, where, facing, owner):
    """Colour everything but the skin from its place on the body (sculpt pixels)."""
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

    # Grey-green field shirt and helmet cover, plain sand trousers.
    shirt = camo(where, [(105, 108, 80), (72, 82, 58), (138, 132, 100), (88, 72, 50)], 19)
    cloth = fill(["shirt", "sleeve"], shirt)
    fill(["collar"], shirt * [1.2, 1.17, 1.1])
    helmet = fill(["helmet"], camo(where, [(106, 108, 78), (70, 80, 54), (142, 134, 98), (94, 76, 52)], 17))
    band = fill(["band"], (86, 86, 60))
    legs = fill(["leg", "cargo", "pelvis"], camo(where, [(168, 130, 82), (150, 114, 70), (180, 144, 94)], 24))
    kit = fill(["vest", "strap", "pouch", "sidepouch", "holster"], (62, 64, 45))
    fill(["belt"], (58, 56, 40))
    fill(["buckle"], (44, 46, 44))
    fill(["rail"], (70, 72, 54))
    mount = fill(["mount"], (52, 54, 50))
    shade(mount, (np.abs(x - MID) < 15) & (np.abs(y - 90) < 20), 0.5)
    shade(mount, line(y, 90, 24) - line(y, 90, 20), 1.5)
    fill(["liner"], (26, 24, 18))
    fill(["map"], (186, 168, 124))
    hair = fill(["curl"], (66, 36, 20))
    colour[hair] += (np.clip((noise(where, 8.0, 21) - 0.45) * 2.4, 0, 1)[:, None] * [46, 26, 12])[hair]

    # Sleeves: a rolled cuff and a shoulder pocket seam.
    cuff = owner == "sleeve"
    roll = np.clip((y - 556) / 6, 0, 1)
    colour[cuff] += (roll[:, None] * (np.array([134, 122, 88]) - colour))[cuff]
    shade(cuff, line(y, 556, 2) + line(y, 578, 1.5), 0.62)
    shade(owner == "shirt", line(off, 0, 1.5) * (facing[:, 2] > 0.5), 0.6)
    shade(owner == "collar", line(y, 340, 2), 1.18)

    # Helmet: seams over the crown and stitched webbing.
    shade(helmet, line(off, 58 + (y - 20) * 0.24, 1.6), 0.68)
    shade(helmet, line(y, 62, 1.4), 0.72)
    shade(helmet, line(y, 140 + (d < -40) * 56, 3), 0.78)
    shade(band, ((x + d) % 26 < 3).astype(float), 0.68)

    # Carrier: webbing rows, their stitching and a piped edge.
    vest = owner == "vest"
    for top in (462, 488, 514):
        row = np.clip((y - top) / 2, 0, 1) * np.clip((top + 17 - y) / 2, 0, 1) * (off < 98)
        shade(vest, row, 1.45)
        shade(vest, line(y, top + 20, 2) * (off < 98), 0.5)
        shade(vest, row * ((x - MID + 8) % 25 < 3.5), 0.55)
    shade(vest, line(off, 112, 2), 0.6)
    strap = owner == "strap"
    for top in (330, 362, 394, 426):
        shade(strap, line(y, top, 7), 1.26)
        shade(strap, line(y, top + 10, 2), 0.55)
    # Pouches: a flap with its shadow and a press stud.
    pouch = owner == "pouch"
    k = np.clip(np.round((x - MID) / 52), -2, 2)
    mid_x = MID + 52 * k
    front = pouch & (d > 0)
    colour[front] *= 1.1
    colour[front & (y < 582)] *= 1.18
    shade(front, line(y, 583, 2.2), 0.42)
    shade(front, line(np.abs(x - mid_x), 21, 2.2), 0.5)
    shade(front, np.clip(5 - np.hypot(x - mid_x, y - 578), 0, 1), 1.9)
    side = owner == "sidepouch"
    colour[side & (y < 586)] *= 1.16
    shade(side, line(y, 587, 2.2), 0.45)
    shade(owner == "holster", line(y, 572, 3), 0.5)
    chart = owner == "map"
    shade(chart, ((y % 16 < 2) | ((x + y) % 23 < 2)).astype(float), 0.72)

    # Trousers: creases behind the knee and above the boot, cargo flaps, side seams.
    leg = owner == "leg"
    crease = np.sin(y * 0.16 + noise(where, 34, 9) * 9)
    bunched = np.exp(-(((y - 1040) / 46) ** 2)) + 0.7 * np.exp(-(((y - 880) / 40) ** 2)) + 0.6 * np.exp(-(((y - 700) / 30) ** 2))
    shade(leg, bunched * np.clip(crease, 0, 1), 0.7)
    shade(leg, bunched * np.clip(-crease, 0, 1), 1.16)
    shade(leg, line(y, 1068, 3), 0.62)
    cargo = owner == "cargo"
    colour[cargo] *= 0.96
    colour[cargo & (y < 796)] *= 1.1
    shade(cargo, line(y, 797, 2.6), 0.5)
    shade(cargo, line(y, 872, 1.5) + line(off, 190, 1.5), 0.72)
    shade(cargo, np.clip(6 - np.hypot(off - 146, y - 778), 0, 1), 0.45)

    # Boots: worn leather, a rounded toe cap, crossed laces and a treaded sole.
    boot = fill(["boot"], (138, 90, 52))
    colour[boot] += (weave[:, None] * [44, 32, 20])[boot]
    bx = np.minimum(x, 2 * MID - x) - 503
    toe = np.clip((d - 82) / 3, 0, 1) * (y > 1140)
    shade(boot, toe, 0.84)
    shade(boot, line(d, 82, 2.4) * (y > 1140), 0.55)
    lace = (y > 1062) & (y < 1164) & (np.abs(bx) < 30) & (facing[:, 2] > 0.2) & (d > 0)
    phase = ((y - 1062) % 25) / 25 * 2 - 1
    cross = np.clip(4.4 - np.abs(np.abs(bx) - np.abs(phase) * 24), 0, 1)
    colour[boot & lace] *= 0.74
    colour[boot & lace] += (cross[:, None] * (np.array([172, 136, 94]) - colour))[boot & lace]
    colour[boot & (np.hypot(np.abs(bx) - 27, (y - 1062) % 25 - 1) < 4) & lace] = (56, 40, 26)
    shade(boot, line(y, 1056, 4), 0.6)
    sole = boot & (y > 1186)
    colour[sole] = (58, 42, 30)
    colour[sole] += (weave[:, None] * 16)[sole]
    shade(sole, ((y > 1206) & ((x + d) % 27 < 9)).astype(float), 0.45)
    colour[boot & (line(y, 1186, 2.5) > 0)] = (180, 136, 88)

    # Tactical gloves: cuff strap, padded knuckle plate, finger joints.
    glove = fill(["glove"], (100, 66, 44))
    colour[glove] += (weave[:, None] * [30, 22, 15])[glove]
    for at, half in ((628, 3.5), (646, 3), (692, 2), (722, 2), (752, 2)):
        shade(glove, line(y, at, half), 0.76)
    colour[glove & (y > 632) & (y < 643)] = (68, 46, 32)
    pad = glove & (np.abs(y - 705) < 9) & (d > -16)
    colour[pad] *= 1.3
    shade(glove, (line(y, 694, 1) + line(y, 716, 1)) * (d > -16), 0.7)

    fabric = cloth | helmet | legs | kit | band
    colour[fabric] *= 1 + (grain * 0.17 + weave * 0.08)[fabric, None]
    colour[boot | glove] *= 1 + grain[boot | glove, None] * 0.2
    # Light from above, baked softly so folds and ledges read from the game camera.
    dressed = ~np.isin(owner, SKIN)
    colour[dressed] *= (1 - 0.14 * np.clip(facing[:, 1], -0.6, 1))[dressed, None]


def badges(colour, where, owner):
    """Shoulder flag, the back flag and the tally patch on the chest."""
    x, y, d = where.T

    def stripes(rows, u, v):
        u, v = u[rows], v[rows]
        flag = np.where((np.floor(np.clip(v, 0, 0.999) * 7).astype(int) % 2 == 0)[:, None], [182, 40, 40], [228, 220, 204])
        # The union sits on the viewer's right, as worn on the right shoulder.
        flag = np.where(((u > 0.52) & (v < 0.56))[:, None], [40, 50, 104], flag)
        star = (u > 0.52) & (v < 0.56) & (np.mod(u * 14, 2) < 0.8) & (np.mod(v * 12, 2) < 0.8)
        flag[star] = (226, 224, 220)
        edge = (u < 0.06) | (u > 0.94) | (v < 0.08) | (v > 0.92)
        colour[rows] = np.where(edge[:, None], [150, 118, 62], flag)

    rows = owner == "flag"
    if rows.any():
        a, b = np.array([(461, 440, -18), (506, 378, -13)], float)
        along = (b - a) / np.linalg.norm(b - a)
        side = np.array([along[1], -along[0], 0])
        side /= np.linalg.norm(side)
        out = np.cross(side, along)
        out = out if out[2] >= 0 else -out
        t = (where - a) @ (b - a) / ((b - a) @ (b - a))
        offset = where - a - t[:, None] * (b - a)
        turn = np.degrees(np.arctan2(offset @ side, offset @ out))
        stripes(rows, 1 - (turn - 20) / 50, (0.9 - t) / 0.7)
    back = (owner == "vest") & (d < -40) & (abs(x - MID) < 44) & (abs(y - 408) < 29)
    stripes(back, (MID + 44 - x) / 88, (y - 379) / 58)
    patch = (owner == "vest") & (d > 40) & (abs(x - MID) < 46) & (abs(y - 430) < 25)
    colour[patch] = (178, 156, 112)
    colour[patch & ((abs(x - MID) > 42) | (abs(y - 430) > 21))] = (98, 86, 60)
    tally = np.zeros(len(x), bool)
    for dx in (-18, -6, 6, 18):
        tally |= (abs(x - MID - dx) < 3) & (abs(y - 430) < 14)
    tally |= (abs((y - 430) + (x - MID) * 0.32) < 2.8) & (abs(x - MID) < 29)
    colour[patch & tally] = (74, 38, 24)


# The close-up reads face, helmet front and chest badge: each gets a flat chart of its own in the
# top strip, taller than wide because the game tiers halve the height (resident_panels.py). Pieces, painting window (x0, y0, x1, y1), map window (u0, u1), how squarely they face.
STRIP, LEGS = 0.48, 0.22
FLAG_WINDOW = (420, 345, 505, 435)
# Pieces, painting window (x0, y0, x1, y1), map window (u0, v0, u1, v1), how squarely they face.
FLAT = [
    (("face",), (522, 128, 730, 306), (0.0, 0.0, 0.29, STRIP), 0.3),
    (("helmet", "band"), (470, 4, 782, 214), (0.29, 0.0, 0.62, STRIP), 0.45),
    (("vest",), (486, 362, 766, 618), (0.62, 0.0, 0.86, STRIP), 0.75),
    (("flag",), FLAG_WINDOW, (0.86, 0.0, 1.0, STRIP / 2), -0.2),
    # One trouser leg and boot serve both sides.
    (("leg", "cargo", "boot"), (420, 660, 640, 1228), (0.0, STRIP, LEGS, 1.0), 0.35),
]


def unwrap(points, faces, part, normal, size):
    facing = normal[faces][:, :, 2].mean(1)
    owner = part[faces[:, 0]]
    chart = np.full(len(faces), -1)
    for i, (pieces, _, _, least) in enumerate(FLAT):
        chart[np.isin(owner, pieces) & (facing > least)] = i
    atlas = xatlas.Atlas()
    # Spend the map on what the camera reads.
    gain = np.select(
        [part == "face", np.isin(part, ["vest", "pouch"]), part == "glove", part == "boot", np.isin(part, ["curl", "pelvis", "neck", "belt", "liner"])],
        [1.8, 1.4, 1.25, 1.1, 0.5],
        1.0,
    )
    offset = {k: i * 5000.0 for i, k in enumerate(np.unique(part))}
    spread = points * gain[:, None] + [[offset[k], 0, 0] for k in part]
    atlas.add_mesh(spread.astype(np.float32), faces[chart < 0].astype(np.uint32))
    charts, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    charts.max_iterations, charts.max_cost = 3, 16
    pack.resolution, pack.padding, pack.bruteForce = size, 4 if size > 1000 else 2, True
    atlas.generate(charts, pack)
    if size > 1000:
        print("map", atlas.width, atlas.height, "used", atlas.utilization)
    mapping, packed, uv = atlas[0]
    uv = uv * [1 - LEGS, 1 - STRIP] + [LEGS, STRIP]
    mapping, uv = list(mapping), list(uv)
    indices = np.zeros((len(faces), 3), int)
    indices[chart < 0] = packed
    for i, (_, (x0, y0, x1, y1), (u0, v0, u1, v1), _) in enumerate(FLAT):
        chosen = faces[chart == i]
        unique, inverse = np.unique(chosen, return_inverse=True)
        at = points[unique]
        s = np.clip((at[:, 0] - x0) / (x1 - x0), 0, 1)
        t = np.clip((at[:, 1] - y0) / (y1 - y0), 0, 1)
        gap = 0.006
        indices[chart == i] = inverse.reshape(-1, 3) + len(mapping)
        mapping += list(unique)
        uv += list(np.column_stack([u0 + gap + s * (u1 - u0 - 2 * gap), v0 + gap + t * (v1 - v0 - 2 * gap)]))
    return np.array(mapping), indices, np.array(uv)


def spread(colour, used, size):
    texture = np.zeros((size, size, 3))
    texture[used] = colour
    nearest = distance_transform_edt(~used, return_distances=False, return_indices=True)
    return texture[tuple(nearest)].clip(0, 255).round().astype(np.uint8)


def mirrored(faces, repeated, twin, mapping, indices, uv):
    """Give the repeated faces the map corners of the faces they mirror."""
    row = np.cumsum(~repeated) - 1
    corners = indices[row[twin[repeated]]][:, [0, 2, 1]]
    pairs = np.column_stack([corners.ravel(), faces[repeated].ravel()])
    unique, inverse = np.unique(pairs, axis=0, return_inverse=True)
    extra = inverse.reshape(-1, 3) + len(mapping)
    return np.concatenate([mapping, unique[:, 1]]), np.concatenate([indices, extra]), np.concatenate([uv, uv[unique[:, 0]]])


def bake(lod, near=None, fear=False):
    """Paint one LOD. The coarse shells sit off the paintings, so `near` hands them the finished LOD0 surface."""
    points, faces, part, twin = sculpt(lod)
    normal = normals(points, faces)
    repeated = (twin >= 0) & np.isin(part[faces[:, 0]], SHARED)
    own = faces[~repeated]
    size = SIZE[lod]
    mapping, indices, uv = unwrap(points, own, part, normal, size)
    flat = np.concatenate([uv * size, np.zeros((len(uv), 1))], 1)[indices]
    face, _, bary = raster(flat, size, size)
    used = face >= 0
    corner = mapping[indices[face[used]]]
    weight = bary[used][:, :, None]
    where = (points[corner] * weight).sum(1)
    facing = (normal[corner] * weight).sum(1)
    facing /= np.maximum(np.linalg.norm(facing, axis=1, keepdims=True), 1e-9)
    owner = part[corner[:, 0]]
    if near is not None:
        colour = np.zeros((len(where), 3))
        for k in np.unique(owner):
            rows, known = owner == k, near[2] == k
            _, at = cKDTree(np.hstack([near[0], near[1] * 25])[known]).query(np.hstack([where, facing * 25])[rows], k=4)
            colour[rows] = near[3][known][at].mean(1)
        return points, faces, part, normal, *mirrored(faces, repeated, twin, mapping, indices, uv), spread(colour, used, size), None
    label = np.unique(part, return_inverse=True)[1][faces[:, 0]]
    mine = label[~repeated]
    colour, total = np.zeros((len(where), 3)), np.zeros(len(where))
    for name in VIEWS:
        rgb, figure = painting(name, fear)
        tri = picture(points, name)[faces]
        shown, depth, _ = raster(tri, WIDTH, HEIGHT)
        shown = np.where(shown >= 0, label[shown], -1)
        # Stay off the picture's border between two pieces, where their colours mix.
        solid = (minimum_filter(shown, 3) == maximum_filter(shown, 3)) * (shown + 1) - 1
        at = picture(where, name)
        pixel = [at[:, 1] - 0.5, at[:, 0] - 0.5]
        # Forgive the thickness of one facet at grazing angles.
        front = map_coordinates(depth, pixel, order=0, mode="nearest") - at[:, 2] < 3.5
        front &= map_coordinates(solid, pixel, order=0, mode="nearest") == mine[face[used]]
        front &= map_coordinates(figure.astype(np.uint8), pixel, order=0, mode="nearest") > 0
        toward = facing @ np.array(VIEWS[name][1], float)
        amount = np.where(front, np.clip((toward - 0.12) / 0.88, 0, 1) ** (2.2 if name in ("front", "back") else 3.4), 0)
        amount *= {"front": 1.6, "back": 1.0}.get(name, 0.8)
        # Only the front picture shows the face well. The arm hides the flank in the side pictures.
        if name in ("left", "right"):
            amount = np.where(owner == "face", 0, amount)
        sample = np.stack([map_coordinates(rgb[:, :, i], pixel, order=1, mode="nearest") for i in range(3)], 1)
        colour += sample * amount[:, None]
        total += amount
    seen = total > 0.02
    colour[seen] /= total[seen, None]
    for k in np.intersect1d(np.unique(owner), SKIN):
        rows = owner == k
        hidden = rows & ~seen
        known = np.flatnonzero(rows & seen)
        if not hidden.any() or not len(known):
            continue
        stretch = np.array([1, 1, 0.4])
        _, near = cKDTree(where[known] * stretch).query(where[hidden] * stretch, k=6)
        colour[hidden] = colour[known[near]].mean(1)
    # The front picture smears round the sides of the head: plain skin and stubble take over there.
    head_ = owner == "face"
    side = head_ * np.clip((0.62 - facing[:, 2]) / 0.3, 0, 1) * (np.abs(where[:, 0] - MID) > 55)
    if side.any():
        skin = np.median(colour[head_ & (facing[:, 2] > 0.8)], axis=0)
        jaw = np.clip((where[:, 1] - 248) / 14, 0, 1) * (where[:, 2] > -5) * np.clip(noise(where, 3.0, 31) * 1.6 - 0.3, 0, 1)
        plain = skin + jaw[:, None] * 0.6 * (np.array([90, 66, 54]) - skin)
        colour += side[:, None] * (plain - colour)
    for k, gain in TINT.items():
        colour[owner == k] *= gain
    dress(colour, where, facing, owner)
    badges(colour, where, owner)
    # Soft contact shade under the helmet, the chest pouches and the arms' roots.
    shade = np.ones(len(where))
    face_ = np.isin(owner, ["face", "ear", "curl"])
    shade[face_] -= 0.24 * np.clip((168 - where[face_, 1]) / 30, 0, 1)
    low = (owner == "vest") & (where[:, 2] > 40)
    shade[low] -= 0.25 * np.exp(-(((where[low, 1] - 606) / 12) ** 2))
    thigh = (owner == "leg") | (owner == "pelvis")
    shade[thigh] -= 0.28 * np.clip((700 - where[thigh, 1]) / 50, 0, 1)
    colour *= shade[:, None]
    texture = spread(colour, used, size)
    return points, faces, part, normal, *mirrored(faces, repeated, twin, mapping, indices, uv), texture, (where, facing, owner, colour)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for fear in (False, True):
        near = None
        for lod in range(3):
            points, faces, part, _, mapping, indices, uv, texture, surface = bake(lod, near, fear)
            near = near or surface
            if fear:
                Image.fromarray(texture).save(OUT / f"lod{lod}.fear.png")
                continue
            points = proportion(points, part)
            material = trimesh.visual.material.PBRMaterial(baseColorTexture=Image.fromarray(texture), metallicFactor=0)
            flipped = np.column_stack([uv[:, 0], 1 - uv[:, 1]])
            mesh = trimesh.Trimesh(space(points)[mapping], indices, process=False, visual=trimesh.visual.TextureVisuals(uv=flipped, material=material))
            mesh.export(OUT / f"lod{lod}.glb")
            # Same axes and unit height as surface_transfer.paint.
            scan = space(points)[:, [2, 1, 0]] * [1, 1, -1]
            scan[:, 1] -= scan[:, 1].min()
            np.savez(OUT / f"lod{lod}.pieces.npz", points=scan / scan[:, 1].max(), part=part)
            print(lod, len(faces), "triangles", texture.shape)
