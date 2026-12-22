"""Unwrap the sculpted body and project the four orthographic paintings onto it.

    ~/.venvs/3dpipeline/bin/python assets/skin.inf.alpha-hoodie/paint.py
    ~/.venvs/3dpipeline/bin/python assets/skin.inf.alpha-hoodie/paint.py --guides <folder>

Writes lod0..2.glb where tools/blender/figures/reconstruction.py looks for a matched scan. --guides
renders the painted body from each side as the template for a further painting.
"""

from pathlib import Path
import sys
import numpy as np
from numba import njit
from PIL import Image
from scipy.ndimage import binary_erosion, distance_transform_edt, map_coordinates, maximum_filter, minimum_filter
from scipy.spatial import cKDTree
import trimesh
import xatlas

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from sculpt import MID, proportion, sculpt, space

OUT = Path.home() / "Workspace/trellis-highs/astra-alpha-hoodie/sculpted/downstream/fal-trellis-2/matched"
WIDTH, HEIGHT = 1024, 1536
SIZE = [2048, 512, 256]
# Lift the dead skin, which the warm game light darkens to olive.
TINT = {"face": (0.98, 1.1, 0.97)}
# A coarse volume may take its colours from everything it stands in for.
STANDS_FOR = {"jacket": ["jacket", "tee", "neck", "cord"], "belt": ["belt", "shorts"], "shorts": ["belt", "shorts"]}
# Picture right and view axis of each painting, in (x, y, d).
VIEWS = {"front": ((1, 0, 0), (0, 0, 1)), "back": ((-1, 0, 0), (0, 0, -1)), "left": ((0, 0, 1), (-1, 0, 0)), "right": ((0, 0, -1), (1, 0, 0))}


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
    right, axis = np.array(VIEWS[name], float)
    p = points - [MID, 0, 0]
    return np.column_stack([MID + p @ right, points[:, 1], p @ axis])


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


def painting(name):
    path = HERE / "paint" / f"{name}.webp"
    if not path.exists():
        return None
    rgb = np.asarray(Image.open(path).convert("RGB")).astype(np.float32)
    plain = np.median(rgb[:40, :40].reshape(-1, 3), axis=0)
    figure = abs(rgb - plain).max(-1) > 17
    # Pull colour from just inside the outline over its antialiased rim.
    inside = binary_erosion(figure, iterations=3)
    near = distance_transform_edt(~inside, return_distances=False, return_indices=True)
    return rgb[tuple(near)], distance_transform_edt(~figure) < 9


def unwrap(points, faces, part, size):
    atlas = xatlas.Atlas()
    # The picture shows the face from closest by. Give it and the shoes more of the map.
    # Forearm and hand are one skin and must unfold together.
    part = np.where(part == "arm", "hand", part)
    gain = np.select([part == "face", part == "hand", part == "shoe"], [1.7, 1.25, 1.15], 1.0)
    offset = {k: i * 5000.0 for i, k in enumerate(np.unique(part))}
    spread = points * gain[:, None] + [[offset[k], 0, 0] for k in part]
    atlas.add_mesh(spread.astype(np.float32), faces.astype(np.uint32))
    charts, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    charts.max_iterations, charts.max_cost = 3, 6 if size > 1000 else 14
    pack.resolution, pack.padding, pack.bruteForce = size, 6 if size > 1000 else 2, True
    atlas.generate(charts, pack)
    mapping, indices, uv = atlas[0]
    return mapping, indices, uv


def spread(colour, used, size):
    texture = np.zeros((size, size, 3))
    texture[used] = colour
    nearest = distance_transform_edt(~used, return_distances=False, return_indices=True)
    return texture[tuple(nearest)].clip(0, 255).round().astype(np.uint8)


def zip_band(where):
    """Pixels off the jacket's front edge. Mirrors the opening in sculpt.jacket."""
    rows = [436, 452, 474, 505, 548, 600, 655, 697, 744]
    left = np.interp(where[:, 1], rows, [70, 78, 60, 41, 38, 40, 45, 52, 58])
    right = np.interp(where[:, 1], rows, [70, 80, 66, 53, 48, 48, 52, 58, 63])
    u = where[:, 0] - MID
    return np.where(u < 0, -u - left, u - right)


def patches(where, size, seed=0.0):
    """Uneven blots, 0..1."""
    x, y, d = (where / size + seed).T
    n = np.sin(x * 2.1 + 1.7 * np.sin(y * 1.3 + d)) + np.sin(y * 2.7 + 1.9 * np.sin(d * 1.9 + x * 0.8)) + np.sin(d * 2.3 + 1.4 * np.sin(x * 1.6 - y))
    return np.clip(0.5 + n / 3, 0, 1)


