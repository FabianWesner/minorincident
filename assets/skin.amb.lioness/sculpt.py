"""The healthy zoo lioness: her own closed scan, evened out and reduced anew, painted by projecting the target picture
onto it, with modelled claws, whiskers, eyelids, a tail tuft and short fur tufts. Brushes and unwrapping are the infected lioness's.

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
import xatlas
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
BODY = [4322, 495]
TUFTS = 181
EAR = v(0.655, 1.085, 0.200)
PAWS = {"FL": (0.508, -0.273), "FR": (0.570, 0.273), "BL": (-0.593, -0.258), "BR": (-0.593, 0.258)}
FOCUS = [((0.86, 0.95, 0), 0.21, 2.6)] + [((EAR[0], EAR[1], s * EAR[2]), 0.10, 2.7) for s in (-1, 1)] + [((x + 0.08, 0.06, z), 0.13, 1.75) for x, z in PAWS.values()]
lioness.near = lambda prims, p: np.full(len(p), 9.0)  # her mouth is closed
lioness.WOUNDS = []
# Where the scan's tail ends and the modelled one takes over, down and round in one curve to the tuft.
CUT = v(-0.711, 0.450, 0.001)
TAIL = np.array([(-0.690, 0.510, 0.001), CUT, (-0.733, 0.375, -0.004), (-0.772, 0.300, -0.018), (-0.835, 0.252, -0.034), (-0.925, 0.245, -0.052), (-1.015, 0.290, -0.066), (-1.075, 0.365, -0.072)])
GIRTH = [0.027, 0.036, 0.035, 0.031, 0.032, 0.054, 0.045, 0.0]
# How far back in the skull the closed lids wait; the idle row brings them forward to blink (lionPoses.ts).
LID_DEPTH = 0.08
lioness.EAR = EAR - [0, 0.045, 0.01]
EYE, EYE_REACH = v(0.885, 0.972, 0.090), 0.055


def charts(mesh, size):
    """The infected one's shares of the atlas, with each eye on a chart of its own: a seam through it would cut the iris."""
    points, faces, mats = np.array(mesh.v), np.array(mesh.f), np.array(mesh.mat)
    free = np.array([u is None for u in mesh.uv])
    uv = np.zeros((len(faces), 3, 2))
    for i in np.flatnonzero(~free):
        uv[i] = mesh.uv[i]
    kind, centre = mats[faces[:, 0]], points[faces].mean(1)
    coat, face = free & (kind == "coat"), free & (kind == "face")
    low = coat & (unit(np.array(mesh.n)[faces].mean(1))[:, 1] < -0.55) & ~((centre[:, 0] > 0.40) & (centre[:, 1] > 0.45))
    fore = coat & ~low & (centre[:, 0] > 0.20)
    eyes = [face & (np.linalg.norm(centre - EYE * [1, 1, s], axis=1) < EYE_REACH) for s in (-1, 1)]
    groups = [(low, 0.55), (fore, 1.12), (coat & ~low & ~fore, 0.95), (face & ~eyes[0] & ~eyes[1], 1.9), (eyes[0], 2.1), (eyes[1], 2.1)]
    at = xatlas.Atlas()
    for rows, gain in groups:
        used, tris = np.unique(faces[rows], return_inverse=True)
        at.add_mesh((points[used] * gain).astype(np.float32), tris.reshape(-1, 3).astype(np.uint32))
    chart, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    chart.max_iterations, chart.max_cost = 2, 8
    pack.resolution, pack.padding, pack.bruteForce = size, 3, True
    at.generate(chart, pack)
    assert at.atlas_count == 1, at.atlas_count
    for k, (rows, _) in enumerate(groups):
        _, tris, place = at[k]
        uv[rows] = place[tris] * [1, 1 - lioness.STRIP] + [0, lioness.STRIP]
    return uv


lioness.charts = charts
near_unwrap = lioness.LION_UNWRAP


def far_unwrap(mesh, size):
    """The farthest tier's small map gives her face twice the room."""
    if size > 300:
        return near_unwrap(mesh, size)
    skin = np.unique(np.array(mesh.f)[np.array(mesh.mat)[np.array(mesh.f)[:, 0]] == "face"])
    keep = mesh.v
    mesh.v = list(np.array(keep) * np.where(np.isin(np.arange(len(keep)), skin), 1.7, 1.0)[:, None])
    uv = near_unwrap(mesh, size)
    mesh.v = keep
    return uv


lioness.LION_UNWRAP = far_unwrap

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


def throat(p):
    """1 between the jaw and the chest, fading out into both."""
    x, y, z = p.T
    return smooth(0.50, 0.58, x) * smooth(0.87, 0.80, x) * smooth(0.63, 0.70, y) * smooth(0.86, 0.81, y) * smooth(0.20, 0.13, np.abs(z))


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
        # The picture's shanks are fuller than the scan's.
        x, y, z = self.points.T.copy()
        for way, much, low, high in ((x > 0.15, 0.10, 0.17, 0.52), (x < -0.30, 0.07, 0.17, 0.36)):
            for s in (-1, 1):
                leg = np.flatnonzero(way & (z * s > 0.05) & (y > low - 0.03) & (y < high + 0.03))
                level = np.arange(low, high + 0.01, 0.02)
                middle = np.array([self.points[leg[np.abs(y[leg] - h) < 0.025]][:, [0, 2]].mean(0) for h in level])
                middle = np.column_stack([np.interp(y[leg], level, gaussian_filter(middle[:, k], 1.5, mode="nearest")) for k in (0, 1)])
                grow = much * smooth(low - 0.02, low + 0.06, y[leg]) * smooth(high, high - 0.12, y[leg])
                self.points[np.ix_(leg, [0, 2])] += grow[:, None] * (self.points[np.ix_(leg, [0, 2])] - middle)
        # One long line from the withers to the crown.
        x, y, z = self.points.T
        nape = smooth(0.05, 0.18, x) * smooth(0.60, 0.50, x) * smooth(0.86, 0.94, y)
        self.points = even(self.points, self.faces, 150, 1 - nape, 0)
        # The throat runs from the chin down to the chest in one slope, without a shelf under the jaw.
        x, y, z = self.points.T
        self.points = even(self.points, self.faces, 400, 1 - throat(self.points), 0)
        # Skin fills the armpit behind each elbow, so a leg that swings back cuts no notch into it.
        pit = smooth(0.04, 0.11, x) * smooth(0.275, 0.235, x) * smooth(0.45, 0.51, y) * smooth(0.72, 0.62, y) * smooth(0.08, 0.11, np.abs(z))
        self.points = even(self.points, self.faces, 160, 1 - pit, 0)
        # The hanging tail is the piece behind her that holds its tip; the hocks beside it were bound to it by mistake.
        x, y, z = self.points.T
        behind = (y > 0.20) & (y < 0.54) & (x < -0.58)
        joined = self.faces[behind[self.faces].all(1)]
        links = np.concatenate([joined[:, :2], joined[:, 1:]])
        _, piece = connected_components(coo_matrix((np.ones(len(links)), links.T), shape=(len(x),) * 2), directed=False)
        hangs = piece == piece[np.where(behind, x, 9).argmin()]
        print("tail", hangs.sum(), self.points[hangs].min(0).round(3), self.points[hangs].max(0).round(3))
        table = np.zeros((len(x), len(rest)))
        np.add.at(table, (np.arange(len(x))[:, None], self.indices), self.weights)
        bone = list(rest).index
        own = np.maximum(hangs, (x < -0.60) & (np.abs(z) < 0.075) & (y >= 0.54) & (y < 0.80)) * smooth(0.76, 0.60, y)
        lent = np.where((y < 0.54) & ~hangs, table[:, bone("tail")], 0)
        table[:, bone("tail")] -= lent
        for side, s in (("L", -1), ("R", 1)):
            table[:, bone("legB" + side)] += lent * (z * s > 0)
        table *= (1 - own)[:, None]
        table[:, bone("tail")] += own
        self.indices = np.argsort(-table, 1)[:, :3]
        self.weights = np.take_along_axis(table, self.indices, 1)
        self.weights /= self.weights.sum(1, keepdims=True)
        gone = hangs & (y < CUT[1])
        # The stump narrows into the modelled tail, so the two meet without a step.
        stub = np.flatnonzero(hangs & ~gone & (y < 0.58))
        middle = np.column_stack([np.interp(y[stub], [0.45, 0.51, 0.58], [CUT[0], -0.690, -0.676]), y[stub], 0 * stub])
        self.points[stub] = middle + (self.points[stub] - middle) * (1 - 0.60 * smooth(0.54, 0.455, y[stub]))[:, None]
        # One point closes the stump.
        self.points[gone] = CUT
        order = np.cumsum(~gone) - 1
        order[gone] = (~gone).sum()
        self.faces = order[self.faces]
        self.faces = self.faces[(self.faces != np.roll(self.faces, 1, 1)).all(1)]
        rows = np.r_[np.flatnonzero(~gone), np.flatnonzero(gone)[0]]
        self.tailed = own[rows] > 0.5
        self.hangs = hangs[rows] & (self.points[rows, 1] < 0.52)
        self.points, self.weights, self.indices, hangs, gone = self.points[rows], self.weights[rows], self.indices[rows], hangs[rows], gone[rows]
        self.far = self.points.copy()
        # A tail that few corners cannot pinch off: nowhere thinner than a finger's breadth around its middle.
        tail = np.flatnonzero(hangs & ~gone)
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


