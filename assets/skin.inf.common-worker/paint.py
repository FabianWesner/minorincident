"""Join the scan's head and boots to the sculpted clothes and arms, unwrap and paint all three tiers.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.inf.common-worker/paint.py [--look file.png]

Cloth takes its colour from the registered paintings (front, back, both sides). Skin, nails and curls are
painted along their own tubes. Writes lodN.glb and lodN.pieces.npz for tools/blender/figures/reconstruction.py.
"""

from pathlib import Path
import sys

import numpy as np
from numba import njit
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates, maximum_filter, minimum_filter
from scipy.spatial import cKDTree
import trimesh
import xatlas

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from sculpt import MID, sculpt, to_pixels, to_scan

HIGHS = Path.home() / "Workspace/trellis-highs"
SCAN = HIGHS / "astra-common-worker/refined/downstream/fal-trellis-2/matched"
OUT = HIGHS / "astra-common-worker/sculpted/downstream/fal-trellis-2/matched"
PAINT = HIGHS / "refine-common-worker/fit"
SIZE = [2048, 512, 256]
# Picture right and view axis in (x, y, d).
VIEWS = {"0": ((1, 0, 0), (0, 0, 1)), "180": ((-1, 0, 0), (0, 0, -1)), "90": ((0, 0, -1), (1, 0, 0)), "-90": ((0, 0, 1), (-1, 0, 0))}
SKIN, CLOTH = ["fore", "palm", "finger"], ["jacket", "stump", "leg", "seat"]
STANDS_FOR = {"jacket": ["jacket", "shirt", "tie", "collar", "seat"], "sleeve": ["sleeve", "cuff", "stump"], "leg": ["leg", "seat"]}


@njit(cache=True)
def raster(tri, w, h):
    face = np.full((h, w), -1, np.int32)
    depth = np.full((h, w), -1e9, np.float64)
    bary = np.zeros((h, w, 3), np.float64)
    for i in range(len(tri)):
        a, b, c = tri[i]
        det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(det) < 1e-9:
            continue
        for y in range(max(0, int(min(a[1], b[1], c[1]) - 1)), min(h - 1, int(max(a[1], b[1], c[1]) + 1)) + 1):
            for x in range(max(0, int(min(a[0], b[0], c[0]) - 1)), min(w - 1, int(max(a[0], b[0], c[0]) + 1)) + 1):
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


def picture(points, view):
    right, axis = np.array(VIEWS[view], float)
    return np.column_stack([MID + points @ right, points[:, 1], points @ axis])


def normals(points, faces):
    n = np.zeros_like(points)
    cross = np.cross(points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]])
    _, same = np.unique(points.round(2), axis=0, return_inverse=True)
    same = same.ravel()
    for k in range(3):
        np.add.at(n, same[faces[:, k]], -cross)
    n = n[same]
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def noise(where, size, seed=0.0):
    """Uneven blots, 0..1."""
    x, y, d = (where / size + seed).T
    n = np.sin(x * 2.1 + 1.7 * np.sin(y * 1.3 + d)) + np.sin(y * 2.7 + 1.9 * np.sin(d * 1.9 + x * 0.8)) + np.sin(d * 2.3 + 1.4 * np.sin(x * 1.6 - y))
    return np.clip(0.5 + n / 3, 0, 1)


def blot(where, size, seed, low, high):
    """Spots with crisp, uneven rims."""
    n = 0.72 * noise(where, size, seed) + 0.2 * noise(where, size * 0.36, seed + 3) + 0.08 * noise(where, size * 0.13, seed + 7)
    return np.clip((n - low) / (high - low), 0, 1)[:, None]


