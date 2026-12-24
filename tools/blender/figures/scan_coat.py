"""Reduce a four-legged figure's scan anew and paint its coat; assets/skin.<id>/scan.py names the figure and its colours.

The first reductions went through a volume and tore holes at manes, ear cups and straps. This one collapses the scan's
own closed surface, takes the colours from it, and paints what its flat map lacks: hair that follows the body and the
shade of its tufts. It writes <source>/scan/downstream/fal-trellis-2/matched/lodN.glb beside the other inputs of
reconstruction.py. Units: standing height 1, x forward, y up, z to the figure's right.

After `tools/assets/build.ts skin.<id>`: scan_coat.py --tiers <id> ... writes the maps the game draws.
"""

from pathlib import Path
import importlib.util
import os
import sys

import fast_simplification
import numpy as np
import trimesh
import xatlas
from PIL import Image
from numba import njit
from scipy.ndimage import distance_transform_edt, map_coordinates
from scipy.optimize import linear_sum_assignment
from scipy.sparse import coo_matrix
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "assets/skin.inf.lion"))
from strokes import mix, noise, raster, seen_from, smooth  # noqa: E402

ARCHIVE = Path(os.environ.get("TRELLIS_HIGHS", Path.home() / "Workspace/trellis-highs"))


def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)


def corners(points, faces):
    n = np.zeros_like(points)
    cross = np.cross(points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]])
    for k in range(3):
        np.add.at(n, faces[:, k], cross)
    return unit(n)


def directions(count):
    k = np.arange(count) + 0.5
    up, turn = 1 - 2 * k / count, np.pi * (1 + 5**0.5) * k
    ring = np.sqrt(1 - up * up)
    return np.column_stack([ring * np.cos(turn), up, ring * np.sin(turn)])


def project(points, d, size):
    side = unit(np.cross([0.01, 1, 0.02], d))
    frame = np.stack([side, np.cross(d, side), d])
    return (points - [0, 0.5, 0]) @ frame.T * size * 0.68 + [size / 2, size / 2, 0]


def load(path):
    m = trimesh.load(path, force="mesh", process=False)
    texture = np.asarray(m.visual.material.baseColorTexture.convert("RGB")) / 255.0
    p = np.array(m.vertices)[:, [2, 1, 0]] * [1, 1, -1]
    p[:, 1] -= p[:, 1].min()
    p /= p[:, 1].max()
    return p, np.array(m.faces), np.array(m.visual.uv)[m.faces], texture


def scan(folder):
    p, faces, uv, texture = load(folder / "from-left/fal-trellis-2.glb")
    points, weld = np.unique(np.round(p, 5), axis=0, return_inverse=True)
    faces = weld.reshape(-1)[faces]
    whole = trimesh.Trimesh(points, faces, process=False)
    groups = trimesh.graph.connected_components(whole.face_adjacency, nodes=np.arange(len(faces)))
    keep = max(groups, key=len)
    faces, uv = faces[keep], uv[keep]
    used, faces = np.unique(faces, return_inverse=True)
    return points[used], faces.reshape(-1, 3), uv, texture


def shown(points, faces):
    """Faces a viewer can see from anywhere."""
    count = np.zeros(len(faces), np.int64)
    for d in directions(90):
        seen_from(project(points, d, 1100)[faces], 1100, count)
    return count


def sky(points, faces, where, normal):
    """Share of the light from above that reaches a point."""
    seen, total = np.zeros(len(where)), np.zeros(len(where))
    size = 700

    for d in directions(96):
        if d[1] < -0.45:
            continue
        flat = project(points, d, size)[faces]
        depth = depths(flat, size)
        at = project(where + normal * 0.006, d, size)
        front = map_coordinates(depth, [at[:, 1] - 0.5, at[:, 0] - 0.5], order=0, mode="nearest")
        weight = np.clip(normal @ d, 0, 1)
        seen += weight * (front - at[:, 2] < 2.5)
        total += weight
    return seen / np.maximum(total, 1e-6)


@njit(cache=True)
def depths(tri, size):
    depth = np.full((size, size), -1e9)
    for i in range(len(tri)):
        a, b, c = tri[i]
        det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(det) < 1e-9:
            continue
        for y in range(max(0, int(min(a[1], b[1], c[1]))), min(size - 1, int(max(a[1], b[1], c[1]))) + 1):
            for x in range(max(0, int(min(a[0], b[0], c[0]))), min(size - 1, int(max(a[0], b[0], c[0]))) + 1):
                px, py = x + 0.5, y + 0.5
                s = ((px - a[0]) * (c[1] - a[1]) - (py - a[1]) * (c[0] - a[0])) / det
                t = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / det
                if min(s, t, 1 - s - t) >= -0.01:
                    depth[y, x] = max(depth[y, x], a[2] + s * (b[2] - a[2]) + t * (c[2] - a[2]))
    return depth