def stray(owner, colour, where):
    """Paint of a neighbouring piece that leaked over a border: skin, backdrop or thread on cloth and hair."""
    r, g, b = colour.T
    tan = (r - b > 34) & (r - g < 46)
    cloth = np.isin(owner, ["sleeve", "jacket"])
    bad = cloth & tan & ~((owner == "jacket") & (zip_band(where) < 3) & (where[:, 2] > 40))
    # Brown has more green than blue, blood on cloth does not.
    bad |= cloth & (r - b > 26) & (g - b > 8) & ~((owner == "jacket") & (abs(zip_band(where)) < 3) & (where[:, 2] > 40))
    bad |= (owner == "jacket") & (where[:, 1] < 520) & (where[:, 2] < 0) & (colour.mean(1) < 122)
    bad |= (owner == "jacket") & (np.ptp(colour, axis=1) < 26) & (r < 92)
    bad |= np.isin(owner, ["shorts", "belt"]) & (r - b > 26)
    bad |= (owner == "hair") & ((np.ptp(colour, axis=1) < 42) & (r > 105) | (r > 150) & (r - g < 52) | (g > r))
    bad |= (owner == "hood") & (r - g < 40)
    # Skin ends at the neckline.
    bad |= (owner == "tee") & ((where[:, 1] > 570) | (where[:, 1] > 498) & (abs(where[:, 0] - MID) > 34)) & (r - g < 62)
    bad |= (owner == "face") & (where[:, 1] < 262) & (r - g > 20)
    bad |= (owner == "face") & (r - b > 46) & (r - g < 40)
    # Shade of a painted lock on the cheek.
    bad |= (owner == "face") & (abs(where[:, 0] - 517) > 46) & (((abs(where[:, 0] - 517) - 41.5) / 20) ** 2 + ((where[:, 1] - 298) / 17) ** 2 > 1) & ((where[:, 1] > 322) & (colour.mean(1) < 96) | (r - g > 4))
    return bad


def mix(colour, rows, target, amount):
    colour[rows] += (np.asarray(target, float) - colour[rows]) * np.asarray(amount, float).reshape(-1, 1)