def scan(lod):
    """Head and boots of the refined scan with their finished paint."""
    m = trimesh.load(SCAN / f"lod{lod}.glb", force="mesh", process=False)
    texture = np.asarray(m.visual.material.baseColorTexture.convert("RGB")).astype(float)
    v, f, uv = np.asarray(m.vertices), np.asarray(m.faces), np.asarray(m.visual.uv)
    p = to_pixels(v)
    c = p[f].mean(1)
    head = (c[:, 1] < 246) | (c[:, 1] < 345) & (abs(c[:, 0]) < 110) & (c[:, 2] > (c[:, 1] - 235) * 0.63)
    boot = (c[:, 1] > 884) | (c[:, 1] > 852) & (c[:, 2] > 28)
    h, w = texture.shape[:2]
    parts = {}
    for name, keep in (("head", head),) if lod else (("head", head), ("boot", boot)):
        used, faces = np.unique(f[keep], return_inverse=True)
        parts[name] = (p[used], faces.reshape(-1, 3), np.column_stack([uv[used, 0] * w, (1 - uv[used, 1]) * h]))
    if "boot" in parts:
        # The cut edge of the scanned boot stood out behind the hem as dark splinters. Draw it in under the cloth.
        rim = parts["boot"][0]
        away = np.column_stack([abs(rim[:, 0]) - 136, rim[:, 2] + 52]) / [66, 70]
        far = np.linalg.norm(away, axis=1)
        pull = np.clip((930 - rim[:, 1]) / 22, 0, 1) * (rim[:, 2] < 14) * (far > 0.92)
        away *= (1 + (0.92 / np.maximum(far, 0.92) - 1) * pull)[:, None]
        rim[:, 0] = np.sign(rim[:, 0]) * (away[:, 0] * 66 + 136)
        rim[:, 2] = away[:, 1] * 70 - 52
    near = trimesh.Trimesh(v, f[head], process=False)
    # Rags of the scanned neck hung below the jaw.
    skull = parts["head"][0]
    skull[(skull[:, 1] > 331) & (skull[:, 2] < 104), 1] = 331
    surface, which = trimesh.sample.sample_surface(near, 60000, seed=1)
    return parts, texture, (to_pixels(surface), near.face_normals[which] * [1, -1, 1])


def assemble(lod):
    parts, texture, scalp = scan(lod)
    points, faces, part, tube = sculpt(lod, scalp)
    old = np.zeros((len(points), 2))
    for name, (p, f, st) in parts.items():
        faces = np.vstack([faces, f + len(points)])
        points, old = np.vstack([points, p]), np.vstack([old, st])
        part = np.append(part, [name] * len(p))
        tube = np.vstack([tube, np.zeros((len(p), 3))])
    if lod:
        # The exporter scales by standing height. Every tier reaches the same crown and the same ground.
        points[np.argmax(points[:, 1] * 1.0), 1] = 965.2
        points[points[:, 1] > 960, 1] = 965.2
    else:
        print("ground", points[:, 1].max(), "crown", points[:, 1].min())
    return points, faces, part.astype(object), tube, old, texture


def unwrap(points, faces, part, size):
    atlas = xatlas.Atlas()
    fine = size > 1000
    group = np.array(["hand" if k in SKIN[:2] else k for k in part])
    gain = {"head": 1.9, "finger": 1.45, "hand": 1.3, "boot": 1.1, "collar": 1.2, "tie": 1.2, "shirt": 1.0, "neck": 0.4, "seat": 0.6, "curl": 0.9}
    if not fine:
        gain = {"head": 1.5}
    scale = np.array([gain.get(k, 1.0) for k in group])
    where = []
    for k in np.unique(group):
        own = faces[group[faces[:, 0]] == k]
        used, local = np.unique(own, return_inverse=True)
        where.append(used)
        atlas.add_mesh((points * scale[:, None])[used].astype(np.float32), local.reshape(-1, 3).astype(np.uint32))
    charts, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    charts.max_iterations, charts.max_cost = 3, 5 if fine else 14
    pack.resolution, pack.padding, pack.bruteForce = size, 7 if fine else 2, True
    atlas.generate(charts, pack)
    print("atlas", atlas.width, atlas.height, "utilization", round(float(atlas.utilization), 3))
    mapping, indices, uv, count = [], [], [], 0
    for i, used in enumerate(where):
        m, f, st = atlas[i]
        mapping.append(used[m])
        indices.append(f.astype(int) + count)
        uv.append(st)
        count += len(m)
    # A square map, whatever shape the packer chose.
    return np.concatenate(mapping), np.vstack(indices), np.vstack(uv)