def calm(points, faces, rounds):
    """Even out the skin without shrinking the body."""
    edges = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    graph = coo_matrix((np.ones(len(edges)), edges.T), shape=(len(points),) * 2).tocsr()
    graph = graph + graph.T
    degree = np.asarray(graph.sum(1)).reshape(-1, 1)
    for k in range(rounds):
        points = points + (0.6 if k % 2 == 0 else -0.62) * (graph @ points / degree - points)
    return points


def open_edges(faces):
    edges = np.sort(np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]]), 1)
    return int((np.unique(edges, axis=0, return_counts=True)[1] == 1).sum())


def swell(points, focus):
    moved = points.copy()
    for centre, radius, gain in focus:
        away = points - centre
        moved += away * ((gain - 1) * np.clip(2.2 - 2.2 * np.linalg.norm(away, axis=1) / (radius * 1.6), 0, 1))[:, None]
    return moved


def reduce(points, faces, count, focus):
    fine = cKDTree(points)
    source = points
    for strength in (3, 5, 7, 9, 11):
        _, _, steps = fast_simplification.simplify(swell(points, focus).astype(np.float32), faces.astype(np.int32), target_count=count, agg=strength, return_collapses=True)
        out, tris, _ = fast_simplification.replay_simplification(points.astype(np.float32), faces.astype(np.int32), steps)
        used, tris = np.unique(tris, return_inverse=True)
        points, faces = np.asarray(out, float)[used], tris.reshape(-1, 3)
        gap, near = fine.query(points)
        points[gap > 0.012] = source[near[gap > 0.012]]
        if len(faces) <= count:
            break
    return points, faces


def unwrap(points, faces, size, focus):
    atlas = xatlas.Atlas()
    # Charts follow the smoothed body: tufts would cut it into hundreds.
    atlas.add_mesh(swell(calm(points, faces, 9), focus).astype(np.float32), faces.astype(np.uint32))
    chart, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    chart.max_iterations = 4
    chart.max_cost = 6.0
    pack.resolution, pack.padding, pack.bilinear = size, 4, True
    low, high = 0.05 * size, 2.0 * size
    for _ in range(10):
        pack.texels_per_unit = (low + high) / 2
        atlas.generate(chart, pack)
        fits = atlas.atlas_count == 1 and max(atlas.width, atlas.height) <= size
        low, high = (pack.texels_per_unit, high) if fits else (low, pack.texels_per_unit)
    pack.texels_per_unit = low
    atlas.generate(chart, pack)
    source, tris, uv = atlas[0]
    return source, tris, uv * [atlas.width / size, atlas.height / size]


def hair(flow, points, normal, where, facing, reach, grain, seed):
    """Fine lines along the flow: white noise on the skin, averaged along each hair."""
    rng = np.random.default_rng(seed)
    tree, value = cKDTree(points), rng.random(len(points)).astype(np.float32)
    total, weight = np.zeros(len(where)), 0.0
    for sign in (-1, 1):
        at, out = where.copy(), facing.copy()
        for k in range(reach):
            if k or sign > 0:
                _, near = tree.query(at)
                w = 1 - 0.6 * k / reach
                total += value[near] * w
                weight += w
                out = normal[near]
            way = flow(at)
            at = at + sign * grain * unit(way - out * (way * out).sum(1, keepdims=True))
    total /= weight
    return (total - total.mean()) / total.std()