PINK = v(0.86, 0.470, 0.330)
GOLD, CREAM, BIB_CREAM = v(0.70, 0.385, 0.125), v(0.92, 0.72, 0.51), v(0.90, 0.63, 0.395)
FIGURE, INSIDE, DEEP = figure()


def bib_fur():
    """The fur of the picture's chest without its light and shade: cream locks that run out into the gold."""
    lit, warm = PICTURE @ [0.3, 0.55, 0.15], gaussian_filter(PICTURE[..., 2], 5) / np.maximum(gaussian_filter(PICTURE[..., 0], 5), 0.05)
    lock = gaussian_filter(lit, 1.2) / np.maximum(gaussian_filter(lit, 20), 0.05)
    pale = smooth(0.27, 0.45, warm)[..., None]
    return ((GOLD * 1.06 + (BIB_CREAM - GOLD * 1.06) * pale) * np.clip(1 + 1.7 * (lock - 1), 0.62, 1.28)[..., None]).clip(0, 1)


BIB = bib_fur()
BONES = {}


def standing(p, index, value, names):
    """Rest points in the pose of the picture."""
    table = np.array([POSE["bones"][n] for n in names])
    m = (table[index] * value[..., None, None]).sum(1)
    return (m[:, :, :3] @ p[..., None])[..., 0] + m[:, :, 3] - [0, 0, POSE["look_z"]]


def seen(q, m, depth_map, face, picture):
    """The picture's colour at a posed point and how far to trust it (facing the camera, not hidden, well inside)."""
    xy, depth, eye = lioness.project(CAMERA, q)
    facing = (unit(eye - q) * m).sum(1)
    x, y = np.clip(np.rint(xy[:, 0]), 0, W - 1).astype(int), np.clip(np.rint(xy[:, 1]), 0, H - 1).astype(int)
    trust = smooth(0.42, 0.72, facing) * smooth(0.050, 0.020, depth - depth_map[y, x])
    # The body's outline carries the picture's rim light; the face is wanted whole.
    inside = np.where(face, smooth(0.75, 0.98, INSIDE[y, x]), smooth(0.72, 0.97, DEEP[y, x]))
    return lioness.sample(picture, xy), trust * inside


# --------------------------------------------------------------------------- paint



def grade(c):
    """The picture carries its own light and the game lights the figure again: lift the shadows, keep the gold."""
    c = np.clip(c, 0, 1) ** 0.70 * [1.02, 1.01, 0.96]
    grey = (c @ [0.3, 0.55, 0.15])[:, None]
    return (grey + (c - grey) * 1.10).clip(0, 1)


def coat(scan, p, n):
    """Fur for what the picture does not show, gold and cream where the scan has them."""
    own = scan.colour(p, 140)
    r, g, b = own.T
    pale = smooth(0.42, 0.62, b / np.maximum(r, 1e-3))
    # Her haunches and tail are gold all over; pale streaks there are the scan's.
    pale *= np.maximum.reduce([smooth(-0.40, -0.28, p[:, 0]), smooth(0.30, 0.20, p[:, 1]), smooth(-0.3, -0.7, n[:, 1])])
    # The inner sides of the legs are cream like the belly.
    inner = smooth(0.25, 0.75, -n[:, 2] * np.sign(p[:, 2])) * smooth(0.60, 0.46, p[:, 1]) * smooth(0.06, 0.09, np.abs(p[:, 2]))
    pale = np.maximum(pale, 0.85 * inner)
    c = GOLD * np.ones((len(p), 1))
    mix(c, CREAM, pale)
    mix(c, v(0.27, 0.115, 0.045), smooth(-0.83, -0.92, p[:, 0]))
    c *= (0.99 + 0.07 * (noise(p, 7) - 0.5))[:, None]
    hair = 0.75 * lioness.strands(p, n, 160, 0.065) + 0.12 * lioness.strands(p, n, 85, 0.100) + 0.60 * lioness.strands(p, n, 260, 0.045)
    c *= (1 + (0.36 - 0.16 * pale) * hair)[:, None]
    mix(c, c * [0.88, 0.70, 0.52], smooth(0.05, 0.5, -hair) * (0.35 - 0.25 * pale))
    mix(c, c * [1.12, 1.12, 1.10], smooth(0.12, 0.5, hair) * 0.6)
    return c


def ear_at(p):
    """Distance from the middle of the nearer ear, 1 at its rim."""
    return np.linalg.norm((p * [1, 1, 0] + np.abs(p) * [0, 0, 1] - EAR) / [0.08, 0.10, 0.10], axis=1)


def level(c, p, n):
    """Takes the blotches out of the gold coat: light and dark a few centimetres wide go, single strands stay."""
    light = c @ [0.3, 0.55, 0.15]
    some = np.random.default_rng(9).permutation(len(p))[:40000]
    tree, at = cKDTree(np.column_stack([p[some], n[some] * 0.03])), np.column_stack([p, n * 0.03])
    small = light[some][tree.query(at, k=10)[1]].mean(1)
    broad = light[some][tree.query(at[some], k=260)[1]].mean(1)[tree.query(at, k=8)[1]].mean(1)
    gold = smooth(0.50, 0.38, c[some, 2] / np.maximum(c[some, 0], 1e-3))[tree.query(at, k=30)[1]].mean(1)
    body = np.maximum(smooth(0.66, 0.58, p[:, 0]), smooth(0.80, 0.74, p[:, 1])) * smooth(0.15, 0.22, p[:, 1])
    c *= ((broad / np.maximum(small, 0.05)).clip(0.6, 1.6) ** (0.8 * body * smooth(0.55, 0.9, gold)))[:, None]


