"""The healthy zoo lioness: her own closed scan, evened out and reduced anew, painted by projecting the target picture
onto it, with modelled claws, whiskers and short fur tufts. Brushes and unwrapping are the infected lioness's.

Run by build.py with the 3dpipeline Python: sculpt.py <blueprint.json> <out prefix> <atlas pattern>.
Game metres: x forward, y up, z to the figure's right. Writes <out prefix>.lodN.json and the atlases.
"""

from pathlib import Path
import importlib.util
import json
import os
import sys

import numpy as np
import trimesh
from PIL import Image
from scipy.ndimage import binary_fill_holes, distance_transform_edt, gaussian_filter, label
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "tools/blender/figures"))
spec = importlib.util.spec_from_file_location("lioness", HERE.parent / "skin.inf.lioness/sculpt.py")
lioness = sys.modules["lioness"] = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lioness)
lion = lioness.lion

from settle_weights import settle  # noqa: E402
from strokes import mix, noise, raster, smooth  # noqa: E402
from surface_transfer import quadruped  # noqa: E402

v, unit = lion.v, lion.unit
SCAN = Path(os.environ.get("TRELLIS_HIGHS", Path.home() / "Workspace/trellis-highs")) / "astra-live-lioness/from-left/downstream/fal-trellis-2"
FIT = dict(height=1.13, stance=(-0.43, 0.414), skull=(0.712, 0.792), mane=0.162, tail_root=-0.57)
SIZE = [1024, 512, 256]
BODY = [4300, 592, 215]
TUFTS = 430
EAR = v(0.655, 1.085, 0.200)
PAWS = {"FL": (0.508, -0.273), "FR": (0.570, 0.273), "BL": (-0.593, -0.258), "BR": (-0.593, 0.258)}
FOCUS = [((0.86, 0.95, 0), 0.21, 2.5)] + [((EAR[0], EAR[1], s * EAR[2]), 0.10, 2.0) for s in (-1, 1)] + [((x + 0.08, 0.06, z), 0.13, 1.45) for x, z in PAWS.values()]
lioness.near = lambda prims, p: np.full(len(p), 9.0)  # her mouth is closed
lioness.WOUNDS = []
lioness.EAR = EAR - [0, 0.045, 0.01]

# --------------------------------------------------------------------------- the scan


def upright(mesh):
    """Scan axes to the figure's, standing height 1, feet at zero."""
    p = np.array(mesh.vertices)[:, [2, 1, 0]] * [1, 1, -1]
    p[:, 1] -= p[:, 1].min()
    return p / p[:, 1].max()