def mix(colour, rows, target, amount):
    colour[rows] += (np.asarray(target, float) - colour[rows]) * np.broadcast_to(amount, (len(colour), 1))[rows]


def project(where, facing, owner, points, faces, part, label):
    """Blend the paintings on cloth. Each texel looks up only views that show its own piece."""
    names = np.unique(part.astype(str))
    code = {k: i for i, k in enumerate(names)}
    face_code = np.array([code[k] for k in part[faces[:, 0]]])
    mine = np.array([code[k] for k in owner])
    colour, total = np.zeros((len(where), 3)), np.zeros(len(where))
    for view in VIEWS:
        rgb = np.asarray(Image.open(PAINT / f"reg_{view}.png").convert("RGB")).astype(float)
        drawn = minimum_filter(np.asarray(Image.open(PAINT / f"mask_{view}.png").convert("L")), 7)
        shown, depth, _ = raster(picture(points, view)[faces], 1000, 1000)
        shown = np.where(shown >= 0, face_code[shown], -1)
        solid = np.where(minimum_filter(shown, 5) == maximum_filter(shown, 5), shown, -1)
        axis = np.array(VIEWS[view][1], float)
        # Nobody painted the inside of a leg or sleeve: borrow the outside of the other one.
        inner = np.isin(owner, ["leg", "sleeve", "cuff", "stump"]) & (where[:, 0] * axis[0] < 0)
        moved = where.copy()
        moved[inner, 0] *= -1
        at = picture(moved, view)
        if view == "0":
            # Smaller holes at the knees than the painting has.
            for k in (375, 625):
                delta = at[:, :2] - [k, 748]
                r = np.linalg.norm(delta / [62, 74], axis=1)
                grow = 1 + 0.55 * np.clip(1.25 - r, 0, 1)
                legs = owner == "leg"
                at[legs, :2] = ([k, 748] + delta * grow[:, None])[legs]
        pixel = [at[:, 1] - 0.5, at[:, 0] - 0.5]
        front = map_coordinates(depth, pixel, order=0, mode="nearest") - at[:, 2] < np.where(inner, 200, 9)
        front &= map_coordinates(solid, pixel, order=0, mode="nearest") == mine
        front &= map_coordinates(drawn, pixel, order=0, mode="nearest") > 127
        # The hanging arms cover the sides of the jacket. The torn stumps are painted by hand.
        # One hole per knee: the side views show the same wound a second time.
        front &= ~((owner == "leg") & (axis[0] != 0) & (abs(where[:, 1] - 752) < 60) & (where[:, 2] > 2))
        front &= ~np.isin(owner, ["jacket"] if axis[0] else []) & (owner != "stump")
        toward = np.clip(facing @ axis, 0, 1)
        amount = np.where(front, np.clip((toward - 0.2) / 0.8, 0, 1) ** (2 if axis[2] else 3.5), 0)
        colour += np.stack([map_coordinates(rgb[:, :, i], pixel, order=1, mode="nearest") for i in range(3)], 1) * amount[:, None]
        total += amount
    seen = total > 0.02
    colour[seen] /= total[seen, None]
    return colour, seen