class Coat:
    """Colour, shade and hair of the scan as a cloud of points; every detail level reads from it.
    `flow(p)` is the way the hair lies; `paint(coat, colours)` returns the finished colours."""

    def __init__(self, source, flow, paint):
        self.folder, self.flow = ARCHIVE / source, flow
        points, faces, uv, texture = scan(self.folder)
        smooth_normal = corners(points, faces)
        self.points, self.faces = points, faces
        self.count = shown(points, faces)
        area = np.linalg.norm(np.cross(points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]]), axis=1)
        area *= self.count > 0
        rng = np.random.default_rng(7)
        pick = rng.choice(len(faces), 1_100_000, p=area / area.sum())
        a, b = rng.random((2, len(pick)))
        over = a + b > 1
        a[over], b[over] = 1 - a[over], 1 - b[over]
        w = np.column_stack([1 - a - b, a, b])[..., None]
        self.p = (points[faces[pick]] * w).sum(1)
        self.n = unit((smooth_normal[faces[pick]] * w).sum(1))
        at = (uv[pick] * w).sum(1)
        h, wide = texture.shape[:2]
        rgb = np.stack([map_coordinates(texture[..., i], [(1 - at[:, 1]) * h - 0.5, at[:, 0] * wide - 0.5], order=1, mode="nearest") for i in range(3)], -1)
        self.tree = cKDTree(self.p)
        self.open = sky(points, faces[self.count > 0], self.p, self.n)
        self.rgb = paint(self, rgb).clip(0.01, 1)
        # A far tier's flat faces cut through the body: hollows and undersides must not show on them.
        self.outer = np.flatnonzero(self.open > 0.5)[::7]
        self.far = cKDTree(self.p[self.outer])

    def broad(self, radius):
        """Normals of the body below its tufts."""
        cell = np.round(self.p / radius).astype(int)
        _, group = np.unique(cell, axis=0, return_inverse=True)
        group = group.reshape(-1)
        size = np.bincount(group)
        middle = np.column_stack([np.bincount(group, self.p[:, k]) / size for k in range(3)])
        mean = np.column_stack([np.bincount(group, self.n[:, k]) for k in range(3)])
        gap, near = cKDTree(middle).query(self.p, k=6)
        w = np.exp(-((gap / radius) ** 2))[..., None]
        return unit((mean[near] * w).sum(1)), (middle[near] * w).sum(1) / w.sum(1)

    def matched(self, rgb, name):
        """The scan's colours moved to those of the first reduction, which was matched to the target picture."""
        p, faces, uv, texture = load(self.folder / "from-left/downstream/fal-trellis-2/matched" / name)
        middle, at = p[faces].mean(1), uv.mean(1)
        h, w = texture.shape[:2]
        goal = np.stack([map_coordinates(texture[..., i], [(1 - at[:, 1]) * h - 0.5, at[:, 0] * w - 0.5], order=1, mode="nearest") for i in range(3)], -1)
        gap, near = self.tree.query(middle, k=12)
        own = rgb[near].mean(1)
        good = (gap[:, 0] < 0.01) & (goal.max(1) > 0.02) & (rgb[near].std(1).max(1) < 0.08)
        terms = lambda c: np.column_stack([c, c**2, c[:, [0]] * c[:, [1]], c[:, [1]] * c[:, [2]], np.ones(len(c))])
        weight = np.ones(good.sum())
        for _ in range(6):
            fit = np.linalg.lstsq(terms(own[good]) * weight[:, None], goal[good] * weight[:, None], rcond=None)[0]
            weight = 1 / (0.05 + np.linalg.norm(terms(own[good]) @ fit - goal[good], axis=1)) ** 0.5
        return (terms(rgb) @ fit).clip(0.02, 1)

    def shade(self, c, soft, depth=1.0):
        """Hollows between the tufts, and the light the sculpted tufts would catch."""
        p, n = self.p, self.n
        wide, middle = self.broad(0.030)
        tight, near = self.broad(0.012)
        hollow = np.clip(((p - middle) * wide).sum(1) / 0.006, -1.2, 1.0)
        crease = np.clip(((p - near) * tight).sum(1) / 0.0022, -1.2, 1.0)
        relief = (n - wide) @ unit(np.array([0.25, 0.85, 0.15]))
        c *= np.clip(1 + depth * soft * (0.16 * hollow + 0.10 * crease + 0.30 * np.clip(relief, -0.8, 0.8)), 0.4, 1.5)[:, None]
        mix(c, c * [0.50, 0.40, 0.40], 0.85 * (1 - smooth(0.05, 0.75, self.open)))

    def comb(self, c, amount):
        """Draws the hair; returns the broad strands, whose ridges can be tipped with light."""
        coarse = hair(self.flow, self.p[::4], self.n[::4], self.p, self.n, 9, 0.0065, 1)
        fine = hair(self.flow, self.p, self.n, self.p, self.n, 8, 0.0040, 2)
        c *= np.clip(1 + amount * (0.115 * coarse + 0.105 * fine), 0.5, 1.5)[:, None]
        return coarse

    def read(self, where, facing, far):
        if far:
            gap, near = self.far.query(where, k=20)
            near = self.outer[near]
        else:
            gap, near = self.tree.query(where, k=8)
        w = np.clip((self.n[near] * facing[:, None]).sum(-1), 0.02, 1) ** 2 / (gap + (0.005 if far else 0.0012)) ** 2
        return (self.rgb[near] * w[..., None]).sum(1) / w.sum(1)[:, None]