def paint(scan, p, n, index, value, names, depth_map):
    base = coat(scan, p, n)
    turned = lambda s: standing(p * [1, 1, s], BONES["mirror"][index] if s < 0 else index, value, names)
    def drawn(s, picture=FIGURE):
        q = turned(s)
        tip = standing((p + n * 0.01) * [1, 1, s], BONES["mirror"][index] if s < 0 else index, value, names)
        return seen(q, unit(tip - q), depth_map, (p[:, 0] > 0.55) | (p[:, 1] < 0.20), picture)
    colour, trust = drawn(1)
    other, sure = drawn(-1)
    # Her right side is the one in the picture; the left wears it mirrored, also over the middle of the face.
    use = np.where(p[:, 2] >= 0.0, sure > trust + 0.35, sure > trust - 0.25)
    # The eyes come whole from the one the picture shows best.
    eyes = np.linalg.norm(p * [1, 1, 0] + np.abs(p) * [0, 0, 1] - EYE, axis=1) < EYE_REACH
    use = np.where(eyes, p[:, 2] < 0, use)
    colour[use], trust[use] = other[use], sure[use]
    trust[eyes] = 1
    trust *= smooth(-0.66, -0.58, p[:, 0])
    # The picture's neck lies in the shadow of the cheek: beside the chest it wears the painted coat.
    neck = smooth(0.40, 0.48, p[:, 0]) * smooth(0.72, 0.67, p[:, 0]) * smooth(0.66, 0.74, p[:, 1]) * smooth(0.10, 0.14, np.abs(p[:, 2])) * (ear_at(p) > 1.15)
    trust *= 1 - neck
    # Where the head hides the shoulder the picture would end in a jagged line: on the body it fades out over a hand's breadth.
    some = np.random.default_rng(5).permutation(len(p))[:24000]
    around = cKDTree(np.column_stack([p[some], n[some] * 0.05])).query(np.column_stack([p, n * 0.05]), k=48, distance_upper_bound=0.06)[1]
    known = around < len(some)
    spread = lambda t: (t[some][np.minimum(around, len(some) - 1)] * known).sum(1) / np.maximum(known.sum(1), 1)
    share = spread(trust)
    on_body = np.maximum(smooth(0.70, 0.60, p[:, 0]), smooth(0.80, 0.72, p[:, 1])) * smooth(0.12, 0.2, p[:, 1])
    trust *= 1 - on_body * (1 - smooth(0.45, 0.95, share))
    c = base + (colour - base) * trust[:, None]
    # The picture's rim light burns out to pale yellow: back to gold.
    hot = smooth(0.70, 0.85, c[:, 1]) * smooth(0.62, 0.50, c[:, 2] / np.maximum(c[:, 0], 1e-3))
    mix(c, GOLD * 1.1, hot * smooth(0.86, 0.80, p[:, 0]))
    x, y, z = p.T
    light = (c @ [0.3, 0.55, 0.15])[:, None]
    pale = smooth(0.42, 0.58, c[:, 2] / np.maximum(c[:, 0], 1e-3)) * smooth(0.25, 0.40, light[:, 0])
    mix(c, CREAM * light * 1.45, pale * 0.65)
    breast = smooth(0.28, 0.36, x) * smooth(0.40, 0.47, y) * smooth(0.95, 0.88, y) * smooth(0.70, 0.62, x)
    mix(c, BIB_CREAM * np.clip(light * 1.45, 0.5, 1.1), smooth(0.40, 0.52, c[:, 2] / np.maximum(c[:, 0], 1e-3)) * breast)
    # The chest wears the picture's own locks, evenly lit; where it hides them, painted ones run out into the coat the same way.
    front = smooth(0.30, 0.42, x) * smooth(0.40, 0.47, y) * smooth(0.95, 0.86, y) * smooth(0.86, 0.80, x) * smooth(0.27, 0.17, np.abs(z)) * smooth(-0.15, 0.25, np.maximum(n[:, 0], -n[:, 1]))
    front *= (1 - smooth(0.60, 0.68, x) * smooth(0.76, 0.82, y)) * (1 - neck)
    (own, near), (far, away) = drawn(1, BIB), drawn(-1, BIB)
    near, away = 4 * near * smooth(0.45, 0.95, spread(near)) * (1 - neck), away * smooth(0.45, 0.95, spread(away)) * (1 - neck)
    locks = (own * near[:, None] + far * away[:, None]) / np.maximum(near + away, 1e-6)[:, None]
    q = np.column_stack([x * 0.35, y * 0.30 + 0.03 * np.sin(z * 31), z + 0.020 * noise(p, 13)])
    q_bib = q
    layer = 0.6 * (noise(q, 60) - 0.5) + 0.6 * (noise(q, 130) - 0.5)
    ragged = smooth(0.05, -0.07, np.abs(z) - 0.17 + 0.10 * smooth(0.66, 0.84, y) + 0.10 * (noise(q, 40) - 0.5)) * smooth(0.36, 0.46, y + 0.10 * (noise(q, 40) - 0.5))
    drawn_on = (GOLD * 1.06 + (BIB_CREAM - GOLD * 1.06) * ragged[:, None]) * (1 + 0.55 * layer)[:, None]
    mix(drawn_on, locks, smooth(0.15, 0.7, near + away) * smooth(0.50, 0.57, y))
    mix(c, drawn_on, front)
    # The throat is cream up to the chin, in its shade.
    mix(c, BIB_CREAM * 1.04 * (1 + 0.4 * layer)[:, None], smooth(0.50, 0.56, x) * smooth(0.80, 0.76, x) * smooth(0.70, 0.74, y) * smooth(0.89, 0.86, y) * smooth(0.13, 0.08, np.abs(z)) * smooth(0.1, -0.2, n[:, 1] - np.maximum(n[:, 0], 0)))
    # Muzzle, chin, brows and cheek ruff are cream, not mauve; the nose keeps its pink and the lips stay dark.
    light = c @ [0.3, 0.55, 0.15]
    nose = (x > 0.86) & (np.abs(z) < 0.066) & (y > 0.893) & (y < 0.916)
    leather = smooth(0.945, 0.960, x) * smooth(0.919, 0.909, y) * smooth(0.004, -0.004, np.abs(z) - np.minimum(0.010 + 1.5 * (y - 0.870), 0.050)) * (y > 0.868)
    nose |= leather > 0.3
    white = smooth(0.70, 0.74, x) * smooth(0.78, 0.81, y) * smooth(0.40, 0.50, c[:, 2] / np.maximum(c[:, 0], 1e-3)) * np.where(nose, 0, smooth(0.50, 0.58, c[:, 1] / np.maximum(c[:, 0], 1e-3))) * smooth(0.13, 0.23, light) * ~eyes
    # The blue of the sky on muzzle and chin is painted against.
    low = (smooth(0.80, 0.86, x) * smooth(0.95, 0.88, y))[:, None]
    mix(c, CREAM * (1.30 * light**0.68)[:, None] * (1 + low * [0.02, 0.01, -0.06]), 0.9 * white)
    level(c, p, n)
    # Fur has no mauve and no green in it: every tone lies between her gold and her cream.
    light, blue = c @ [0.3, 0.55, 0.15], c[:, 2] / np.maximum(c[:, 0], 1e-3)
    iris = np.linalg.norm(p * [1, 1, 0] + np.abs(p) * [0, 0, 1] - EYE, axis=1) < 0.036
    fur = smooth(0.13, 0.26, light) * ~iris * ~nose
    # Her face is as warm as her chest; only the paws, lit from above, may be paler. The sky tints the shades blue: they are painted warmer.
    pale = 0.45 + 0.11 * smooth(0.40, 0.20, y) - 0.14 * smooth(0.56, 0.32, light) * smooth(0.15, 0.25, y)
    clean = np.column_stack([c[:, 0], c[:, 0] * np.interp(np.minimum(blue, pale), (0.18, 0.30, 0.45, 0.56), (0.54, 0.595, 0.705, 0.775)), np.minimum(c[:, 2], pale * c[:, 0])])
    clean[:, 1] *= 1 + 0.045 * smooth(0.66, 0.74, x) * smooth(0.76, 0.80, y) * smooth(0.32, 0.42, blue)
    light = light * (1 + 0.30 * smooth(0.66, 0.74, x) * smooth(0.76, 0.80, y) * smooth(0.32, 0.42, blue) * smooth(0.22, 0.40, light))
    c += (clean * (light / np.maximum(clean @ [0.3, 0.55, 0.15], 1e-3))[:, None] - c) * (0.9 * fur)[:, None]
    # A red that runs over would leave yellow: her bright muzzle stays below it.
    c *= np.minimum(1, (0.95 + smooth(0.80, 0.72, y)) / np.maximum(c[:, 0], 1e-3))[:, None] ** fur[:, None]
    # The dark pink cup of each ear, with the pale tuft growing over its inner edge.
    q = p * [1, 1, 0] + np.abs(p) * [0, 0, 1] - EAR
    across, up = q @ [0.82, 0, -0.57], q[:, 1]
    across += 0.012 * lioness.strands(p, n, 150, 0.03) / 0.25 * smooth(-0.03, 0.0, across)
    cup = np.hypot((across + 0.030) / 0.044, (up - 0.002) / 0.062)
    front = smooth(0.05, 0.35, n[:, 0] * 0.57 + n[:, 2] * np.sign(z) * 0.82) * (ear_at(p) < 1.3)
    mix(c, v(0.42, 0.185, 0.115), front * smooth(1.15, 0.80, cup))
    mix(c, v(0.19, 0.070, 0.045), front * smooth(0.90, 0.35, cup) * 0.9)
    # The picture's own claws lie beside the modelled ones: clean cream toes round them.
    toe = smooth(0.135, 0.105, y)
    dim = smooth(0.52, 0.34, c @ [0.3, 0.55, 0.15]) * toe
    mix(c, CREAM * [0.86, 0.78, 0.70], dim)
    # No grey or mauve shade on the paws.
    shade = (c @ [0.3, 0.55, 0.15])[:, None]
    mix(c, CREAM * [1.0, 0.95, 0.86] * np.clip(shade / 0.74, 0.55 + 0.27 * toe[:, None], 1.1), 0.75 * smooth(0.24, 0.15, y) * smooth(0.30, 0.45, c[:, 2] / np.maximum(c[:, 0], 1e-3)))
    # The furrows between the toes.
    c *= (1 - 0.42 * scan.furrow[scan.tree.query(p)[1]])[:, None] ** [0.8, 1.0, 1.25]
    # Dark leathery pads under the paws, one broad and four small.
    pad = np.zeros(len(p))
    for cx, cz in ((0.530, -0.228), (0.530, 0.228), (-0.600, -0.200), (-0.485, 0.215)):
        out = np.sign(cz)
        for dx, dz, a, b in ((-0.010, 0, 0.050, 0.062), (0.062, -0.088, 0.027, 0.021), (0.096, -0.032, 0.028, 0.022), (0.096, 0.032, 0.028, 0.022), (0.062, 0.088, 0.027, 0.021)):
            pad = np.maximum(pad, smooth(1.15, 0.85, np.hypot((x - cx - dx) / a, (z - cz - out * dz) / b)))
    mix(c, v(0.17, 0.085, 0.075) * (0.9 + 0.3 * noise(p, 90))[:, None], pad * smooth(-0.45, -0.75, n[:, 1]) * smooth(0.050, 0.035, y))
    # The ground's blue never lies on fur.
    c[:, 1:] = np.minimum(c[:, 1:], c[:, :1] * ([0.90, 0.82] - breast[:, None] * [0.12, 0.28]))
    # Clean cream on muzzle, chin, throat and chest: in the shade a redder one turns to dull pink.
    c = grade(c)
    # The bib's edge runs out into gold, never into a grey shade.
    rim = breast * smooth(0.17, 0.235, np.abs(z) + 0.04 * (noise(q_bib, 40) - 0.5))
    lit = (c @ [0.3, 0.55, 0.15])[:, None]
    mix(c, grade(GOLD[None] * 1.02) * (lit / 0.68).clip(0.6, 1.15), 0.85 * rim * smooth(0.28, 0.40, c[:, 2] / np.maximum(c[:, 0], 1e-3)))
    pale = smooth(0.36 - 0.10 * smooth(0.79, 0.82, x) * smooth(0.90, 0.87, y), 0.49 - 0.12 * smooth(0.79, 0.82, x) * smooth(0.90, 0.87, y), c[:, 2] / np.maximum(c[:, 0], 1e-3)) * np.maximum(breast, smooth(0.66, 0.74, x) * smooth(0.72, 0.78, y) * smooth(1.00, 0.94, y)) * smooth(0.45, 0.75, c[:, 0]) * ~iris * ~nose
    mix(c, c[:, :1] * [1.0, 0.83, 0.575], pale)
    # Between gold and cream the chest passes through apricot, not through lilac.
    blue = c[:, 2] / np.maximum(c[:, 0], 1e-3)
    mix(c, c[:, :1] * np.column_stack([1 + 0 * blue, np.interp(blue, (0.18, 0.36, 0.46), (0.58, 0.665, 0.82)), np.interp(blue, (0.18, 0.36, 0.46), (0.20, 0.27, 0.56))]), 0.9 * breast * smooth(0.30, 0.50, c[:, 0]))
    # And its cream is as light at the sides as in the middle: a dim cream looks grey beside the gold.
    c *= (np.maximum(1, 0.88 / np.maximum(c[:, 0], 0.3)) ** (0.7 * breast * smooth(0.34, 0.46, blue)))[:, None]
    # The sides of the chest face the blue of the sky: they are painted warmer.
    c *= 1 - (breast * smooth(0.11, 0.17, np.abs(z)) * smooth(0.36, 0.46, blue))[:, None] * [0, 0.07, 0.24]
    # The lower edge of the chest looks at the ground: apricot there, or it turns to a grey band.
    edge = smooth(0.30, 0.38, x) * smooth(0.70, 0.62, x) * np.maximum(smooth(0.555, 0.490, y), smooth(0.12, 0.18, np.abs(z)) * smooth(0.66, 0.56, y)) * smooth(0.36, 0.42, y) * smooth(0.25, 0.19, np.abs(z)) * smooth(0.26, 0.36, c[:, 2] / np.maximum(c[:, 0], 1e-3))
    mix(c, np.maximum(c[:, :1], 0.90) * [1.0, 0.70, 0.31], 0.9 * edge)
    # Muzzle and chin face the blue of the sky as well: clean cream, not mauve.
    c *= 1 - (smooth(0.80, 0.86, x) * smooth(0.93, 0.88, y) * smooth(0.34, 0.46, c[:, 2] / np.maximum(c[:, 0], 1e-3)) * smooth(0.45, 0.70, c[:, 0]) * ~nose)[:, None] * [0, 0.02, 0.08]
    # The nose is pink leather between its dark rims.
    mix(c, PINK * (0.25 + 1.05 * (c @ [0.3, 0.55, 0.15]))[:, None], 0.75 * leather * smooth(0.10, 0.30, c @ [0.3, 0.55, 0.15]))
    return c.clip(0, 1), trust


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