def cloth(where, facing, owner, tube, colour, seen):
    """Fill what no painting shows, clean what leaked over a border and hold every cloth to its hue."""
    r, g, b = colour.T
    light = colour.mean(1)
    # Fair backdrop on denim, purple on the shirt.
    denim = np.isin(owner, CLOTH)
    seen &= ~(denim & (light > 105) & (r - g < 40) & ~((owner == "leg") & (abs(where[:, 1] - 748) < 80)))
    seen &= ~(np.isin(owner, ["sleeve", "cuff"]) & (b > g + 6) & (r < 150))
    seen &= ~((owner == "sleeve") & (light < 74) & (r < g * 1.7))
    seen &= ~((owner == "cuff") & ((light < 96) & (r < g * 1.5) | (light < 78)))
    seen &= ~((owner == "sleeve") & (light < 64) & (where[:, 1] > 418))
    seen &= ~((owner == "jacket") & (abs(where[:, 0]) < 96) & (where[:, 1] < 335) & (where[:, 2] > -40) & (light > 84))
    seen &= ~(np.isin(owner, ["shirt", "collar"]) & (light < 95) & (r < g * 1.7))
    seen &= ~((owner == "tie") & (r < g * 1.8))
    back = np.asarray(Image.open(PAINT / "reg_180.png").convert("RGB")).astype(float)
    # A clean stretch of denim between the shoulder blades, repeated around the sides.
    lap = lambda t, a, w: a + abs((t / w) % 2 - 1) * w
    u = where[:, 0] * abs(facing[:, 2]) + where[:, 2] * abs(facing[:, 0])
    pixel = [lap(where[:, 1], 400, 150), lap(u + 40, 530, 70)]
    weave = np.stack([map_coordinates(back[:, :, i], pixel, order=1) for i in range(3)], 1)
    hidden = ~seen
    rows = hidden & denim
    colour[rows] = weave[rows]
    # The filled part of a leg takes the brightness of the painted cloth beside it.
    rows = hidden & (owner == "leg")
    known = np.flatnonzero(seen & (owner == "leg") & (light > 30) & (light < 100) & (r - g < 34))[::30]
    _, near = cKDTree(where[known]).query(where[rows], k=16)
    colour[rows] *= (light[known[near]].mean(1) / 58)[:, None].clip(0.6, 1.5)
    for k in np.unique(owner):
        rows = hidden & (owner == k)
        # Rags and shade along the outline must not spread over a bare sleeve.
        floor = {"sleeve": 88, "cuff": 125, "shirt": 120, "collar": 120}.get(k, 0)
        known = np.flatnonzero(seen & (owner == k) & (light > floor))
        if k in CLOTH or k in SKIN or k in ("head", "boot", "curl", "neck") or not rows.any() or len(known) < 9:
            continue
        _, near = cKDTree(where[known]).query(where[rows], k=7)
        colour[rows] = colour[known[near]].mean(1)
    # Linen that the head covers in every painting.
    linen = hidden & np.isin(owner, ["collar", "shirt"]) & (where[:, 1] < 380)
    colour[linen] = (np.array([206, 190, 166]) * (0.82 + 0.2 * noise(where, 12)[:, None]))[linen]
    mix(colour, linen, (142, 34, 28), blot(where, 9, 2.0, 0.74, 0.8) * 0.85)
    # The chin and the belt shade the knot and the tip in every painting: the same red silk, by hand.
    silk = np.array([140, 20, 25]) * (0.74 + 0.3 * noise(where, 16, 3.0) + 0.09 * np.sin((where[:, 0] + where[:, 1]) * 1.5))[:, None]
    ends = np.maximum(np.clip((404 - where[:, 1]) / 14, 0, 1), np.clip((where[:, 1] - 596) / 24, 0, 1))
    mix(colour, owner == "tie", silk[owner == "tie"], ends[:, None])
    # The paintings shade purple towards mud at grazing angles. Keep one plum denim.
    light = colour.mean(1, keepdims=True)
    warm = np.clip((colour[:, :1] - colour[:, 2:3] - 24) / 30, 0, 1)
    bloody = np.clip((colour[:, :1] - colour[:, 1:2] - 30) / 25, 0, 1)
    plum = light * [1.12, 0.84, 1.14]
    amount = 0.85 * (1 - bloody) * (1 - 0.6 * warm * (light > 74))
    mix(colour, denim, plum[denim], amount)
    # Torn armholes: a stitched line, then pale threads.
    stump = owner == "stump"
    down = tube[:, 0]
    thread = np.exp(-(((down - 0.5) / 0.035) ** 2)) * (np.sin(np.arctan2(tube[:, 2], tube[:, 1]) * 34) > -0.2)
    mix(colour, stump, (164, 104, 76), 0.75 * thread[:, None])
    mix(colour, stump, (150, 108, 92), 0.7 * np.clip((down - 0.6) / 0.07, 0, 1)[:, None] * (0.4 + 0.6 * noise(where, 4)[:, None]))
    inside = np.clip((where[:, 1] - 868) / 14, 0, 1)[:, None] * (facing[:, 1:2] > 0.3)
    mix(colour, owner == "leg", (24, 17, 22), 0.8 * inside)


