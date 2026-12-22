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
TINT = {"arm": (1.08, 1.12, 1.2), "face": (1.06, 1.1, 1.12)}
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


def bake(lod, near=None):
    """Paint one LOD. The coarse shells sit off the paintings, so `near` hands them the finished LOD0 surface."""
    points, faces, part = sculpt(lod)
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
            rows, known = owner == k, near[2] == k
            _, at = cKDTree(np.hstack([near[0], near[1] * 25])[known]).query(np.hstack([where, facing * 25])[rows], k=4)
            colour[rows] = near[3][known][at].mean(1)
        return points, faces, part, normal, mapping, indices, uv, spread(colour, used, size), None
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
        at = picture(where, name)
        pixel = [at[:, 1] - 0.5, at[:, 0] - 0.5]
        # Forgive the thickness of one facet at grazing angles.
        front = map_coordinates(depth, pixel, order=0, mode="nearest") - at[:, 2] < 3.5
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
    # Grey between the strands is the painting's backdrop.
    seen &= ~((owner == "hair") & (np.ptp(colour, axis=1) < 42) & (colour.max(1) > 105))
    for k in np.unique(owner):
        rows = owner == k
        hidden = rows & ~seen
        known = np.flatnonzero(rows & seen)
        if not hidden.any() or not len(known):
            continue
        stretch = np.array([1, 1, 0.4])
        _, near = cKDTree(where[known] * stretch).query(where[hidden] * stretch, k=6)
        colour[hidden] = colour[known[near]].mean(1)
    for k, gain in TINT.items():
        colour[owner == k] *= gain
    return points, faces, part, normal, mapping, indices, uv, spread(colour, used, size), (where, facing, owner, colour)


def guides(folder):
    points, faces, _, normal, mapping, indices, uv, texture, _ = bake(0)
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