def claws(mesh, scan, beds):
    """Thick almond claws set flush into the toes: a lit ridge, dark flanks, the point just off the ground."""
    for c, n, high in beds:
        paw = min(PAWS, key=lambda k: np.hypot(c[0] - 0.10 - PAWS[k][0], c[2] - PAWS[k][1]))
        n = unit(n * [1, 0.6, 1])
        side = unit(np.cross(v(0, 1, 0), n))
        up = np.cross(n, side)
        c = c + up * (0.054 - c[1])
        rows = [(0.037, 0.0085), (0.024, 0.0170), (-0.004, 0.0195), (-0.028, 0.0120), (-0.044, 0.0)]
        points, light, normals = [], [], []
        for y, w in rows:
            middle = c + up * y
            toe = np.quantile((scan.points[scan.tree.query(middle, k=26)[1]] - middle) @ n, 0.78 - 0.12 * smooth(0.4, 0.7, abs(n[2])))
            for s in (-1, 0, 1):
                # Every row follows the toe; the rim lies on it and the ridge stands proud.
                points.append(c + up * y + side * s * w + n * (toe + (0.005 if s or not w else 0.006 if y > 0.03 else 0.014)))
                normals.append(unit(n + side * s * 0.9 + up * y * 8))
                light.append((1.0 if s == 0 else 0.45) * float(np.clip(0.66 + y * 14, 0.15, 1)))
        tris = [t for k in range(4) for a in (3 * k, 3 * k + 1) for t in ((a, a + 1, a + 4), (a, a + 4, a + 3))]
        p = np.array(points)
        tris = [t for t in tris if np.linalg.norm(np.cross(p[t[1]] - p[t[0]], p[t[2]] - p[t[0]])) > 1e-7]
        tris = [t if np.cross(p[t[1]] - p[t[0]], p[t[2]] - p[t[0]]) @ n > 0 else t[::-1] for t in tris]
        mesh.add(points, tris, "peg", "paw" + paw, normals, [[lioness.tone(3, light[i]) for i in t] for t in tris])