def skin(where, facing, owner, tube, colour):
    """Sage arms with patches of blood, thick fingers with pale nails."""
    rows = np.isin(owner, SKIN)
    p = np.column_stack([abs(where[:, 0]), where[:, 1], where[:, 2]]) + np.where(where[:, :1] > 0, 77.0, 0.0)
    tone = np.array([136, 144, 102.0]) * (0.86 + 0.24 * noise(p, 21, 1.0)[:, None]) * (0.95 + 0.1 * noise(p, 5, 4.0)[:, None])
    tone += (np.array([164, 150, 112]) - tone) * blot(p, 26, 5.0, 0.55, 0.85) * 0.5
    along, back, side = tube.T
    finger = owner == "finger"
    # Folds over the knuckles and shade between the fingers.
    crease = np.exp(-(((along - 0.52) / 0.022) ** 2)) + 0.8 * np.exp(-(((along - 0.475) / 0.018) ** 2)) + 0.7 * np.exp(-(((along - 0.79) / 0.02) ** 2))
    tone[finger] *= (1 - 0.34 * crease * np.clip(back + 0.4, 0, 1))[finger, None]
    tone[finger] *= (1 - 0.3 * np.clip(abs(side) - 0.62, 0, 1) - 0.42 * np.clip(0.3 - along, 0, 0.3) / 0.3 * (abs(side) > 0.35))[finger, None]
    # Raised knuckles catch the light.
    tone[finger] *= (1 + 0.14 * np.exp(-(((along - 0.6) / 0.07) ** 2)) * np.clip(back, 0, 1))[finger, None]
    palm = np.isin(owner, SKIN[:2])
    tendon = np.cos((where[:, 2] + 8) / 32 * 2 * np.pi)
    tone[palm] *= (1 - 0.1 * np.clip(tendon, 0, 1) * np.clip((where[:, 1] - 560) / 40, 0, 1))[palm, None]
    red = np.array([138, 32, 26.0]) * (0.72 + 0.5 * noise(p, 9, 2.0)[:, None])
    spots = blot(p, 27, 9.0, 0.69, 0.78) * np.where(finger, 0.5, 0.9)[:, None]
    fine = blot(p, 9, 3.0, 0.84, 0.88) * 0.75
    # Red fingertips, broken by green.
    dipped = np.clip((along - 0.7 + 0.42 * (noise(p, 10, 6.0) - 0.5)) / 0.07, 0, 1)[:, None] * finger[:, None] * 0.86
    dipped *= 1 - 0.75 * blot(p, 13, 8.0, 0.56, 0.7)
    tone += (red - tone) * np.maximum(np.maximum(spots, fine), dipped)
    nail = np.maximum(((along - 0.93) / 0.09) ** 2 + (side / 0.5) ** 2, (back < 0.15) * 9)
    plate = finger & (nail < 1)
    tone[plate] = (np.array([142, 98, 78]) * (0.72 + 0.4 * noise(p, 6, 5.0)[:, None]) * (0.9 + 0.22 * np.clip(back, 0, 1))[:, None] * (1 - 0.22 * np.clip((along - 0.93) / 0.08, 0, 1))[:, None])[plate]
    rim = finger & (nail >= 1) & (nail < 1.6)
    tone[rim] *= 0.55
    colour[rows] = tone[rows]