def even(points, faces, rounds, keep, back=-0.62):
    """Take the voxel steps and the scan's ragged hair off without shrinking the body; `keep` (0..1) holds places back."""
    n = len(points)
    e = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    links = coo_matrix((np.ones(2 * len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), shape=(n, n)).tocsr()
    links.data[:] = 1
    degree = np.asarray(links.sum(1))
    free = (1 - keep)[:, None]
    for _ in range(rounds):
        for pull in (0.60, back):
            points = points + pull * free * (links @ points / degree - points)
    return points


class Scan:
    def __init__(self, rest):
        solid = trimesh.load(SCAN / "solid-volume.ply", process=False)
        points, faces = upright(solid), np.asarray(solid.faces)
        _, part = connected_components(coo_matrix((np.ones(len(faces)), (faces[:, 0], faces[:, 1])), shape=(len(points),) * 2), directed=False)
        faces = faces[part[faces[:, 0]] == np.bincount(part).argmax()]
        used, faces = np.unique(faces, return_inverse=True)
        points, faces = points[used], faces.reshape(-1, 3)
        x, y, z = points.T
        # A clump the scan left hanging between the hind legs goes up to the belly.
        clump = (np.abs(z) < 0.068) & (x > -0.43) & (x < -0.15) & (y < 0.49) & (y > 0.31)
        points[clump, 1] = 0.49 + 0.05 * (points[clump, 1] - 0.49)
        # The hard ball at the tail's end becomes the slim core of its tuft.
        ball = smooth(-0.63, -0.70, x) * (y < 0.45)
        core = np.column_stack([0 * x + 0.300, -0.115 * smooth(-0.62, -0.76, x)])
        away = points[:, 1:] - core
        slim = np.minimum(0.52, 0.042 / np.maximum(np.linalg.norm(away, axis=1), 1e-6))
        points[:, 1:] += (ball * (slim - 1))[:, None] * away
        # Eyes, lips and toes keep their edges.
        keep = np.maximum(0.75 * smooth(0.62, 0.70, x) * smooth(0.60, 0.66, y), 0.80 * smooth(0.13, 0.08, y))
        points = even(points, faces, 80, keep)
        # The ragged tuft behind each elbow is rounded off.
        elbow = smooth(0.075, 0.045, np.hypot(points[:, 0] - 0.215, (points[:, 1] - 0.375) * 0.6)) * (np.abs(points[:, 2]) > 0.09)
        points = even(points, faces, 60, 1 - np.maximum(elbow, 0.8 * ball), 0)
        names, distances, poses = quadruped(points, rest, FIT)
        d = np.array(distances).T
        near = np.argsort(d, 1)[:, :3]
        w = np.exp((d.min(1)[:, None] - np.take_along_axis(d, near, 1)) / 0.009)
        w[w < 0.025] = 0
        self.weights = w / w.sum(1, keepdims=True)
        self.indices = np.array([list(rest).index(k) for k in names])[near]
        self.points, self.faces = poses[0], lion.outward(poses[0], faces)[1]
        self.points[:, 1] -= self.points[:, 1].min()
        # The far tiers have no locks: their tuft is the body's own, nearly as thick as the ball was.
        self.far = self.points + [0, 1, 1] * (ball[:, None] * 0.9 * (self.points - np.column_stack([0 * x, core]) * FIT["height"]))
        # And a tail that few corners cannot pinch off: nowhere thinner than a finger's breadth around its middle.
        tail = np.flatnonzero((self.weights * (self.indices == list(rest).index("tail"))).sum(1) > 0.6)
        away = self.far[tail] - np.array([self.far[tail[row]].mean(0) for row in cKDTree(self.far[tail]).query_ball_point(self.far[tail], 0.07)])
        self.far[tail] += away * (np.maximum(1, 0.046 / np.maximum(np.linalg.norm(away, axis=1), 0.012)) - 1)[:, None]
        self.normals = lion.facets(self.points, self.faces)
        self.tree = cKDTree(self.points)
        # The scan's own colours, evened out: they say where the coat is pale.
        coat = trimesh.load(SCAN / "matched/near.glb", force="mesh", process=False)
        texture = np.asarray(coat.visual.material.baseColorTexture.convert("RGB")) / 255.0
        rng = np.random.default_rng(2)
        area = coat.area_faces
        pick = rng.choice(len(coat.faces), 90000, p=area / area.sum())
        share = rng.dirichlet((1, 1, 1), len(pick))[..., None]
        uv = (coat.visual.uv[coat.faces[pick]] * share).sum(1)
        c = texture[np.clip(((1 - uv[:, 1]) * len(texture)).astype(int), 0, len(texture) - 1), np.clip((uv[:, 0] * len(texture)).astype(int), 0, len(texture) - 1)]
        at = (upright(coat)[coat.faces[pick]] * share).sum(1)
        at = quadruped(at, rest, FIT)[2][0]
        seen_ = c.max(1) > 0.04
        self.coat, self.colours = cKDTree(at[seen_]), c[seen_]

    def colour(self, p, k=24):
        return self.colours[self.coat.query(p, k=k)[1]].mean(1)


# --------------------------------------------------------------------------- the picture

POSE = json.loads((HERE / "paint/pose.json").read_text())
CAMERA = np.array(POSE["camera"])
PICTURE = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(float) / 255
H, W = PICTURE.shape[:2]
lioness.W, lioness.H = W, H


def figure():
    """The picture's figure and how far inside it a pixel lies; its broad light and shade are taken out."""
    r, b = PICTURE[..., 0], PICTURE[..., 2]
    mask = (r - b > 0.05) | (r > 0.5)
    mask[:200, :560] = False
    core = binary_fill_holes(gaussian_filter(mask.astype(float), 2) > 0.6)
    parts, _ = label(core)
    core = parts == np.bincount(parts.ravel())[1:].argmax() + 1
    index = distance_transform_edt(~core, return_distances=False, return_indices=True)
    lit = PICTURE @ [0.3, 0.55, 0.15]
    share = gaussian_filter(core.astype(float), 40) + 1e-3
    broad = gaussian_filter(np.maximum(lit, 0.12) * core, 40) / share
    flat = PICTURE * np.clip(0.52 / np.maximum(broad, 0.05), 0.80, 2.2)[..., None] ** 0.75
    flat = flat[tuple(index)]
    # The strands survive the smaller maps the game draws.
    flat += 1.1 * (flat - np.stack([gaussian_filter(flat[..., k], 4) for k in range(3)], -1))
    return flat.clip(0, 1), gaussian_filter(core.astype(float), 5), gaussian_filter(core.astype(float), 14)


FIGURE, INSIDE, DEEP = figure()
BONES = {}


def standing(p, index, value, names):
    """Rest points in the pose of the picture."""
    table = np.array([POSE["bones"][n] for n in names])
    m = (table[index] * value[..., None, None]).sum(1)
    return (m[:, :, :3] @ p[..., None])[..., 0] + m[:, :, 3] - [0, 0, POSE["look_z"]]


def seen(q, m, depth_map, face):
    """The picture's colour at a posed point and how far to trust it (facing the camera, not hidden, well inside)."""
    xy, depth, eye = lioness.project(CAMERA, q)
    facing = (unit(eye - q) * m).sum(1)
    x, y = np.clip(np.rint(xy[:, 0]), 0, W - 1).astype(int), np.clip(np.rint(xy[:, 1]), 0, H - 1).astype(int)
    trust = smooth(0.42, 0.72, facing) * smooth(0.050, 0.020, depth - depth_map[y, x])
    # The body's outline carries the picture's rim light; the face is wanted whole.
    inside = np.where(face, smooth(0.75, 0.98, INSIDE[y, x]), smooth(0.72, 0.97, DEEP[y, x]))
    return lioness.sample(FIGURE, xy), trust * inside


# --------------------------------------------------------------------------- paint

GOLD, CREAM = v(0.76, 0.47, 0.20), v(0.90, 0.70, 0.52)


def grade(c):
    """The picture carries its own light and the game lights the figure again: lift the shadows, keep the gold."""
    c = np.clip(c, 0, 1) ** 0.70 * [1.02, 1.01, 0.96]
    grey = (c @ [0.3, 0.55, 0.15])[:, None]
    return (grey + (c - grey) * 1.10).clip(0, 1)


def coat(scan, p, n):
    """Fur for what the picture does not show, gold and cream where the scan has them."""
    own = scan.colour(p)
    r, g, b = own.T
    pale = smooth(0.42, 0.62, b / np.maximum(r, 1e-3))
    # Her haunches and tail are gold all over; pale streaks there are the scan's.
    pale *= np.maximum.reduce([smooth(-0.40, -0.28, p[:, 0]), smooth(0.30, 0.20, p[:, 1]), smooth(-0.3, -0.7, n[:, 1])])
    c = GOLD * np.ones((len(p), 1))
    mix(c, CREAM, pale)
    mix(c, v(0.30, 0.14, 0.06), smooth(-0.84, -0.90, p[:, 0]))
    c *= (0.96 + 0.16 * (noise(p, 7) - 0.5))[:, None]
    hair = lioness.strands(p, n, 190, 0.030) + 0.20 * lioness.strands(p, n, 90, 0.060)
    c *= (1 + 0.27 * hair)[:, None]
    mix(c, c * [0.90, 0.74, 0.56], smooth(0.05, 0.5, -hair) * 0.40)
    return c


def paint(scan, p, n, index, value, names, depth_map):
    base = coat(scan, p, n)
    turned = lambda s: standing(p * [1, 1, s], BONES["mirror"][index] if s < 0 else index, value, names)
    def drawn(s):
        q = turned(s)
        tip = standing((p + n * 0.01) * [1, 1, s], BONES["mirror"][index] if s < 0 else index, value, names)
        return seen(q, unit(tip - q), depth_map, (p[:, 0] > 0.55) | (p[:, 1] < 0.20))
    colour, trust = drawn(1)
    other, sure = drawn(-1)
    # Her right side is the one in the picture; the left wears it mirrored, also over the middle of the face.
    use = np.where(p[:, 2] >= 0.0, sure > trust + 0.35, sure > trust - 0.25)
    colour[use], trust[use] = other[use], sure[use]
    trust *= smooth(-0.66, -0.58, p[:, 0])
    c = base + (colour - base) * trust[:, None]
    # The picture's rim light burns out to pale yellow: back to gold.
    hot = smooth(0.70, 0.85, c[:, 1]) * smooth(0.62, 0.50, c[:, 2] / np.maximum(c[:, 0], 1e-3))
    mix(c, GOLD * 1.1, hot)
    x, y, z = p.T
    # Chest and chin face away from the game's light: painted lighter and creamier.
    chest = smooth(0.36, 0.46, x) * smooth(0.50, 0.58, y) * smooth(0.97, 0.90, y) * smooth(0.0, -0.06, np.abs(z) - 0.19 + 0.10 * smooth(0.68, 0.80, y)) * smooth(0.74, 0.68, x) * smooth(0.0, 0.4, np.maximum(n[:, 0], -n[:, 1]))
    light = (c @ [0.3, 0.55, 0.15])[:, None]
    pale = smooth(0.42, 0.58, c[:, 2] / np.maximum(c[:, 0], 1e-3)) * smooth(0.25, 0.40, light[:, 0])
    mix(c, CREAM * light * 1.45, pale * 0.65)
    mix(c, CREAM * [1.02, 1.0, 0.80] * (0.80 + 0.28 * light), chest * 0.90)
    mix(c, lioness.locks(p) * [0.98, 0.94, 0.90], chest * 0.35)
    # The ground's blue never lies on fur.
    c[:, 1:] = np.minimum(c[:, 1:], c[:, :1] * [0.90, 0.82])
    return grade(c), trust


# --------------------------------------------------------------------------- claws, whiskers, tufts


def claw_beds(scan):
    """Where the scan has a dark claw: centre and outward direction of each."""
    low = np.flatnonzero((scan.points[:, 1] < 0.12) & (scan.points[:, 1] > 0.012))
    c = scan.colour(scan.points[low], 4)
    dark = low[c @ [0.3, 0.55, 0.15] < 0.34]
    p = scan.points[dark]
    pairs = cKDTree(p).query_pairs(0.012, output_type="ndarray")
    count, part = connected_components(coo_matrix((np.ones(len(pairs)), pairs.T), shape=(len(p),) * 2), directed=False)
    out = []
    for i in range(count):
        own = dark[part == i]
        n = unit(scan.normals[own].mean(0))
        if len(own) > 12 and n[0] > 0.2:
            out.append((scan.points[own].mean(0), n, np.ptp(scan.points[own][:, 1])))
    return out


def claws(mesh, beds):
    """Thick almond claws set flush into the toes: a lit ridge, dark flanks, the point just off the ground."""
    for c, n, high in beds:
        paw = min(PAWS, key=lambda k: np.hypot(c[0] - 0.10 - PAWS[k][0], c[2] - PAWS[k][1]))
        n = unit(n * [1, 0.6, 1])
        side = unit(np.cross(v(0, 1, 0), n))
        up = np.cross(n, side)
        c = c + up * (0.052 - c[1])
        rows = [(0.037, 0.0, -0.001), (0.020, 0.0145, 0.007), (-0.006, 0.0165, 0.011), (-0.026, 0.0095, 0.007), (-0.037, 0.0, -0.002)]
        points, light, normals = [], [], []
        for y, w, out in rows:
            for s in (-1, 0, 1):
                points.append(c + up * y + side * s * w + n * (out + (0.007 if s == 0 and w else -0.008 if w else 0)))
                normals.append(unit(n + side * s * 0.9 + up * y * 8))
                light.append((1.0 if s == 0 else 0.35) * float(np.clip(0.45 + y * 14, 0.1, 1)))
        tris = [t for k in range(4) for a in (3 * k, 3 * k + 1) for t in ((a, a + 1, a + 4), (a, a + 4, a + 3))]
        p = np.array(points)
        tris = [t for t in tris if np.linalg.norm(np.cross(p[t[1]] - p[t[0]], p[t[2]] - p[t[0]])) > 1e-7]
        tris = [t if np.cross(p[t[1]] - p[t[0]], p[t[2]] - p[t[0]]) @ n > 0 else t[::-1] for t in tris]
        mesh.add(points, tris, "peg", "paw" + paw, normals, [[lioness.tone(3, light[i]) for i in t] for t in tris])


def whiskers(mesh, scan):
    for s in (-1, 1):
        for y, x, up, back in ((0.905, 0.950, 0.030, 0.050), (0.890, 0.955, 0.004, 0.055), (0.875, 0.945, -0.022, 0.050)):
            row = np.abs(scan.points[:, 0] - x) + np.abs(scan.points[:, 1] - y) + 9 * (scan.points[:, 2] * s < 0.01) - 0.05 * scan.points[:, 2] * s
            a = scan.points[row.argmin()]
            tip = a + v(-back, up, s * 0.135)
            wide = v(0.0007, 0.0014, 0)
            for turn in ((0, 1, 2), (0, 2, 1)):
                mesh.add([a - wide, a + wide, tip], [turn], "peg", "head", [unit(v(0.5, 0.5, s * 0.4))] * 3, [[lion.swatch(5)] * 3])


def tufts(mesh):
    """Short soft points of fur that break the outline: cheeks, nape and back."""
    rng = np.random.default_rng(11)
    points, faces, mats = np.array(mesh.v), np.array(mesh.f), np.array(mesh.mat)
    faces = faces[np.isin(mats[faces[:, 0]], ("coat", "face"))]
    corner = points[faces]
    area = np.linalg.norm(np.cross(corner[:, 1] - corner[:, 0], corner[:, 2] - corner[:, 0]), axis=1)
    pick = rng.choice(len(faces), 9000, p=area / area.sum())
    share = rng.dirichlet((1, 1, 1), len(pick))[..., None]
    at, out = (corner[pick] * share).sum(1), unit((np.array(mesh.n)[faces[pick]] * share).sum(1))
    x, y, z = at.T
    w = np.abs(z)
    ruff = (x > 0.58) & (x < 0.78) & (y < 0.96) & (y > 0.78) & (w > 0.11)
    top = (out[:, 1] > 0.55) & (y > 0.75) & (x < 0.70)
    want = np.select([ruff, top], [1.0, 0.7], 0.0)
    long = np.select([ruff, top], [0.068, 0.040], 0.036)
    ear = np.linalg.norm((np.column_stack([x, y, w]) - EAR) / [0.08, 0.10, 0.10], axis=1) < 1
    bare = (y < 0.17) | (x > 0.78) | ear | (out[:, 1] < -0.55) | (x < -0.62) & (w < 0.10)
    # Not in the bends of the legs, where they would stand up.
    bare |= (np.abs(y - 0.40) < 0.10) & (x > 0.2) & (w > 0.12)
    bare |= (x > 0.05) & (x < 0.45) & (y < 0.62)
    flow, kept = lioness.flowing(at), []
    for i in np.flatnonzero(~bare & (rng.random(len(at)) < want)):
        if len(kept) < TUFTS and all(np.linalg.norm(at[i] - at[j]) > (0.022 if want[i] > 0.5 else 0.045) for j in kept):
            kept.append(i)
    for i in kept:
        o = out[i]
        f = unit(flow[i] + rng.uniform(-0.18, 0.18, 3))
        f = unit(unit(f - o * (f @ o)) + o * rng.uniform(0.03, 0.09))
        o = unit(o - f * (o @ f))
        lioness.strand(mesh, at[i] - out[i] * 0.004, o, f, long[i] * rng.uniform(0.75, 1.2), long[i] * rng.uniform(0.30, 0.42))
    # The dark tuft closes over the end of the tail and curls up with it.
    for ring, (count, x, across, spread, long_) in enumerate(((7, -0.85, -0.050, 0.10, 0.16), (5, -0.92, -0.100, 0.05, 0.16), (3, -0.97, -0.125, 0.02, 0.14))):
        for i in range(count):
            a = 2 * np.pi * (i + 0.5 * ring) / count
            o = v(0.1 * np.cos(a), np.cos(a), np.sin(a))
            lion.lock(mesh, v(x, 0.335 + 0.015 * ring, across) + o * (0.045 - 0.012 * ring), unit(o), unit(v(-1, 0.40 + spread * 2 * np.cos(a), -0.35 + spread * 2 * np.sin(a))), long_, 0.055, 7, "tail", 2, 0.06, 0.05, 0.05)


# --------------------------------------------------------------------------- assembly


def reduced(scan, lod):
    """The body in this tier's triangles. A far tier's few corners fall by luck: the cut that keeps the scan's shape best is taken."""
    if not lod:
        return lion.reduce(scan.points, scan.faces, BODY[0], FOCUS)
    middle = lion.reduce(scan.far, scan.faces, 6000, FOCUS)
    best = None
    for face in (1.0, 1.3, 1.6, 1.9):
        for paw in (1.0, 1.25, 1.5, 1.8):
            points, faces = lion.reduce(*middle, BODY[lod], [((0.84, 0.96, 0), 0.22, face)] + [((EAR[0], EAR[1], s * EAR[2]), 0.11, face) for s in (-1, 1)] + [((x + 0.08, 0.06, z), 0.15, paw) for x, z in PAWS.values()] + [((-0.74, 0.30, -0.04), 0.13, (1.2, 1.8)[lod - 1])])
            body = trimesh.Trimesh(points, faces, process=False)
            miss = np.abs(np.ptp(points, 0) - np.ptp(scan.far, 0)).sum() * 3 + 6 * trimesh.proximity.closest_point(body, scan.far[::60])[1].mean()
            if best is None or miss < best[0]:
                best = miss, points, faces
    return best[1:]


def build(scan, lod, beds):
    mesh = lion.Mesh()
    points, faces = reduced(scan, lod)
    faces = lion.outward(points, faces)[1]
    normals = lion.facets(points, faces) if lod == 2 else scan.normals[scan.tree.query(points)[1]]
    c = points[faces].mean(1)
    skin = (c[:, 0] > 0.66) & (c[:, 1] > 0.76) | (np.linalg.norm((np.column_stack([c[:, 0], c[:, 1], np.abs(c[:, 2])]) - EAR) / [0.08, 0.10, 0.10], axis=1) < 1)
    for rows, name in ((~skin, "coat"), (skin, "face")):
        used, tris = np.unique(faces[rows], return_inverse=True)
        mesh.add(points[used], tris.reshape(-1, 3), name, "body", normals[used])
    skinned = len(mesh.v)
    if lod == 2:
        lioness.far_ears(mesh, 2)
    if not lod:
        claws(mesh, beds)
        whiskers(mesh, scan)
        before = len(mesh.f)
        tufts(mesh)
        print("tufts", len(mesh.f) - before)
    print("lod", lod, "triangles", len(mesh.f))
    return mesh, skinned


def weights(scan, mesh, names, rest, count):
    points, mats = np.array(mesh.v), np.array(mesh.mat)
    # Long chest hair catches light where the bare skin under it would face the ground.
    x, y, z = points.T
    hair = smooth(0.34, 0.46, x) * smooth(1.0, 0.93, y) * smooth(0.76, 0.70, x) * smooth(0.44, 0.54, y) * smooth(0.24, 0.12, np.abs(z)) * np.isin(mats, ("coat", "face", "strand"))
    mesh.n = list(unit(np.array(mesh.n) + hair[:, None] * [0.35, 0.65, 0]))
    index, value = np.zeros((len(points), 4), int), np.zeros((len(points), 4))
    near = scan.tree.query(points[:count])[1]
    f = np.array(mesh.f)
    index[:count], value[:count] = settle(points[:count], f[(f < count).all(1)], names, [rest[n] for n in names], scan.indices[near], scan.weights[near])
    # Elbow and wrist of the forelegs bend over a long stretch each, so nothing folds to an edge or steps out behind a lifted paw.
    x, y, z = points[:count].T
    table = np.zeros((count, len(names)))
    np.add.at(table, (np.arange(count)[:, None], index[:count]), value[:count])
    for side, s in (("L", -1), ("R", 1)):
        leg = [names.index(n + side) for n in ("legF", "foreArm", "pawF")]
        paw, elbow = rest["pawF" + side][:2], rest["foreArm" + side][:2]
        rise = (points[:count, :2] - paw) @ unit(elbow - paw)
        # The wrist's rear gives way sooner than the back of the paw.
        behind = smooth(0.0, -0.09, x - paw[0] + 0.35 * (y - paw[1]))
        pad, fore = smooth(0.14 + 0.05 * behind, -0.05 - 0.08 * behind, rise), smooth(0.50, 0.26, y)
        on = np.flatnonzero((x > 0.12) & (z * s > 0.04) & (y < 0.62))
        limb = table[np.ix_(on, leg)].sum(1)
        table[np.ix_(on, leg)] = np.column_stack([1 - fore, fore * (1 - pad), fore * pad])[on] * limb[:, None]
        # The same for the knee and hock.
        leg = [names.index(n + side) for n in ("legB", "shin", "pawB")]
        paw, knee = rest["pawB" + side][:2], rest["shin" + side][:2]
        rise = (points[:count, :2] - paw) @ unit(knee - paw)
        pad, shank = np.maximum(smooth(0.17, -0.03, rise), smooth(0.15, 0.08, y)), smooth(0.48, 0.27, y)
        on = np.flatnonzero((x < -0.2) & (z * s > 0.04) & (y < 0.56) & (table[:, names.index("tail")] < 0.4))
        # Below the thigh nothing hangs on the hips any more.
        limb = table[np.ix_(on, leg)].sum(1)
        free = smooth(0.50, 0.34, y[on])
        table[on] *= (1 - free)[:, None]
        limb = limb * (1 - free) + free
        table[np.ix_(on, leg)] = np.column_stack([1 - shank, shank * (1 - pad), shank * pad])[on] * limb[:, None]
    order = np.argsort(-table, 1)[:, :4]
    share = np.take_along_axis(table, order, 1)
    share[share < 0.02] = 0
    index[:count], value[:count] = order, share / share.sum(1, keepdims=True)
    for i in np.flatnonzero(np.isin(mats, ("peg", "lock"))):
        index[i], value[i] = names.index(mesh.bone[i]), (1, 0, 0, 0)
    tuft = np.flatnonzero(mats == "strand")
    if len(tuft):
        under = cKDTree(points[:count]).query(points[tuft])[1]
        index[tuft], value[tuft] = index[under], value[under]
    return index, value


def painted(scan, mesh, uv, size, source, index, value, names):
    points, faces, normals, mats = np.array(mesh.v), np.array(mesh.f), unit(np.array(mesh.n)), np.array(mesh.mat)
    rows = np.isin(mats[faces[:, 0]], ("coat", "face"))
    f = faces[rows]
    at, bary = raster(np.stack([uv[rows][..., 0] * size, (1 - uv[rows][..., 1]) * size], -1), size)
    used = at >= 0
    corner, b = f[at[used]], bary[used][..., None]
    p, n = (points[corner] * b).sum(1), unit((normals[corner] * b).sum(1))
    if source is None:
        # A texel takes the bones of its nearest corner; the picture's pose bends her only a little.
        table = np.zeros((len(p), len(names)))
        for k in range(3):
            for j in range(4):
                table[np.arange(len(p)), index[corner[:, k], j]] += value[corner[:, k], j] * b[:, k, 0]
        order = np.argsort(-table, 1)[:, :4]
        share = np.take_along_axis(table, order, 1)
        share /= share.sum(1, keepdims=True)
        body = np.flatnonzero(np.isin(mats, ("coat", "face")))
        posed = standing(points, index, value, names)
        xy, depth, _ = lioness.project(CAMERA, posed)
        depth_map = lioness.zbuffer(xy, depth, faces[(faces < len(body)).all(1)], W, H)
        c, trust = paint(scan, p, n, order, share, names, depth_map)
        source = dict(p=p, n=n, c=c)
    else:
        # The far tiers average their colours: without the claw beds, or whole paws turn dark.
        known = (source["p"][:, 1] > 0.13) | (source["c"] @ [0.3, 0.55, 0.15] > (0.30, 0.45)[size < 500])
        source = {key: row[known] for key, row in source.items()}
        near = cKDTree(np.column_stack([source["p"], source["n"] * 0.04])).query(np.column_stack([p, n * 0.04]), k=(12, 16)[size < 500])[1]
        c = source["c"][near].mean(1)
    image = np.zeros((size, size, 3))
    image[used] = c
    image = image[tuple(distance_transform_edt(~used, return_distances=False, return_indices=True))]
    strip = lioness.panels(size)
    image[size - len(strip) :] = strip
    return image.clip(0, 1), source


def main(blueprint, prefix, atlas):
    bones = json.loads(Path(blueprint).read_text())["bones"]
    names, rest = [b["name"] for b in bones], {b["name"]: np.array(b["point"], float) for b in bones}
    swap = lambda n: n[:-1] + {"L": "R", "R": "L"}[n[-1]] if n[-1] in "LR" else n
    BONES["mirror"] = np.array([names.index(swap(n)) for n in names])
    scan = Scan(rest)
    beds = claw_beds(scan)
    print("claws", len(beds), [b[0].round(3).tolist() for b in beds])
    source = None
    for lod in range(3):
        size = SIZE[lod]
        mesh, count = build(scan, lod, beds)
        uv = lioness.unwrap(mesh, size)
        index, value = weights(scan, mesh, names, rest, count)
        image, source = painted(scan, mesh, uv, size, source, index, value, names)
        Image.fromarray(np.rint(image * 255).astype(np.uint8)).save(atlas.format(lod=lod), quality=92, method=6)
        points, faces = np.array(mesh.v), np.array(mesh.f)
        points[:, 1] -= points[:, 1].min()
        texel = np.clip((uv * [1, -1] + [0, 1]) * size, 0, size - 1).astype(int)
        colours = np.zeros((len(points), 3))
        colours[faces] = image[texel[..., 1], texel[..., 0]]
        Path(f"{prefix}.lod{lod}.json").write_text(json.dumps(dict(
            points=points.tolist(), faces=faces.tolist(), uv=uv.reshape(-1, 2).tolist(), normals=unit(np.array(mesh.n)).tolist(),
            colors=lion.linear(colours).ravel().tolist(), indices=index.tolist(), weights=value.tolist(), roles=[-7] * len(points))))
        print("bounds", points.min(0).round(3), points.max(0).round(3))


if __name__ == "__main__":
    main(*sys.argv[1:])