def toes(scan, beds):
    """Round toes with a furrow between each two: every toe swells along its own line back from its claw."""
    p, scan.furrow = scan.points, np.zeros(len(scan.points))
    for name, (px, pz) in PAWS.items():
        own = [(c, unit(n * [1, 0, 1])) for c, n, _ in beds if min(PAWS, key=lambda k: np.hypot(c[0] - 0.10 - PAWS[k][0], c[2] - PAWS[k][1])) == name]
        near = np.flatnonzero((np.hypot(p[:, 0] - px - 0.05, p[:, 2] - pz) < 0.24) & (p[:, 1] < 0.17) & (p[:, 2] * pz > 0))
        if len(own) < 2:
            continue
        away = []
        for c, n in own:
            # The toes run together towards the ankle.
            line = unit(0.45 * n + 0.55 * v(1, 0, 0))
            d = p[near] - c
            along = np.clip(d @ line, -0.13, 0.03)
            away.append(np.hypot(*(d - along[:, None] * line)[:, [0, 2]].T))
        first, second = np.sort(away, 0)[:2]
        back = np.max([(p[near] - c) @ unit(0.45 * n + 0.55 * v(1, 0, 0)) for c, n in own], 0)
        fade = smooth(-0.125, -0.06, back) * smooth(0.005, 0.03, p[near, 1]) * smooth(-0.75, -0.35, scan.normals[near, 1])
        furrow = smooth(0.016, 0.0, second - first) * smooth(0.055, 0.035, first) * fade
        swell = np.clip(1 - (first / 0.034) ** 2, 0, 1) * fade
        p[near] += scan.normals[near] * (0.008 * swell - 0.013 * furrow)[:, None]
        scan.furrow[near] = np.maximum(scan.furrow[near], furrow)
    scan.far = np.where((scan.points[:, 1] < 0.17)[:, None], scan.points, scan.far)
    scan.normals, scan.tree = lion.facets(p, scan.faces), cKDTree(p)


def whiskers(mesh, scan):
    for s in (-1, 1):
        for y, x, up, back in ((0.905, 0.950, 0.030, 0.050), (0.890, 0.955, 0.004, 0.055), (0.875, 0.945, -0.022, 0.050)):
            row = np.abs(scan.points[:, 0] - x) + np.abs(scan.points[:, 1] - y) + 9 * (scan.points[:, 2] * s < 0.01) - 0.05 * scan.points[:, 2] * s
            a = scan.points[row.argmin()]
            # Thin, and bowed down towards the tip.
            line = [a + v(-back * t * t, (up + 0.030) * t - 0.044 * t * t, s * 0.130 * t) for t in (0, 0.36, 0.70, 1)]
            wide = [v(0.0004, w, 0) for w in (0.0009, 0.0008, 0.0006)]
            points = [q + side * w for q, w in zip(line, wide) for side in (-1, 1)] + [line[3]]
            for f in ((0, 1, 3), (0, 3, 2), (2, 3, 5), (2, 5, 4), (4, 5, 6)):
                for turn in (f, f[::-1]):
                    mesh.add([points[i] for i in turn], [(0, 1, 2)], "peg", "head", [unit(v(0.5, 0.5, s * 0.4))] * 3, [[lion.swatch(5)] * 3])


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
    want = np.select([ruff, top], [0.0, 0.7], 0.0)
    long = np.select([ruff, top], [0.050, 0.040], 0.036)
    ear = np.linalg.norm((np.column_stack([x, y, w]) - EAR) / [0.08, 0.10, 0.10], axis=1) < 1
    bare = (y < 0.17) | (x > 0.78) | ear | (out[:, 1] < -0.55) | (x < -0.62) & (w < 0.10)
    # Not on the rump either, which stretches when she lies down.
    bare |= x < -0.38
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
        f = unit(unit(f - o * (f @ o)) + o * (0.0 if want[i] == 1 else rng.uniform(0.03, 0.09)))
        o = unit(o - f * (o @ f))
        lioness.strand(mesh, at[i] - out[i] * 0.004, o, f, long[i] * rng.uniform(0.75, 1.2), long[i] * (rng.uniform(0.5, 0.65) if want[i] == 1 else rng.uniform(0.30, 0.42)))
    # A few soft points on the tail's tuft.
    for i in range(9):
        a, t = 2.4 * i, (5.0, 5.5, 5.9)[i % 3]
        c, along, side, up = curve(t)
        o = unit(side * np.cos(a) + up * np.sin(a))
        lioness.strand(mesh, c + o * np.interp(t, range(len(GIRTH)), GIRTH) * 0.86, o, unit(along - 0.10 * o), 0.085, 0.034)
        mesh.bone[-4:] = ["tail"] * 4


def curve(t):
    """Place, direction and cross axes on the tail's curve; t counts its marks."""
    k, u = min(int(t), len(TAIL) - 2), t - min(int(t), len(TAIL) - 2)
    line = np.vstack([2 * TAIL[0] - TAIL[1], TAIL, 2 * TAIL[-1] - TAIL[-2]])[k : k + 4]
    a, b, c, d = line
    at = 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u**3)
    along = unit(0.5 * ((c - a) + 2 * (2 * a - 5 * b + 4 * c - d) * u + 3 * (3 * b - a - 3 * c + d) * u * u))
    side = unit(v(0, 0, 1) - along * along[2])
    return at, along, side, np.cross(side, along)


def tail_end(mesh, lod):
    """The tail runs on from the scan's in one curve and fills out to a drop-shaped tuft."""
    marks = (np.array([0, 1, 2, 3, 3.7, 4.35, 4.9, 5.5, 6.1, 6.6]), np.array([-1, -0.5, 1.2, 3, 4.4, 5.8]), np.array([-1, 1.2, 5.0]))[lod]
    n = (8, 5, 3)[lod]
    points, normals, tris = [], [], []
    for t in marks:
        c, along, side, up = curve(max(t, 0))
        girth = np.interp(t, range(len(GIRTH)), GIRTH) * (1, 1.08, 1.2)[lod]
        if lod and t < 2:
            girth = 0.044
        if t < 0:
            # The far tiers' tail starts deep inside the rump and leaves it where the scan's does.
            c, girth = (v(-0.525, 0.742, 0), 0.034) if t == -1 else (v(-0.658, 0.655, 0), 0.046)
        slope = (np.interp(t + 0.1, range(len(GIRTH)), GIRTH) - np.interp(t - 0.1, range(len(GIRTH)), GIRTH)) / 0.018
        for i in range(n):
            o = side * np.cos(2 * np.pi * i / n) + up * np.sin(2 * np.pi * i / n)
            points.append(c + o * girth)
            normals.append(unit(o - along * slope * 0.6))
    points.append(TAIL[-1])
    normals.append(curve(6.99)[1])
    for k in range(len(marks)):
        for i in range(n):
            a, b = k * n + i, k * n + (i + 1) % n
            tris += [(a, b, len(points) - 1)] if k == len(marks) - 1 else [(a, b, b + n), (a, b + n, a + n)]
    p = np.array(points)
    way = np.cross(p[tris[0][1]] - p[tris[0][0]], p[tris[0][2]] - p[tris[0][0]]) @ np.array(normals[0])
    mesh.add(points, tris if way > 0 else [t[::-1] for t in tris], "coat", "tail", normals)
    if lod:
        # Its root is sewn to the rump, so a lifted tail never comes off.
        first = len(mesh.v) - len(points)
        mesh.bone[first : first + n] = ["body"] * n