def finish(owner, colour, where, facing):
    """Skin tones and the pieces no painting shows."""
    for k, gain in TINT.items():
        colour[owner == k] *= gain
    side = np.minimum(where[:, 0], 2 * MID - where[:, 0])
    light = colour.mean(1, keepdims=True)
    # Dead green forearms that turn raw red from the wrist down.
    down = (185 - side) * 0.55 + (where[:, 1] - 720) * 0.75
    arm = np.isin(owner, ["arm", "hand"])
    raw = np.clip((down + 34) / 62, 0, 1)
    raw = (raw * raw * (3 - 2 * raw))[:, None]
    # The back of the arm lies in full light. Hold it at the face's green.
    green = light.clip(95, 142) * [0.9, 1.05, 0.8]
    green *= 1 - 0.16 * patches(where, 17)[:, None]
    marks = np.clip((colour[:, :1] - colour[:, 1:2] - 18) / 40, 0, 0.8)
    skin = green + (colour - green) * marks
    nail = (light < 62) & (down[:, None] > 60)
    red = light.clip(50, 135) * [1.4, 0.55, 0.46]
    # Bloody palms, green knuckles, runs of blood up the forearm.
    palm = np.clip(0.5 - facing[:, 2:3] * 0.9, 0, 1)
    worn = patches(where, 11, 2.0)[:, None]
    red = red * (1 - 0.3 * palm) * (0.78 + 0.4 * worn)
    red += (green - red) * np.clip((worn - 0.42) * 2.6, 0, 0.72) * (1 - palm)
    hand = np.where(nail, colour * 0.7 + [26, 20, 20], colour * 0.25 + red * 0.75)
    runs = np.clip((patches(where * [1, 0.32, 1], 9, 5.0) - 0.6) * 4, 0, 0.75) * np.clip((down + 95) / 60, 0, 1)
    skin += (np.array([112, 40, 34]) - skin) * runs[:, None]
    colour[arm] = (skin + (hand - skin) * raw)[arm]
    # Rolled cuffs and hem corners keep the colour of the cloth.
    r, g, b = colour.T
    calm = np.isin(owner, ["sleeve", "jacket"]) & (r - g < 40)
    edge = (zip_band(where) < 6) & (where[:, 1] < 730)
    warm = calm & (r - b > 20) & ~(edge & (owner == "jacket"))
    warm |= (owner == "jacket") & (where[:, 1] > 728) & (r - b > 20) & (r - g < 66)
    mix(colour, warm, (150, 140, 152), 0.85)
    dark = calm & ~warm & ~edge
    mix(colour, dark, (128, 119, 132), 0.8 * np.clip((132 - light[dark, 0]) / 40, 0, 1))
    bright = (owner == "sleeve") & calm & (light[:, 0] > 158)
    mix(colour, bright, (150, 140, 152), 0.85)
    # Fair rims on the locks read as a tan outline. Keep every strand one red brown.
    hair = owner == "hair"
    colour[hair, 1] = np.minimum(colour[hair, 1], colour[hair, 0] * 0.55)
    colour[hair, 2] = np.minimum(colour[hair, 2], colour[hair, 0] * 0.44)
    # Charcoal denim down to the hem.
    denim = np.isin(owner, ["shorts"]) & (where[:, 1] > 806)
    mix(colour, denim, (62, 61, 67), 0.65)
    # Faded threads below the hem.
    fray = np.isin(owner, ["shorts"]) & (where[:, 1] > 850)
    mix(colour, fray, (104, 104, 112), 0.15 + 0.4 * patches(where[fray], 4))
    # The bald spot beside the bun.
    crown = hair & (where[:, 1] < 200) & (where[:, 2] > -80) & (light[:, 0] < 74)
    mix(colour, crown, (112, 58, 46), 0.75)
    # Brows above the glow and nostrils under the tip.
    u, y = abs(where[:, 0] - 517), where[:, 1]
    face = owner == "face"
    line = np.exp(-(((y - (274 - 0.36 * (u - 18))) / 4.5) ** 2)) * np.clip((u - 15) / 5, 0, 1) * np.clip((64 - u) / 14, 0, 1)
    mix(colour, face, (92, 42, 30), 0.85 * line[face])
    hole = np.exp(-(((u - 6.5) / 3.6) ** 2) - ((y - 325) / 3.0) ** 2)
    mix(colour, face, (38, 16, 16), 0.9 * hole[face])
    tip = np.exp(-((u / 9) ** 2) - ((y - 314) / 8) ** 2)
    mix(colour, face, (186, 128, 106), 0.8 * tip[face])
    wing = np.exp(-(((u - 13) / 4) ** 2) - ((y - 317) / 8) ** 2)
    mix(colour, face, (66, 58, 40), 0.75 * wing[face])
    # The painted face ends beside the eyes. Run it into the plain cheek.
    plain = np.clip((u - 48) / 16, 0, 1) * (((u - 41.5) / 26) ** 2 + ((y - 298) / 20) ** 2 > 1)
    mix(colour, face, np.array([112, 116, 84]) * TINT["face"], 0.8 * plain[face])
    # Links, twisted cords.
    beads = lambda along: (0.5 + 0.5 * np.cos(along * 2 * np.pi))[:, None]
    for k, along in (("choker", where[:, 0] / 6.5), ("chain", (where[:, 1] - where[:, 0] * 0.6) / 9)):
        rows = owner == k
        colour[rows] = ([40, 36, 38] + beads(along) * [84, 74, 62])[rows]
    rows = owner == "cord"
    colour[rows] = ([112, 22, 24] + beads((where[:, 1] + where[:, 0] + where[:, 2]) / 8) * [66, 20, 18])[rows]