def tread(points, old, old_faces):
    """The crowd's gaits and falls are fitted to the points a paw touches the road with (src/render/characters/pawSoles.ts).
    Gives the new paws the shape and the very points of the first reduction, so every clip stands as it did."""
    points, foot = points.copy(), 0.10
    goal, goal_faces = np.unique(np.round(old, 6), axis=0, return_inverse=True)
    goal_faces = goal_faces.reshape(-1)[old_faces]
    near = goal_faces[(goal[goal_faces][:, :, 1] < 2 * foot).any(1)]
    shell = trimesh.Trimesh(goal, near, process=False)
    low = np.flatnonzero(points[:, 1] < 1.5 * foot)
    onto = trimesh.proximity.closest_point(shell, points[low])[0]
    points[low] += smooth(1.5 * foot, foot, points[low][:, 1])[:, None] * (onto - points[low])
    low = low[points[low][:, 1] < 1.1 * foot]
    pads = goal[np.unique(near)]
    pads = pads[pads[:, 1] < foot]
    gap = np.linalg.norm(points[low][:, None] - pads[None], axis=2)
    own, theirs = linear_sum_assignment(np.where(gap < 0.03, gap**2, 1.0))
    good = gap[own, theirs] < 0.03
    points[low[own[good]]] = pads[theirs[good]]
    print(good.sum(), "of", len(pads), "paw points kept, by", len(low), "vertices")
    return points


def deliver(coat, size, count, focus, near="lod0.glb", paws=False, folder="scan"):
    """The near level is reduced anew to `count` triangles. The far ones keep the first reduction's closed shape and take
    the new colours."""
    out = coat.folder / folder / "downstream/fal-trellis-2/matched"
    out.mkdir(parents=True, exist_ok=True)
    for lod in range(3):
        if lod:
            points, faces, uv, texture = load(coat.folder / f"from-left/downstream/fal-trellis-2/matched/lod{lod}.glb")
            points, weld = np.unique(np.round(points, 6), axis=0, return_inverse=True)
            corner = weld.reshape(-1)[faces].ravel()
            tris, uv, side = np.arange(len(corner)).reshape(-1, 3), uv.reshape(-1, 2) * [1, -1] + [0, 1], len(texture)
            normal = corners(points, corner.reshape(-1, 3))
        else:
            points, faces = reduce(coat.points, coat.faces, count, focus)
            if paws:
                points = tread(points, *load(coat.folder / "from-left/downstream/fal-trellis-2/matched/lod0.glb")[:2])
            corner, tris, uv = unwrap(points, faces, size, focus)
            normal, side = corners(points, faces), size
            print(open_edges(faces), "open edges")
        # Four times finer than the page, so that a sliver thinner than a texel still gets its own colour.
        face, bary = raster(uv[tris] * side * 4, side * 4)
        cell = lambda a: a.reshape(side, 4, side, 4, -1).swapaxes(1, 2).reshape(side, side, 16, -1)[:, :, [5, 6, 9, 10, 1, 2, 4, 7, 8, 11, 13, 14, 0, 3, 12, 15]]
        face, bary = cell(face)[..., 0], cell(bary)
        first = (face >= 0).argmax(2)[..., None]
        face, bary = np.take_along_axis(face, first, 2)[..., 0], np.take_along_axis(bary, first[..., None], 2)[:, :, 0]
        hit = face >= 0
        f, w = face[hit], bary[hit][..., None]
        where = (points[corner][tris[f]] * w).sum(1)
        facing = unit((normal[corner][tris[f]] * w).sum(1))
        colour = np.zeros((side, side, 3))
        colour[hit] = coat.read(where, facing, lod > 0)
        colour = colour[tuple(distance_transform_edt(~hit, return_distances=False, return_indices=True))]
        print(lod, len(tris), "triangles,", round(hit.mean(), 2), "of", side)
        image = Image.fromarray(np.rint(colour * 255).astype(np.uint8))
        skin = trimesh.visual.TextureVisuals(uv=uv * [1, -1] + [0, 1], material=trimesh.visual.material.PBRMaterial(baseColorTexture=image))
        trimesh.Trimesh(points[corner][:, [2, 1, 0]] * [-1, 1, 1], tris, visual=skin, process=False).export(out / (f"lod{lod}.glb" if lod else near))


def tiers(names):
    spec = importlib.util.spec_from_file_location("albedo", ROOT / "tools/assets/albedo-low.py")
    albedo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(albedo)
    for name in names:
        for path in sorted((ROOT / "public/assets/models/skinned").glob(f"skin.{name}.lod?.webp")):
            for suffix, factor in albedo.TIERS.items():
                albedo.downscale(str(path), albedo.low_path(str(path), suffix), factor)


if __name__ == "__main__":
    tiers(sys.argv[2:])