def lids(mesh, scan, names):
    """Closed eyelids shaped to the painted eyes, waiting inside the skull on the jaw joint, which moves nothing else."""
    head = np.flatnonzero((scan.points[:, 0] > 0.70) & (scan.points[:, 1] > 0.85) & (scan.points[:, 2] > 0))
    xy, depth, _ = lioness.project(CAMERA, standing(scan.points[head], scan.indices[head], scan.weights[head], names))
    for s in (1, -1):
        points, normals = [], []
        for row in range(4):
            for col in range(5):
                u = col / 4 * 2 - 1
                belly = np.sqrt(max(0.0, 1 - u * u))
                # Up over the painted upper lash line: only the lower one is left to see.
                top, low = 262 + 9 * u - 37 * belly, 270 + 13 * u + 23 * belly + 2
                y = (top, 0.4 * top + 0.6 * low, low - 13 * belly, low)[row]
                miss = np.hypot(xy[:, 0] - (870 + 39 * u), xy[:, 1] - y)
                near = np.argsort(miss)[:60]
                near = near[depth[near] < depth[near].min() + 0.02][:6]
                p, n = scan.points[head[near]].mean(0), unit(scan.normals[head[near]].mean(0))
                if s < 0:
                    row_ = scan.tree.query(p * [1, 1, -1], k=6)[1]
                    p, n = scan.points[row_].mean(0), unit(scan.normals[row_].mean(0))
                points.append(p + n * 0.005 - [LID_DEPTH, 0, 0])
                normals.append(n)
        p = np.array(points)
        tris, shades = [], []
        for row in range(3):
            for col in range(4):
                a = 5 * row + col
                for t in ((a, a + 1, a + 6), (a, a + 6, a + 5)):
                    if np.linalg.norm(np.cross(p[t[1]] - p[t[0]], p[t[2]] - p[t[0]])) < 2e-6:
                        continue
                    tris.append(t if np.cross(p[t[1]] - p[t[0]], p[t[2]] - p[t[0]]) @ normals[a] > 0 else t[::-1])
                    shades.append([lioness.tone(4, (0.6, 0.88, 0.8, 0.0)[i // 5]) for i in tris[-1]])
        mesh.add(points, tris, "peg", "jaw", normals, shades)
        print("lid", p.mean(0).round(3), len(tris))


# --------------------------------------------------------------------------- assembly


def reduced(scan, lod):
    """The body in this tier's triangles. The middle tier's few corners fall by luck: the cut that keeps the scan's shape best is taken."""
    if lod == 2:
        return far_body()
    if not lod:
        return lion.reduce(scan.points, scan.faces, BODY[0], FOCUS)
    middle = lion.reduce(scan.far, scan.faces, 6000, FOCUS)
    best = None
    for face in (1.0, 1.3, 1.6, 1.9):
        for paw in (1.0, 1.25, 1.5, 1.8, 2.2, 2.6):
            points, faces = lion.reduce(*middle, BODY[lod], [((0.84, 0.96, 0), 0.22, face)] + [((EAR[0], EAR[1], s * EAR[2]), 0.11, face * 1.5) for s in (-1, 1)] + [((x + 0.08, 0.06, z), 0.15, paw) for x, z in PAWS.values()])
            corner = points[faces]
            area = np.linalg.norm(np.cross(corner[:, 1] - corner[:, 0], corner[:, 2] - corner[:, 0]), axis=1)
            rng = np.random.default_rng(3)
            skin = (corner[rng.choice(len(faces), 9000, p=area / area.sum())] * rng.dirichlet((1, 1, 1), 9000)[..., None]).sum(1)
            miss = np.abs(np.ptp(points, 0) - np.ptp(scan.far, 0)).sum() * 3 + 6 * cKDTree(skin).query(scan.far[::60])[0].mean()
            # Whole paws matter most at the game's distance.
            for x, z in PAWS.values():
                sole = lambda q: q[(np.hypot(q[:, 0] - x, q[:, 2] - z) < 0.22) & (q[:, 1] < 0.13)]
                miss += 1.2 * np.abs(np.ptp(sole(skin), 0) - np.ptp(sole(scan.far), 0))[[0, 2]].sum() if len(sole(skin)) else 1
                for low in (0.12, 0.19, 0.26, 0.33):
                    slab = lambda q: q[(np.abs(q[:, 1] - low - 0.035) < 0.035) & (q[:, 2] * z > 0.004) & (np.abs(q[:, 0] - x) < 0.32) & (q[:, 0] > -0.8)]
                    miss += 0.8 * np.abs(np.ptp(slab(skin), 0) - np.ptp(slab(scan.far), 0))[[0, 2]].sum() if len(slab(skin)) > 5 else 1
            # Neither a pinched-off shank nor a head that has shrunk away from its ears.
            x, y, _ = scan.far.T
            for part in ((x < -0.35) & (y < 0.42), (x > 0.2) & (y < 0.42), (x > 0.60) & (y > 0.80)):
                gap = cKDTree(skin).query(scan.far[part][::25])[0]
                miss += 6 * gap.mean() + 3 * np.quantile(gap, 0.98)
            if best is None or miss < best[0]:
                best = miss, points, faces
                print("lod", lod, "face", face, "paw", paw, "miss", round(miss, 3))
    # This tier wears the modelled tail alone: the scan's is drawn up into the rump.
    points, faces = best[1:]
    drawn = scan.tailed[cKDTree(scan.far).query(points)[1]]
    if drawn.any():
        points[drawn] = v(-0.585, 0.73, 0)
        faces = np.where(drawn[faces], np.flatnonzero(drawn)[0], faces)
    return points, faces[(faces != np.roll(faces, 1, 1)).all(1)]


def far_body():
    """The farthest tier's trunk and legs, corner by corner on the scan's measures: a reduction this deep loses paws and rump."""
    points, faces = [], []

    def face(centre, *corners):
        for k in range(1, len(corners) - 1):
            tri = [corners[0], corners[k], corners[k + 1]]
            a, b, c = (points[i] for i in tri)
            faces.append(tri if np.cross(b - a, c - a) @ ((a + b + c) / 3 - centre) > 0 else tri[::-1])

    def ring(*corners):
        points.extend(np.array(c, float) for c in corners)
        return list(range(len(points) - len(corners), len(points)))

    def sleeve(one, two):
        centre = np.mean([points[i] for i in one + two], 0)
        for i, j in zip(range(len(one)), [*range(1, len(one)), 0]):
            face(centre, one[i], one[j], two[j], two[i])

    # Back, upper and lower flank and groin of each ring. Between the first two and the next two hang the legs: their upper
    # rings are the trunk's own corners, so haunch and shoulder run down into them without an edge.
    rows = [((-0.45, 0.930), (-0.46, 0.845, 0.200), (-0.485, 0.650, 0.214), (-0.40, 0.535, 0.100)), ((-0.17, 0.914), (-0.16, 0.800, 0.150), (-0.18, 0.605, 0.168), (-0.20, 0.510, 0.095)),
            ((0.27, 1.000), (0.26, 0.860, 0.232), (0.255, 0.600, 0.248), (0.27, 0.460, 0.110)), ((0.48, 1.060), (0.49, 0.890, 0.215), (0.505, 0.620, 0.248), (0.50, 0.470, 0.110))]
    rings = [ring((*top, 0), up, low, groin, (*groin[:2], -groin[2]), (*low[:2], -low[2]), (*up[:2], -up[2])) for top, up, low, groin in rows]
    for k, (one, two) in enumerate(zip(rings, rings[1:])):
        centre = np.mean([points[i] for i in one + two], 0)
        for i, j in ((0, 1), (1, 2), (2, 3), (3, 4), (4, 5), (5, 6), (6, 0)):
            if k == 1 or (i, j) not in ((2, 3), (4, 5)):
                face(centre, one[i], one[j], two[j], two[i])
    # The neck ends inside the head.
    last, neck = rings[-1], ring((0.645, 1.070, 0), (0.655, 0.930, 0.135), (0.590, 0.700, 0.150), (0.603, 0.570, 0), (0.590, 0.700, -0.150), (0.655, 0.930, -0.135))
    centre = np.mean([points[i] for i in last + neck], 0)
    for i, j, m, n in ((0, 1, 1, 0), (1, 2, 2, 1), (2, 3, 3, 2), (4, 5, 4, 3), (5, 6, 5, 4), (6, 0, 0, 5)):
        face(centre, last[i], last[j], neck[m], neck[n])
    face(centre, last[3], last[4], neck[3])
    (rump,), (throat,) = ring((-0.610, 0.720, 0)), ring((0.680, 0.850, 0))
    for i in range(7):
        face(v(-0.3, 0.72, 0), rings[0][i], rings[0][i - 1], rump)
    for i in range(1, 5):
        face(v(0.4, 0.75, 0), neck[i], neck[i + 1], throat)
    # Each leg: its place on the trunk, then height, rear and front, inner and outer side of its rings, then heel, toes and the paw's width.
    fore = [(0.40, 0.255, 0.515, 0.122, 0.283), (0.17, 0.335, 0.550, 0.122, 0.268)]
    legs = [(1, rings[2:], fore, (0.412, 0.665, 0.120, 0.350)), (-1, rings[2:], fore, (0.412, 0.665, 0.120, 0.350)),
            (1, rings[:2], [(0.38, -0.580, -0.335, 0.118, 0.224), (0.14, -0.660, -0.460, 0.118, 0.242)], (-0.590, -0.335, 0.114, 0.318)),
            (-1, rings[:2], [(0.38, -0.625, -0.365, 0.118, 0.234), (0.14, -0.745, -0.575, 0.118, 0.226)], (-0.675, -0.462, 0.116, 0.304))]
    for s, (one, two), rows, (heel, toe, inner, outer) in legs:
        groin, low = (3, 2) if s > 0 else (4, 5)
        rings = [[one[groin], two[groin], two[low], one[low]]]
        rings += [ring((back, y, s * a), (front, y, s * a), (front, y, s * b), (back, y, s * b)) for y, back, front, a, b in rows]
        for top, under in zip(rings, rings[1:]):
            sleeve(top, under)
        tip, slim = (0.026, 0) if toe > 0 else (0.020, 0.050)
        knuckles = ring((toe - 0.035, 0.060 + tip, s * inner), (toe - 0.035, 0.060 + tip, s * outer))
        toes = ring((toe - 0.6 * slim, tip, s * (inner + slim)), (toe - 0.6 * slim, tip, s * (outer - slim)))
        # The heel is one corner under the paw and the toes' tips stand a finger's breadth off the ground: a broad flat sole
        # would drag its corners along the ground when she falls.
        heels = ring((heel, 0.2 * slim, s * (0.6 * inner + 0.4 * outer)))
        ankle, centre = rings[-1], v((heel + toe) / 2, 0.06, s * (inner + outer) / 2)
        face(centre, ankle[1], ankle[2], knuckles[1], knuckles[0])
        face(centre, knuckles[0], knuckles[1], toes[1], toes[0])
        face(centre, ankle[3], ankle[0], *heels)
        face(centre, knuckles[0], toes[0], heels[0], ankle[0], ankle[1])
        face(centre, knuckles[1], toes[1], heels[-1], ankle[3], ankle[2])
        face(centre, *toes, *heels[::-1])
    return np.array(points), np.array(faces)


def far_ears(mesh):
    """The farthest tier's ears: closed wedges that grow out of the skull, cup in front and fur behind."""
    for s in (-1, 1):
        points = np.array([(x, y, s * z) for x, y, z in ((0.735, 1.085, 0.110), (0.695, 1.010, 0.195), (0.600, 1.030, 0.130), (0.665, 1.155, 0.180), (0.652, 1.112, 0.246))])
        tris = [(0, 3, 4), (0, 4, 1), (0, 3, 2), (3, 4, 2), (4, 1, 2)]
        centre = points.mean(0)
        tris = [t if np.cross(points[t[1]] - points[t[0]], points[t[2]] - points[t[0]]) @ (points[list(t)].mean(0) - centre) > 0 else t[::-1] for t in tris]
        # Cup and back have corners of their own: a sharp rim between them.
        for part in (tris[:2], tris[2:]):
            used, own = np.unique(part, return_inverse=True)
            own = own.reshape(-1, 3)
            mesh.add(points[used], own, "coat", "head", lion.facets(points[used], own))


def far_head(mesh):
    """The farthest tier's head: a dozen corners chosen on the scan, the same on both sides, where a reduction leaves a box."""
    line = [(0.690, 1.128), (0.845, 1.074), (0.985, 0.935), (0.925, 0.755), (0.700, 0.775), (0.560, 0.950)]
    side = [(0.700, 1.095, 0.195), (0.835, 1.015, 0.138), (0.705, 0.880, 0.208), (0.735, 0.795, 0.140), (0.935, 0.860, 0.090)]
    points = np.array([(x, y, 0) for x, y in line] + side + [(x, y, -z) for x, y, z in side])
    crown, brow, nose, chin, throat, nape, temple, eye, cheek, jaw, lip = range(11)
    half = [(crown, temple, eye), (crown, eye, brow), (brow, eye, nose), (temple, cheek, eye), (eye, cheek, lip), (eye, lip, nose), (nose, lip, chin), (lip, jaw, chin), (lip, cheek, jaw), (chin, jaw, throat), (jaw, nape, throat), (crown, nape, temple), (temple, nape, cheek), (cheek, nape, jaw)]
    tris = half + [tuple(i + 5 if i > nape else i for i in t) for t in half]
    centre = v(0.76, 0.94, 0)
    tris = [t if np.cross(points[t[1]] - points[t[0]], points[t[2]] - points[t[0]]) @ (points[list(t)].mean(0) - centre) > 0 else t[::-1] for t in tris]
    mesh.add(points, tris, "face", "head", lion.facets(points, np.array(tris)))


def build(scan, lod, beds, names):
    mesh = lion.Mesh()
    points, faces = reduced(scan, lod)
    faces = lion.outward(points, faces)[1]
    normals = lion.facets(points, faces)
    if lod < 2:
        # The sculpt's finer normals, except in folds where the nearest one belongs to the other side.
        fine = scan.normals[scan.tree.query(points)[1]]
        normals = np.where(((fine * normals).sum(1) > 0.35)[:, None], fine, normals)
    c = points[faces].mean(1)
    skin = (c[:, 0] > 0.66) & (c[:, 1] > 0.76) | (np.linalg.norm((np.column_stack([c[:, 0], c[:, 1], np.abs(c[:, 2])]) - EAR) / [0.08, 0.10, 0.10], axis=1) < 1)
    if lod == 2:
        skin[:] = False
        far_head(mesh)
    for rows, name in ((~skin, "coat"), (skin, "face"))[: 1 if lod == 2 else 2]:
        used, tris = np.unique(faces[rows], return_inverse=True)
        mesh.add(points[used], tris.reshape(-1, 3), name, "body", normals[used])
    tail_end(mesh, lod)
    if lod == 2:
        far_ears(mesh)
    skinned = len(mesh.v)
    if not lod:
        claws(mesh, scan, beds)
        whiskers(mesh, scan)
        lids(mesh, scan, names)
        before = len(mesh.f)
        tufts(mesh)
        print("tufts", len(mesh.f) - before)
    print("lod", lod, "triangles", len(mesh.f))
    return mesh, skinned


def weights(scan, mesh, names, rest, count):
    points, mats = np.array(mesh.v), np.array(mesh.mat)
    # Long chest hair catches light where the bare skin under it would face the ground.
    x, y, z = points.T
    hair = smooth(0.34, 0.46, x) * smooth(0.93, 0.86, y) * smooth(0.84, 0.78, x) * smooth(0.44, 0.54, y) * smooth(0.24, 0.12, np.abs(z)) * np.isin(mats, ("coat", "face", "strand"))
    toward = unit(np.column_stack([0 * x + 0.74, 0 * x + 0.66, 2.0 * z]))
    down = throat(points)
    # Muzzle and chin are pale fur too: they lean a little to the light.
    chin = 0.45 * smooth(0.82, 0.88, x) * smooth(0.93, 0.86, y) * np.isin(mats, ("coat", "face")) * (count > 1000)
    mesh.n = list(unit(np.array(mesh.n) * (1 - chin)[:, None] + unit(v(0.7, 0.72, 0)) * chin[:, None]))
    hair = np.maximum(hair, down * np.isin(mats, ("coat", "face"))) * smooth(-0.35 - 0.5 * down, 0.10 - 0.3 * down, (np.array(mesh.n) * toward).sum(1))
    mesh.n = list(unit(np.array(mesh.n) * (1 - 0.9 * hair)[:, None] + toward * 0.9 * hair[:, None]))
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
        # The instep stays on the paw, or a leaning shank would push it up into a ridge.
        instep = smooth(0.02, 0.09, x - paw[0]) * smooth(0.25, 0.17, y)
        pad, shank = np.maximum.reduce([smooth(0.17, -0.03, rise), smooth(0.15, 0.08, y), instep]), smooth(0.50, 0.25, y)
        on = np.flatnonzero((x < -0.2) & (z * s > 0.04) & (y < 0.56) & (table[:, names.index("tail")] < 0.4))
        # Below the thigh nothing hangs on the hips any more.
        limb = table[np.ix_(on, leg)].sum(1)
        free = smooth(0.50, 0.34, y[on])
        table[on] *= (1 - free)[:, None]
        limb = limb * (1 - free) + free
        table[np.ix_(on, leg)] = np.column_stack([1 - shank, shank * (1 - pad), shank * pad])[on] * limb[:, None]
    # The neck bends over its whole length.
    trunk = [names.index(n) for n in ("body", "neck", "head")]
    line = x + 0.25 * (y - 1.0)
    nod, lie = smooth(0.40, 0.62, line), smooth(0.52, 0.14, line)
    on = np.flatnonzero((x > 0.10) & (x < 0.66) & (y > 0.76))
    much = (smooth(0.76, 0.88, y) * smooth(0.10, 0.16, x) * smooth(0.66, 0.60, x))[on, None]
    own = table[np.ix_(on, trunk)]
    table[np.ix_(on, trunk)] = own * (1 - much) + much * own.sum(1, keepdims=True) * np.column_stack([lie, 1 - lie - nod, nod]).clip(0)[on] / np.column_stack([lie, 1 - lie - nod, nod]).clip(0).sum(1)[on, None]
    # Haunch, knee and shoulder give way gradually.
    links = f[(f < count).all(1)]
    links = np.concatenate([links[:, [0, 1]], links[:, [1, 2]], links[:, [2, 0]]])
    links = coo_matrix((np.ones(2 * len(links)), (links.ravel("F"), links[:, ::-1].ravel("F"))), shape=(count, count)).tocsr()
    links.data[:] = 1
    tail = table[:, names.index("tail")] > 0.05
    shoulder = smooth(0.08, 0.16, x) * smooth(0.62, 0.52, x) * smooth(0.40, 0.48, y) * smooth(0.86, 0.74, y)
    shoulder = np.maximum(shoulder, throat(points[:count])) * ~tail
    much = (np.maximum(smooth(-0.08, -0.16, x) * smooth(0.27, 0.34, y) * smooth(0.82, 0.70, y), shoulder) * ~tail)[:, None]
    for i in range(50 if count > 1000 else 1):
        mean = links @ table / np.maximum(np.asarray(links.sum(1)), 1)
        mean[~tail, names.index("tail")] = 0
        table += 0.6 * (much if i < 6 else shoulder[:, None] * 1.4) * (mean - table)
        table /= table.sum(1, keepdims=True)
    # The rear of the forearm and the skin above it hand over from ribs to upper arm to forearm in one long curve: a leg that
    # swings back bends round its elbow instead of standing out behind the flank with a square corner and a flat top.
    rows = (0.26, 0.30, 0.34, 0.38, 0.42, 0.46, 0.50, 0.54)
    ribs, fore = np.interp(y, rows, (0, 0.02, 0.07, 0.15, 0.26, 0.36, 0.42, 0.43)), np.interp(y, rows, (0.94, 0.90, 0.81, 0.68, 0.52, 0.36, 0.23, 0.15))
    rear = smooth(0.40, 0.27, x) * smooth(0.12, 0.17, x) * smooth(0.24, 0.31, y) * smooth(0.64, 0.54, y)
    for side, s in (("L", -1), ("R", 1)):
        on = np.flatnonzero((rear > 0) & (z * s > 0.10))
        goal = np.zeros((len(on), len(names)))
        goal[:, [names.index(n) for n in ("body", "legF" + side, "foreArm" + side)]] = np.column_stack([ribs, 1 - ribs - fore, fore])[on]
        table[on] += (goal - table[on]) * rear[on, None]
    if count > 1000:
        # The armpit above it follows without a step.
        pit = (smooth(0.06, 0.13, x) * smooth(0.36, 0.27, x) * smooth(0.42, 0.49, y) * smooth(0.76, 0.64, y) * (np.abs(z) > 0.06))[:, None]
        for _ in range(12):
            table += 0.6 * pit * (links @ table / np.maximum(np.asarray(links.sum(1)), 1) - table)
    # Coat and face are two pieces: where they meet, both hang on the same bones.
    twins = cKDTree(points[:count]).query_pairs(1e-5, output_type="ndarray")
    if len(twins):
        a, b = twins.T
        both = (table[a] + table[b]) / 2
        table[a], table[b] = both, both
    # Her mouth stays closed: the chin goes with the head, and the jaw joint is free for the eyelids.
    table[:, names.index("head")] += table[:, names.index("jaw")]
    table[:, names.index("jaw")] = 0
    # The face is one piece: a stray share of the neck would shift the picture under one corner of an eye.
    face = (points[:count, 0] > 0.72) & (points[:count, 1] > 0.86)
    face |= np.array(mesh.bone[:count]) == "head"
    table[face] = np.eye(len(names))[names.index("head")]
    end = (np.array(mesh.bone[:count]) == "tail") | scan.hangs[near] & (np.linalg.norm(scan.points[near] - points[:count], axis=1) < 0.03)
    table[end] = np.eye(len(names))[names.index("tail")]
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
        index[tuft[np.array(mesh.bone)[tuft] == "tail"]] = names.index("tail")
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
        # Her few-sided face lies beside the fine one: eyes, nose and mouth are looked up by their direction from inside the skull.
        middle, few = v(0.70, 0.95, 0), size < 300
        head, mine = (np.flatnonzero((q[:, 0] > low) & (q[:, 1] > 0.79) & (ear_at(q) > 1)) for q, low in ((source["p"], 0.71), (p, 0.74)))
        near = cKDTree(unit(source["p"][head] - middle)).query(unit(p[mine] - middle), k=(3, 9)[few])[1]
        way = source["c"][head][near].mean(1)
        # The eyes keep their dark lids and pupils through the smaller maps.
        eye = smooth(1.2, 0.8, np.linalg.norm(p[mine] * [1, 1, 0] + np.abs(p[mine]) * [0, 0, 1] - EYE, axis=1) / EYE_REACH)
        way = (way + 0.45 * eye[:, None] * (way - 0.52)).clip(0.03, 1)
        c[mine] += (way - c[mine]) * smooth(0.74, 0.77, p[mine, 0])[:, None]
        if few:
            # A whole ear in the cup's colour would be a dark patch: most of it is the gold of its rim.
            mix(c, grade(GOLD[None] * 1.05), 0.65 * (ear_at(p) < 1.15))
            # Her pale paws show at any distance.
            mix(c, v(1.0, 0.80, 0.58), 0.92 * smooth(0.17, 0.09, p[:, 1]))
    image = np.zeros((size, size, 3))
    image[used] = c
    # Fine strands, crisp enough to survive the half-size map.
    if size == SIZE[0]:
        blur = [np.stack([gaussian_filter(layer, 1.6) for layer in np.moveaxis(field, -1, 0)], -1) for field in (image, np.repeat(used[..., None], 3, -1).astype(float))]
        crisp = (p[:, 0] < 0.70) | (p[:, 1] < 0.76)
        image[used] = (c + 0.60 * crisp[:, None] * (c - (blur[0] / np.maximum(blur[1], 1e-3))[used])).clip(0, 1)
    image = image[tuple(distance_transform_edt(~used, return_distances=False, return_indices=True))]
    strip = lioness.panels(size)
    # The eyelids' own swatch, in the place of the infected one's red eye.
    # And her nails are a warm glossy brown.
    claw = slice(size * 3 // 8, size // 2)
    t = np.clip((np.arange(size // 8)[:, None] / size * 8 - 0.1) / 0.8, 0, 1)
    strip[: max(1, round(len(strip) * 0.2)), claw] = v(0.21, 0.090, 0.058) + (v(0.72, 0.42, 0.27) - v(0.21, 0.090, 0.058)) * t**1.5
    lid = np.array([[np.interp(k, (0, 0.45, 1), (dark, brown, gold)) for dark, brown, gold in ((0.16, 0.72, 1.0), (0.07, 0.43, 0.70), (0.04, 0.19, 0.37))] for k in t[:, 0]])
    strip[: max(1, round(len(strip) * 0.2)), size // 2 : size * 5 // 8] = lid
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
    toes(scan, beds)
    source = None
    for lod in range(3):
        size = SIZE[lod]
        mesh, count = build(scan, lod, beds, names)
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