def strands(where, facing, owner, tube, colour):
    rows = owner == "curl"
    along, up, side = tube.T
    lane = np.arctan2(side, up)
    # Fine painted strands with dark grooves, like the scanned hair around them.
    bend = 1.1 * np.sin(along * 4 + where[:, 0] * 0.03) + 0.7 * np.sin(along * 9 + lane * 2)
    wave = 0.58 + 0.16 * np.sin(lane * 6 + bend) + 0.24 * np.sin(lane * 15 + 2.2 + 1.6 * bend) + 0.2 * np.sin(lane * 33 + 2.3 * bend) + 0.08 * np.sin(lane * 53 + 3 * bend)
    wave = np.clip(wave, 0, 1) ** 1.4
    base = np.array([40, 15, 18.0]) + (np.array([178, 84, 68]) - [40, 15, 18]) * (wave * np.clip(0.35 + 0.65 * up, 0.12, 1))[:, None]
    base *= (0.62 + 0.55 * np.clip(along * 2.2, 0, 1))[:, None]
    base += (np.array([200, 128, 74]) - base) * (np.clip((along - 0.72) / 0.3, 0, 1) * 0.55 * np.clip(up + 0.5, 0, 1))[:, None]
    base *= (1 - 0.45 * np.clip(-up, 0, 1))[:, None]
    colour[rows] = base[rows]


def star(u, v, r):
    a = np.arctan2(v, u)
    k = np.cos(np.pi / 5) / np.cos((a % (2 * np.pi / 5)) - np.pi / 5)
    return np.hypot(u, v) < r * (0.5 + 0.5 * np.clip((k - 0.809) / 0.191, 0, 1))


def scanned(where, facing, owner, colour):
    """Redder hair, browner boots, a clearer star band at the temple."""
    x, y, d = where.T
    r, g, b = colour.T
    head = owner == "head"
    hair = head & (y < 262) & (r > g * 1.28) & (g > b * 1.05) & ~((d > 40) & (y > 172) & (abs(x) < 100))
    colour[hair] *= [0.72, 0.69, 0.8]
    boot = owner == "boot"
    colour[boot] *= [0.66, 0.69, 0.64]
    mud = boot[:, None] * np.maximum(blot(where, 19, 4.0, 0.52, 0.8) * 0.45, np.clip((y - 928) / 26, 0, 1)[:, None] * 0.35)
    colour += (np.array([58, 44, 34]) - colour) * mud
    # Pale scraps on the boots are trouser paint.
    for sx, sy, size in ((-72, 152, 11), (-48, 184, 12), (-86, 200, 10), (-26, 160, 9), (-60, 222, 9), (-104, 172, 9)):
        spot = head & (x < -70) & star(d - sx, y - sy, size)
        colour[spot] = colour[spot] * 0.25 + np.array([22, 14, 14]) * 0.75