def bake(lod, near=None):
    """Paint one LOD. The coarse shells sit off the paintings, so `near` hands them the finished LOD0 surface."""
    points, faces, part, shape = sculpt(lod)
    normal = normals(points, faces)
    size = SIZE[lod]
    mapping, indices, uv = unwrap(points, faces, part, size)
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
            rows, known = owner == k, np.isin(near[2], STANDS_FOR.get(k, [k]))
            # The shirt only shows between the zips and below the hem.
            known &= (near[2] != "tee") | (near[0][:, 1] > 750) | (near[0][:, 2] > 40) & (abs(near[0][:, 0] - MID) < 56)
            # The expression paints the eyes. A coarse face would show a second, shifted pair.
            u = abs(near[0][:, 0] - 517) - 41.5
            known &= (near[2] != "face") | ((u / 31) ** 2 + ((near[0][:, 1] - 298) / 22) ** 2 > 1)
            # Nor does the shade under the fringe.
            known &= (near[2] != "hair") | (near[3].mean(1) > 66)
            _, at = cKDTree(np.hstack([near[0], near[1] * 25])[known]).query(np.hstack([where, facing * 25])[rows], k=4)
            colour[rows] = near[3][known][at].mean(1)
        return shape, faces, part, normal, mapping, indices, uv, spread(colour, used, size), None
    label = np.unique(part, return_inverse=True)[1][faces[:, 0]]
    colour, total = np.zeros((len(where), 3)), np.zeros(len(where))
    for name in VIEWS:
        source = painting(name)
        if source is None:
            continue
        rgb, figure = source
        tri = picture(points, name)[faces]
        shown, depth, _ = raster(tri, WIDTH, HEIGHT)
        shown = np.where(shown >= 0, label[shown], -1)
        # Stay off the picture's border between two pieces, where their colours mix.
        solid = (minimum_filter(shown, 3) == maximum_filter(shown, 3)) * (shown + 1) - 1
        # Nobody painted the inner side of a leg or shoe. The other one shows the same side from outside.
        inner = np.isin(owner, ["shoe", "leg"]) & ((where[:, 0] - MID) * VIEWS[name][1][0] < 0)
        moved = where.copy()
        moved[inner, 0] = 2 * MID - where[inner, 0]
        at = picture(moved, name)
        pixel = [at[:, 1] - 0.5, at[:, 0] - 0.5]
        # Forgive the thickness of one facet at grazing angles.
        front = map_coordinates(depth, pixel, order=0, mode="nearest") - at[:, 2] < np.where(inner, 130, 3.5)
        front &= map_coordinates(solid, pixel, order=0, mode="nearest") == label[face[used]]
        front &= map_coordinates(figure.astype(np.uint8), pixel, order=0, mode="nearest") > 0
        toward = facing @ np.array(VIEWS[name][1], float)
        amount = np.where(front, np.clip((toward - 0.12) / 0.88, 0, 1) ** (2.2 if name in ("front", "back") else 3.4), 0)
        amount *= {"front": 1.6, "back": 1.0}.get(name, 0.8)
        sample = np.stack([map_coordinates(rgb[:, :, i], pixel, order=1, mode="nearest") for i in range(3)], 1)
        colour += sample * amount[:, None]
        total += amount
    seen = total > 0.02
    colour[seen] /= total[seen, None]
    seen &= ~stray(owner, colour, where)
    for k in np.unique(owner):
        rows = owner == k
        hidden = rows & ~seen
        known = rows & seen
        if k in ("jacket", "sleeve"):
            # Never spread the zip.
            known &= (colour[:, 0] - colour[:, 2] < 24) | (colour[:, 0] - colour[:, 1] > 46)
        known = np.flatnonzero(known)
        if not hidden.any() or not len(known):
            continue
        stretch = np.array([1, 1, 0.4])
        _, near = cKDTree(where[known] * stretch).query(where[hidden] * stretch, k=60 if k in ("jacket", "sleeve") else 6)
        colour[hidden] = colour[known[near]].mean(1)
        if k == "jacket":
            mix(colour, hidden, (150, 140, 150), 0.88)
        if k == "face":
            mix(colour, hidden, (112, 116, 84), 0.6)
    finish(owner, colour, where, facing)
    return shape, faces, part, normal, mapping, indices, uv, spread(colour, used, size), (where, facing, owner, colour)


def guides(folder):
    _, faces, _, normal, mapping, indices, uv, texture, _ = bake(0)
    points = sculpt(0)[0]
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    for name in VIEWS:
        at = picture(points[mapping], name)
        face, _, bary = raster(at[indices], WIDTH, HEIGHT)
        on = face >= 0
        corner, weight = indices[face[on]], bary[on][:, :, None]
        st = (uv[corner] * weight).sum(1) * SIZE[0] - 0.5
        n = (normal[mapping[corner]] * weight).sum(1)
        light = 0.62 + 0.45 * np.clip(n @ np.array(VIEWS[name][1], float) * 0.75 - n[:, 1] * 0.5, 0, 1)
        image = np.full((HEIGHT, WIDTH, 3), 203.0)
        image[on] = np.stack([map_coordinates(texture[:, :, i].astype(float), [st[:, 1], st[:, 0]], order=1, mode="nearest") for i in range(3)], 1) * light[:, None]
        Image.fromarray(image.clip(0, 255).astype(np.uint8)).save(folder / f"{name}.png")


if __name__ == "__main__":
    if "--guides" in sys.argv:
        guides(sys.argv[-1])
        sys.exit()
    OUT.mkdir(parents=True, exist_ok=True)
    near = None
    for lod in range(3):
        points, faces, part, _, mapping, indices, uv, texture, surface = bake(lod, near)
        near = near or surface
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