def bake(lod, near=None):
    points, faces, part, tube, old, texture = assemble(lod)
    size = SIZE[lod]
    normal = normals(points, faces)
    mapping, indices, uv = unwrap(points, faces, part, size)
    face, _, bary = raster(np.concatenate([uv * size, np.zeros((len(uv), 1))], 1)[indices], size, size)
    used = face >= 0
    corner, weight = mapping[indices[face[used]]], bary[used][:, :, None]
    blend = lambda a: (a[corner] * weight).sum(1)
    where, facing, spot = blend(points), blend(normal), blend(tube)
    facing /= np.maximum(np.linalg.norm(facing, axis=1, keepdims=True), 1e-9)
    owner = part[corner[:, 0]]
    if near is None:
        colour, seen = project(where, facing, owner, points, faces, part, face[used])
        cloth(where, facing, owner, spot, colour, seen)
        st = blend(old)
        at = np.isin(owner, ["head", "boot"])
        shaft = at & (st[:, 0] == 0) & (st[:, 1] == 0)
        for i in range(3):
            colour[at, i] = map_coordinates(texture[:, :, i], [st[at, 1] - 0.5, st[at, 0] - 0.5], order=1, mode="nearest")
        colour[shaft] = np.array([92, 56, 40]) * (0.7 + 0.4 * noise(where, 8)[shaft, None])
        scanned(where, facing, owner, colour)
        skin(where, facing, owner, spot, colour)
        strands(where, facing, owner, spot, colour)
        neck = owner == "neck"
        colour[neck] = np.array([112, 120, 84]) * (0.55 + 0.3 * noise(where, 14)[neck, None]) * np.clip(1.15 - (where[neck, 1:2] - 250) / 160, 0.5, 1)
        near = (where, facing, owner, colour)
    else:
        colour = np.zeros((len(where), 3))
        # Shirt that the jacket or the tie covers must not show through on a coarser body.
        x, y, d = near[0].T
        under = np.isin(near[2], ["shirt", "tie", "collar", "belt"]) & (d < 0)
        under |= (near[2] == "shirt") & (d > 0) & (abs(x) < np.interp(y, [362, 366, 404, 596, 636, 640], [0, 22, 17, 38, 6, 0]))
        for k in np.unique(owner):
            rows, known = owner == k, np.isin(near[2], STANDS_FOR.get(k, [k])) & ~under
            _, at = cKDTree(np.hstack([near[0], near[1] * 25])[known]).query(np.hstack([where, facing * 25])[rows], k=24)
            colour[rows] = near[3][known][at].mean(1)
    sheet = np.zeros((size, size, 3))
    sheet[used] = colour
    fill = distance_transform_edt(~used, return_distances=False, return_indices=True)
    sheet = sheet[tuple(fill)]
    if lod == 0:
        sheet += 0.35 * (sheet - gaussian_filter(sheet, (2, 2, 0)))
    return points, faces, part, mapping, indices, uv, sheet.clip(0, 255).round().astype(np.uint8), near


def look(path, points, normal_faces, uv_of, sheet):
    """Contact sheet from six sides, lit from the camera."""
    out = []
    size = sheet.shape[0]
    for yaw in (0, 40, 90, 140, 180, -90):
        a = np.radians(yaw)
        right, axis = np.array([np.cos(a), 0, -np.sin(a)]), np.array([np.sin(a), 0, np.cos(a)])
        p = np.column_stack([points @ right * 0.95 + 380, points[:, 1] * 0.95 + 20, points @ axis])
        face, _, bary = raster(p[normal_faces], 760, 960)
        on = face >= 0
        tri = normal_faces[face[on]]
        st = (uv_of[tri] * bary[on][:, :, None]).sum(1) * size
        n = (normals(points, normal_faces)[tri] * bary[on][:, :, None]).sum(1)
        image = np.full((960, 760, 3), 70.0)
        image[on] = sheet[st[:, 1].astype(int).clip(0, size - 1), st[:, 0].astype(int).clip(0, size - 1)] * (0.5 + 0.6 * np.clip(n @ axis * 0.8 - n[:, 1] * 0.5, 0, 1))[:, None]
        out.append(image)
    Image.fromarray(np.vstack([np.hstack(out[:3]), np.hstack(out[3:])]).clip(0, 255).astype(np.uint8)).save(path)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    near = None
    for lod in range(3):
        points, faces, part, mapping, indices, uv, sheet, near = bake(lod, near)
        if "--look" in sys.argv and lod == int(sys.argv[-1]):
            look(sys.argv[-2], points[mapping], indices.astype(int), uv, sheet)
        material = trimesh.visual.material.PBRMaterial(baseColorTexture=Image.fromarray(sheet), metallicFactor=0)
        flipped = np.column_stack([uv[:, 0], 1 - uv[:, 1]])
        mesh = trimesh.Trimesh(to_scan(points)[mapping], indices, process=False, visual=trimesh.visual.TextureVisuals(uv=flipped, material=material))
        mesh.export(OUT / f"lod{lod}.glb")
        # Same axes and unit height as surface_transfer.paint.
        space = to_scan(points)[:, [2, 1, 0]] * [1, 1, -1]
        space[:, 1] -= space[:, 1].min()
        print("lod", lod, len(faces), "triangles, height", round(float(space[:, 1].max()), 4))
        np.savez(OUT / f"lod{lod}.pieces.npz", points=space / space[:, 1].max(), part=part.astype(str))
