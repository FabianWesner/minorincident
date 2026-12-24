"""Paint and fur of the zoo monkeys, on the scanned body they already have.

The target picture of each monkey was drawn over a render of this very mesh. `paint/view.npz` keeps the pose and camera
of that render, so the picture can be laid back onto the body: `paint/before.webp` (the render) against the old albedo
gives the light, and the picture divided by it the coat, skin and face. What the camera did not see comes from the other
side of the body, and the rest is the old albedo in the picture's colours with strands combed along the limbs.
Called by surface_transfer.py (`paint`) for each tier; the far ones take their colours from the near one.
"""

import importlib.util
from pathlib import Path
import sys

import numpy as np
from numba import njit
import xatlas
from PIL import Image
from scipy.ndimage import binary_erosion, distance_transform_edt, gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[3]


def shared():
    """Unwrapping, rasteriser and noise of the gorilla."""
    sys.path.insert(0, str(ROOT / "assets/skin.inf.gorilla"))
    spec = importlib.util.spec_from_file_location("gorilla_sculpt", ROOT / "assets/skin.inf.gorilla/sculpt.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module  # numba looks its compiled functions up by module name
    spec.loader.exec_module(module)
    return module


kit = shared()
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
smooth = kit.smooth


def unwrap(points, faces, gain, size):
    """Few, large charts; each kind of surface at its own scale."""
    kinds, code = np.unique(gain, return_inverse=True)
    used, split = np.unique(faces * len(kinds) + code.reshape(-1, 1), return_inverse=True)
    original, of = used // len(kinds), used % len(kinds)
    spread = points[original] * kinds[of][:, None] + of[:, None] * [20.0, 0, 0]
    at = xatlas.Atlas()
    at.add_mesh(spread.astype(np.float32), split.reshape(faces.shape).astype(np.uint32))
    charts, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    charts.max_iterations, charts.max_cost, charts.normal_deviation_weight = 4, 40, 0.6
    charts.normal_seam_weight, charts.straightness_weight = 1, 2
    pack.resolution, pack.padding, pack.bruteForce = size, 4 if size > 1000 else 2, True
    at.generate(charts, pack)
    mapping, indices, uv = at[0]
    drawn = uv[indices] * size
    a, b = drawn[:, 1] - drawn[:, 0], drawn[:, 2] - drawn[:, 0]
    print("atlas ", at.width, at.height, "charts", at.chart_count, "filled", round(float(np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]).sum() / 2 / size**2), 2))
    return original[mapping.astype(int)], indices.astype(int), uv


def tail(lod, infected):
    """The curled tail as rings about a Catmull-Rom curve: (points, points of the drawn body in the picture, faces)."""
    knots = np.array([(-0.47, 0.874), (-0.894, 0.937), (-1.368, 1.252), (-1.618, 1.681), (-1.632, 2.067), (-1.397, 2.362),
                      (-1.021, 2.399), (-0.831, 2.217), (-0.908, 2.006), (-0.96, 1.97)]) * 0.43
    knots = np.c_[-0.24 + 0.71 * (knots[:, 0] + 0.24), 0.41 + 0.56 * (knots[:, 1] - 0.41), np.zeros(len(knots))]
    tier = 2 if lod and infected else lod
    steps, n = (3, 2, 1)[tier], (8, 5, 4)[tier]
    line = []
    for a, b, c, d in zip([knots[0], *knots], knots, knots[1:], [*knots[2:], knots[-1]]):
        for t in np.arange(steps) / steps:
            line.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * (b - c) + d - a) * t**3))
    line = np.array([*line, knots[-1]])
    gone = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    ends = 0.43 * 0.086
    if tier == 0:
        # The last rings close the end like half a ball.
        stop = gone[-1] - ends * np.array([1.5, 0.75, 0.2, 0])
        stop = np.r_[np.linspace(0, stop[0], len(line) - 3), stop[1:]]
        line, gone = np.stack([np.interp(stop, gone, line[:, k]) for k in range(3)], 1), stop
    t = gone / gone[-1]
    left = np.clip((gone[-1] - gone) / (1.25 * ends), 0, 1)
    round_off = np.sqrt(1 - (1 - left) ** 2)
    drawn = 0.43 * (0.109 - 0.046 * t) * round_off
    full = 0.43 * (0.122 - 0.036 * t) * round_off
    ahead = unit(line[np.minimum(np.arange(len(line)) + 1, len(line) - 1)] - line[np.maximum(np.arange(len(line)) - 1, 0)])
    side = np.c_[ahead[:, 1], -ahead[:, 0], np.zeros(len(line))]
    turn = np.arange(n) * 2 * np.pi / n
    ring = side[:, None] * np.cos(turn)[None, :, None] + np.array([0, 0, 1.0]) * np.sin(turn)[None, :, None]
    faces = []
    for r in range(len(line) - 1):
        for i in range(n):
            a, b = r * n + i, r * n + (i + 1) % n
            faces += [(a, a + n, b + n), (b + n, b, a)] if r < len(line) - 2 else [(a, (r + 1) * n, b)]
    shape = lambda line, radius: (line[:, None] + ring * radius[:, None, None]).reshape(-1, 3)
    # Carried high behind the shoulders.
    high = line.copy()
    high[:, 1] += 0.34 * np.maximum(0, line[:, 1] - line[0, 1])
    return shape(high, full), shape(line, drawn), np.array(faces), np.repeat(ahead, n, 0)


def ease_shoulders(points, faces, lod):
    """Ease the abrupt bend from the A-pose onto grounded knuckles along connected edges, face and wrists left alone."""
    from scipy.sparse import csr_matrix

    pairs = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    graph = csr_matrix((np.ones(2 * len(pairs)), (np.r_[pairs[:, 0], pairs[:, 1]], np.r_[pairs[:, 1], pairs[:, 0]])), shape=(len(points),) * 2)
    graph.data[:] = 1
    degree = np.maximum(1, np.asarray(graph.sum(1)))
    for _ in range((9, 3, 1)[lod]):
        weight = (1 - np.abs(points[:, 1] - 0.68) / 0.19) * np.clip((np.abs(points[:, 2]) - 0.12) / 0.065, 0, 1)
        weight[(points[:, 0] < -0.18) | (points[:, 0] > 0.13)] = 0
        points = points + 0.68 * np.maximum(0, weight)[:, None] * (graph @ points / degree - points)
    return points, graph / degree


def shoulders(points, rest):
    """1 about the shoulder joints and the chest beside them, where the skin folds when an arm reaches."""
    beside = np.linalg.norm(points * [1, 1, 0] + np.abs(points) * [0, 0, 1] - rest["armR"], axis=1)
    chest = (points[:, 0] > -0.02) & (points[:, 0] < 0.3) & (points[:, 1] > 0.5) & (points[:, 1] < 0.73)
    return np.maximum(smooth(0.24, 0.18, beside), chest * smooth(0.04, 0.07, np.abs(points[:, 2])))


def lay_down(points, faces, average, s, names, rest):
    """Press the scan's broad leaf-shaped tufts into the coat: they read as flat shards. The locks bring the outline back."""
    owner = s["indices"][np.arange(len(points)), s["weights"].argmax(1)]
    head = (owner == names.index("head")) & (points[:, 0] < rest["head"][0] + 0.1)
    trunk = np.isin(np.array(names)[owner], ["torso", "armL", "armR"]) | (points[:, 1] < 0.73) & (np.abs(points[:, 2]) > 0.1)
    ease = np.where(head, 0.45, 0) + np.where(trunk, 0.7 * shoulders(points, rest), 0)
    # The scan's crown ends in one stiff cone; the crown locks stand there instead.
    ease = np.where(head & (points[:, 1] > 1.0), 0.75, ease)
    ears = head & (np.abs(points[:, 2]) > 0.13) & (points[:, 1] > 0.74)
    ease[ears] = 0
    ease = np.minimum(ease, 0.75)
    for _ in range(3):
        points = points + ease[:, None] * (np.asarray(average @ points) - points)
    return points


def combed(points, normal, owner, names, rest, average):
    """The way the coat lies: down the limbs, back over the trunk, away from the face."""
    flow = np.tile([-0.75, -0.45, 0.0], (len(points), 1))
    flow[:, 2] = 0.5 * np.sign(points[:, 2]) * np.minimum(1, np.abs(points[:, 2]) / 0.1)
    for side in "LR":
        for a, b in (("arm", "foreArm"), ("foreArm", "hand"), ("leg", "shin"), ("shin", "foot")):
            flow[owner == names.index(a + side)] = unit(rest[b + side] - rest[a + side])
    head = owner == names.index("head")
    flow[head] = unit(points[head] - (rest["head"] + [0.16, 0.12, 0])) + [-0.5, -0.35, 0]
    for _ in range(10):
        flow = unit(flow - normal * (flow * normal).sum(1, keepdims=True))
        flow = 0.4 * flow + 0.6 * np.asarray(average @ flow)
    return unit(flow - normal * (flow * normal).sum(1, keepdims=True))


@njit
def near(xy, depth, faces, w, h):
    """Depth of the front surface per pixel."""
    out = np.full((h, w), 1e9)
    for f in faces:
        a, b, c = xy[f[0]], xy[f[1]], xy[f[2]]
        det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(det) < 1e-12:
            continue
        for y in range(max(0, int(min(a[1], b[1], c[1]))), min(h - 1, int(max(a[1], b[1], c[1])) + 1) + 1):
            for x in range(max(0, int(min(a[0], b[0], c[0]))), min(w - 1, int(max(a[0], b[0], c[0])) + 1) + 1):
                s = ((x + 0.5 - a[0]) * (c[1] - a[1]) - (y + 0.5 - a[1]) * (c[0] - a[0])) / det
                t = ((b[0] - a[0]) * (y + 0.5 - a[1]) - (b[1] - a[1]) * (x + 0.5 - a[0])) / det
                if s >= -0.001 and t >= -0.001 and s + t <= 1.001:
                    d = (1 - s - t) * depth[f[0]] + s * depth[f[1]] + t * depth[f[2]]
                    if d < out[y, x]:
                        out[y, x] = d
    return out


class View:
    """The camera of the target picture and the pose the monkey held for it."""

    def __init__(self, folder):
        data = np.load(folder / "view.npz")
        self.bind, self.posed, self.view, self.proj = (data[k] for k in ("bind", "posed", "view", "proj"))
        self.back, self.dx, self.dy, self.zoom, self.yaw = data["shift"]
        self.centre = self.posed.mean(0)
        self.picture = np.asarray(Image.open(folder / "target.webp").convert("RGB")) / 255.0
        self.h, self.w = self.picture.shape[:2]
        self.render = np.asarray(Image.open(folder / "before.webp").convert("RGB").resize((self.w, self.h), Image.BICUBIC)) / 255.0
        self.tree = cKDTree(self.bind)

    def pose(self, points):
        far, at = self.tree.query(points)
        print("pose lookup, worst mm:", 1000 * far.max())
        return self.posed[at]

    def turned(self, p):
        c, s = np.cos(self.yaw), np.sin(self.yaw)
        return p @ np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])

    def pixels(self, posed):
        v = (np.c_[self.turned(posed - self.centre) + self.centre, np.ones(len(posed))] @ self.view)[:, :3]
        v[:, 2] += self.back
        c = np.c_[v, np.ones(len(v))] @ self.proj
        return np.c_[(c[:, 0] / c[:, 3] * self.zoom * 0.5 + 0.5 + self.dx) * self.w, (0.5 - c[:, 1] / c[:, 3] * self.zoom * 0.5 + self.dy) * self.h], -v[:, 2], v

    def recover(self, posed, faces, uv, old):
        """Picture without its light, where it is safe to read, and how squarely each point faced the camera."""
        xy, depth, _ = self.pixels(posed)
        self.front = near(xy, depth, faces, self.w, self.h)
        seen = self.front < 1e8
        # The old albedo as the camera saw it.
        albedo = np.zeros_like(self.picture)
        h, w = old.shape[:2]
        scale = 2
        for tri, corner in zip(faces, uv):
            a, b, c = xy[tri]
            x0, y0 = np.maximum(0, np.floor(np.min([a, b, c], 0)).astype(int))
            x1, y1 = np.minimum([self.w, self.h], np.ceil(np.max([a, b, c], 0)).astype(int) + 1)
            det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
            if x1 <= x0 or y1 <= y0 or abs(det) < 1e-9:
                continue
            yy, xx = np.mgrid[y0:y1, x0:x1]
            s = ((xx + 0.5 - a[0]) * (c[1] - a[1]) - (yy + 0.5 - a[1]) * (c[0] - a[0])) / det
            t = ((b[0] - a[0]) * (yy + 0.5 - a[1]) - (b[1] - a[1]) * (xx + 0.5 - a[0])) / det
            z = (1 - s - t) * depth[tri[0]] + s * depth[tri[1]] + t * depth[tri[2]]
            ok = (s >= -0.001) & (t >= -0.001) & (s + t <= 1.001) & (z < self.front[y0:y1, x0:x1] + 1e-4)
            at = (1 - s - t)[ok][:, None] * corner[0] + s[ok][:, None] * corner[1] + t[ok][:, None] * corner[2]
            albedo[yy[ok], xx[ok]] = old[np.clip(((1 - at[:, 1]) * h).astype(int), 0, h - 1), np.clip((at[:, 0] * w).astype(int), 0, w - 1)]
        blur = lambda image, mask: np.stack([gaussian_filter(image[..., c] * mask, 9) for c in range(3)], 2) / np.maximum(gaussian_filter(mask * 1.0, 9), 1e-3)[..., None]
        # Glowing eyes say nothing about the light on the face.
        glow = seen & (self.render[..., 0] > 0.9) & (self.render[..., 1] < 0.45)
        plain = seen & ~(gaussian_filter(glow * 1.0, 6) > 0.02)
        # Mostly its brightness: its colour, divided out in full, turns warm skin green.
        lit, bare = blur(self.render, plain), np.maximum(blur(albedo, plain), 0.03)
        level = (lit @ [0.3, 0.6, 0.1] / (bare @ [0.3, 0.6, 0.1]))[..., None]
        light = np.clip(level**0.8 * (lit / bare / level) ** 0.35, 0.6, 1.8)
        self.clean = np.clip(self.picture / light, 0, 1)
        jump = np.maximum.reduce([np.abs(self.front - np.roll(self.front, s, a)) for a in (0, 1) for s in (1, -1)])
        self.safe = np.clip(distance_transform_edt(seen & (jump < 0.03)) / 5 - 0.6, 0, 1)

    def read(self, posed, normal):
        xy, depth, v = self.pixels(posed)
        eye = unit(-v)
        facing = ((np.c_[self.turned(normal), np.zeros(len(normal))] @ self.view)[:, :3] * eye).sum(1)
        at = [xy[:, 1] - 0.5, xy[:, 0] - 0.5]
        take = lambda image, order=1: map_coordinates(image, at, order=order, mode="nearest")
        shown = depth < take(np.minimum(self.front, 50)) + 0.012
        weight = smooth(0.3, 0.62, facing) * shown * take(self.safe)
        return np.stack([take(self.clean[..., c]) for c in range(3)], 1), weight


def strands(p, flow, cell, reach, seed):
    """White noise dragged along the coat: 0 on average, about 1 at the extremes."""
    total = np.zeros(len(p))
    steps = np.linspace(-1, 1, 11)
    for s in steps:
        total += kit.noise(p + flow * (s * reach) + seed, 1 / cell)
    total -= total.mean()
    return total / (2 * total.std())


def fur_share(rgb):
    """Coat against skin, cream belly, nails and blood by colour."""
    r, g, b = rgb.T
    luma = rgb @ [0.3, 0.6, 0.1]
    return smooth(0.74, 0.62, b / np.maximum(g, 0.02)) * smooth(0.62, 0.5, luma) * smooth(0.05, 0.12, luma) * smooth(3.4, 2.6, r / np.maximum(g, 0.01))


def paint(s):
    atlas = Path(s["atlas"])
    name, lod = atlas.name.split(".lod")[0].removeprefix("skin."), int(atlas.name.split(".lod")[1][0])
    infected = name.startswith("inf.")
    rest, names = s["rest"], list(s["rest"])
    faces, texture = s["faces"], s["texture"].clip(0, 1)
    size, wide = (1024, 512, 256)[lod], texture.shape[0]
    body, average = ease_shoulders(s["points"], faces, lod)
    count = len(body)
    drawn_over = body
    if lod == 0:
        body = lay_down(body, faces, average, s, names, rest)
    normal = kit.vertex_normals(body, faces)
    curl, drawn, ring, along = tail(lod, infected)
    owner = np.r_[s["indices"][np.arange(count), s["weights"].argmax(1)], np.full(len(curl), names.index("backpackSocket"))]
    flow = np.r_[combed(body, normal, owner[:count], names, rest, average), along]
    points = np.r_[body, curl]
    origin = np.r_[body, drawn]
    both = np.r_[faces, ring + count]
    normal = np.r_[normal, kit.vertex_normals(curl, ring)]

    # What each old texel shows, looked up per corner of the unchanged topology.
    corner_uv = s["uv"]
    mid = corner_uv.mean(1)
    look = lambda at: texture[np.clip(((1 - at[:, 1]) * wide).astype(int), 0, wide - 1), np.clip((at[:, 0] * wide).astype(int), 0, wide - 1)]
    tone = np.mean([look(corner_uv[:, k] * 0.6 + mid * 0.4) for k in range(3)] + [look(mid)], 0)
    hairy = fur_share(tone) > 0.5
    bone = np.array(names)[owner]
    part = np.char.rstrip(bone[both].astype(str), "LR")
    kind = np.full(len(both), 1.0)
    kind[np.isin(part, ["hand", "foot"]).sum(1) > 1] = 1.85
    middle = points[both].mean(1)
    kind[(part == "head").all(1) & (middle[:, 0] > rest["head"][0] + 0.1) & (np.abs(middle[:, 2]) < 0.14)] = 2.1

    # Unwrapped on a body without its tufts, or every lock would become a chart of its own.
    calm = origin.copy()
    for _ in range((14, 4, 0)[lod]):
        calm[:count] = 0.4 * calm[:count] + 0.6 * np.asarray(average @ calm[:count])

    mapping, index, uv = unwrap(calm, both, kind, size)
    which, weight = kit.raster(np.c_[uv * size, np.zeros(len(uv))][index], size)
    used = which >= 0
    triangle = which[used]
    corner, w = mapping[index[triangle]], weight[used][:, :, None]
    at = lambda values: (values[corner] * w).sum(1)
    p, n, comb = at(origin), unit(at(normal)), unit(at(flow))
    cache = ROOT / f".cache/assets/figures/{name}.coat.npz"
    if lod == 0:
        colour = near_coat(s, kit.vertex_normals(calm, both), np.r_[drawn_over, drawn], name, look, triangle, corner, w, origin, body, faces, both, count, normal, p, n, comb, bone, at)
        np.savez(cache, p=p, n=n, colour=colour)
    else:
        near_one = np.load(cache)
        far, found = cKDTree(np.c_[near_one["p"], near_one["n"] * 0.02]).query(np.c_[p, n * 0.02], k=(12, 24)[lod - 1])
        weigh = 1 / (far + 0.002)
        colour = (near_one["colour"][found] * weigh[..., None]).sum(1) / weigh.sum(1)[:, None]
    image = np.zeros((size, size, 3))
    image[used] = colour
    gap = distance_transform_edt(~used, return_distances=False, return_indices=True)
    image = image[tuple(gap)][::-1]
    if lod == 0:
        # The game draws the half-size map: keep the strands readable through the reduction.
        soft = np.stack([gaussian_filter(image[..., c], 2.0) for c in range(3)], 2)
        image = (image + 0.75 * (image - soft)).clip(0, 1)

    # Fur stands off the coat in swept tips: single points of the mesh are pulled out along the lie of the hair. Their
    # shading stays that of the round body below.
    free = np.zeros(len(points), bool)
    share = np.zeros(count)
    np.add.at(share, faces, np.where(hairy, 1.0, -9.0)[:, None])
    free[:count] = share > 2
    if lod == 0:
        free[count + 16 : -40] = True
    # Not where the scan already has a tip, nor around the face.
    raised = ((body - np.asarray(average @ body)) * normal[:count]).sum(1)
    free[:count] &= raised < 0.003
    free[:count] &= ~((bone[:count] == "head") & (body[:, 0] > rest["head"][0] + 0.1) & (body[:, 1] < rest["head"][1] + 0.17))
    if lod == 0:
        # The neck turns between mane and shoulders: no tips there, and one soft crease instead of torn tufts.
        neck = smooth(0.13, 0.07, np.abs(body[:, 1] - 0.69)) * smooth(0.06, 0.11, np.abs(body[:, 2])) * smooth(0.3, 0.24, np.abs(body[:, 2]))
        neck *= smooth(0.24, 0.18, body[:, 0] - 0.1 * smooth(0.09, 0.13, np.abs(body[:, 2])))
        free[:count] &= neck < 0.3
        full = np.zeros((count, len(names)))
        np.add.at(full, (np.arange(count)[:, None], s["indices"]), s["weights"])
        for _ in range(24):
            full += 0.6 * neck[:, None] * (np.asarray(average @ full) - full)
        # Beard tips fused to the chest stay with it when the head turns.
        low = smooth(0.68, 0.64, body[:, 1]) * full[:, names.index("head")]
        full[:, names.index("head")] -= low
        full[:, names.index("torso")] += low
        keep = np.argsort(-full, 1)[:, : s["indices"].shape[1]]
        held = np.take_along_axis(full, keep, 1)
        s = dict(s, indices=keep, weights=held / held.sum(1, keepdims=True))
    if lod == 0:
        free[:count] &= (shoulders(body, rest) < 0.1) & (bone[:count] != "head")
    order = np.random.default_rng(7).permutation(np.flatnonzero(free))
    spacing, length = ((0.04, 0.02), (0.075, 0.03), (9, 0))[lod]
    tree, taken = cKDTree(points), np.zeros(len(points), bool)
    rng = np.random.default_rng(3)
    lifted = points.copy()
    for i in order:
        if taken[i]:
            continue
        taken[tree.query_ball_point(points[i], spacing)] = True
        reach = length * rng.uniform(0.75, 1.25) * (0.62 if i >= count else 0.8 if bone[i] == "head" else 1)
        lifted[i] = points[i] + reach * (0.95 * flow[i] + 0.62 * normal[i])
    lifted[:, 1] = np.maximum(lifted[:, 1], np.minimum(points[:, 1], 0.004))

    if lod == 0 and infected:
        lifted[:count] = brows(lifted[:count])
        normal[:count] = kit.vertex_normals(brows(body), faces)

    root = np.zeros((len(curl), s["indices"].shape[1]), int)
    root[:, 0] = names.index("backpackSocket")
    hold = np.zeros((len(curl), s["weights"].shape[1]))
    hold[:, 0] = 1
    coat = np.tile([0.58, 0.29, 0.13], (len(curl), 1))
    out = dict(s, points=lifted, faces=mapping[index], uv=uv[index], texture=image,
               rgb=np.r_[s["rgb"], coat], indices=np.r_[s["indices"], root], weights=np.r_[s["weights"], hold], normals=normal)
    return out if lod else locks(out, flow, bone, share > 2, rest, mapping, index, uv, size)


def brows(points):
    """The ridge over the glowing eyes hangs forward and shades them; the corner at the nose comes down furthest."""
    beside = np.abs(points[:, 2]) - 0.05
    line = 0.912 + 0.1 * beside
    near_one = np.exp(-(((points[:, 1] - line) / 0.016) ** 2) - (beside / 0.036) ** 2) * smooth(0.3, 0.34, points[:, 0])
    return points + near_one[:, None] * np.stack([np.full(len(points), 0.013), -0.004 + 0.06 * beside, np.zeros(len(points))], 1)


def locks(s, flow, bone, hairy, rest, mapping, index, uv, size):
    """Long tapering locks that break the outline: three triangles each, rooted in the coat and painted by the strands beside them."""
    points, normal, count = s["points"], s["normals"], len(hairy)
    limb = np.char.rstrip(bone[:count].astype(str), "LR")
    p, n = points[:count], normal[:count]
    length = np.select([limb == "foreArm", limb == "shin", limb == "head", np.isin(limb, ["arm", "leg"])], [0.09, 0.08, 0.062, 0.066], 0.05)
    space = np.select([limb == "foreArm", limb == "shin", limb == "head", np.isin(limb, ["arm", "leg"])], [0.038, 0.037, 0.036, 0.047], 0.06)
    may = hairy & np.isin(limb, ["foreArm", "shin", "head", "arm", "leg", "torso", "hip"])
    # Not between the arm and the chest, where they would cross, nor over the face.
    may &= ~(np.isin(limb, ["arm", "leg", "foreArm", "shin"]) & (n[:, 2] * np.sign(p[:, 2]) < -0.25))
    may &= ~(np.isin(limb, ["torso", "hip"]) & ((n[:, 1] < 0.1) | (np.abs(p[:, 2]) > 0.17) | (p[:, 0] > -0.12)))
    may &= ~((limb == "head") & ((p[:, 0] > rest["head"][0] + 0.1) | (p[:, 1] < rest["head"][1] - 0.01)))
    # The shoulders fold when it reaches out: a lock there would stand off as a shard.
    may &= np.linalg.norm(p * [1, 1, 0] + np.abs(p) * [0, 0, 1] - rest["armR"], axis=1) > 0.2
    may &= shoulders(p, rest) < 0.1
    crown = (limb == "head") & (p[:, 1] > 0.975) & (np.abs(p[:, 2]) < 0.1)
    may |= crown & hairy
    # The ears stay free.
    ear = (limb == "head") & ~hairy & (np.abs(p[:, 2]) > 0.13)
    if ear.any():
        may &= cKDTree(p[ear]).query(p)[0] > 0.05
    tree, taken = cKDTree(p), np.zeros(count, bool)
    rng = np.random.default_rng(11)
    # Neighbours along the strands within one chart carry the paint.
    chart = np.arange(len(uv))
    for _ in range(60):
        low = chart[index].min(1)
        before = chart.copy()
        np.minimum.at(chart, index.ravel(), np.repeat(low, 3))
        if (before == chart).all():
            break
    where = cKDTree(points[mapping])
    verts, faces, corner, normals, owners = [], [], [], [], []
    base = len(points)
    kinds = []
    for i in rng.permutation(np.flatnonzero(may)):
        if taken[i]:
            continue
        taken[tree.query_ball_point(p[i], space[i])] = True
        reach = length[i] * rng.uniform(0.75, 1.3) * (0.6 if limb[i] in ("foreArm", "shin") and p[i, 1] < rest["handR" if limb[i] == "foreArm" else "footR"][1] + 0.07 else 1)
        side = unit(np.cross(n[i], flow[i]))
        way = unit(flow[i] + side * rng.uniform(-0.25, 0.25))
        if limb[i] == "head":
            # The mane is swept back, also over the brow; on the crown it stands up.
            way = unit(way + ([-0.75, 0.3, 0] if crown[i] else [-0.7, 0, 0]))
        full = limb[i] == "head"
        reach *= 1.25 if crown[i] else 1.15 if full else 1
        wide = (0.021 if full else 0.0145) * rng.uniform(0.8, 1.25)
        rise = 0.3 if limb[i] in ("foreArm", "shin") else 0.22
        shape = [p[i] - side * wide - 0.006 * n[i], p[i] + 0.004 * n[i], p[i] + side * wide - 0.006 * n[i], p[i] + reach * (way + rise * n[i])]
        if full:
            # A leaf with a belly: it leaves the coat, lies over and lifts its tip, bent a little to one side.
            across_way = side * rng.uniform(-0.12, 0.12)
            middle = p[i] + reach * 0.5 * (way + 0.4 * n[i] + across_way)
            shape = [*shape[:3], middle - side * wide * 0.8, middle + 0.008 * n[i], middle + side * wide * 0.8, p[i] + reach * (way + 0.26 * n[i] - across_way)]
        for point in shape[3:]:
            point[1] = max(point[1], 0.01)
        # Paint: from a chart corner here to the one furthest along the coat.
        best = (0, None, None)
        for a in where.query_ball_point(p[i], 0.03):
            for b in where.query_ball_point(p[i], 0.075):
                if chart[a] != chart[b]:
                    continue
                along = (points[mapping[b]] - points[mapping[a]]) @ flow[i]
                if along > best[0] and np.linalg.norm(uv[b] - uv[a]) < 0.16 and hairy[min(mapping[b], count - 1)] and mapping[b] < count and mapping[a] < count and hairy[mapping[a]]:
                    best = (along, a, b)
        if best[1] is None or best[0] < 0.018:
            continue
        a, b = uv[best[1]], uv[best[2]]
        across = np.array([-(b - a)[1], (b - a)[0]]) * 0.09
        paints = [a - across, a, a + across, b]
        if full:
            # As wide on the map as on the head, or a strand smears over the whole leaf.
            across *= 1.6 * wide / best[0] / 0.09
            m = (a + b) / 2
            paints = [a - across, a, a + across, m - 0.8 * across, m, m + 0.8 * across, b]
        at = base + len(verts)
        verts += shape
        tilt = unit(n[i] + 0.35 * flow[i])
        rim = [unit(n[i] - 0.35 * side), n[i], unit(n[i] + 0.35 * side)]
        normals += [*rim, *([unit(r + 0.2 * way) for r in rim] if full else []), tilt]
        owners += [i] * len(shape)
        kinds.append(limb[i])
        leaf = [((0, 1, 4), 1), ((0, 4, 3), 1), ((1, 2, 5), 1), ((1, 5, 4), 1), ((3, 4, 6), 1), ((4, 5, 6), 1), ((0, 2, 6), -1)]
        for tri, out in leaf if full else (((0, 1, 3), 1), ((1, 2, 3), 1), ((0, 2, 3), -1)):
            q = [shape[k] for k in tri]
            if np.cross(q[1] - q[0], q[2] - q[0]) @ n[i] * out < 0:
                tri = tri[::-1]
            faces.append([at + k for k in tri])
            corner.append([paints[k].clip(0, 1) for k in tri])
    print("locks", {str(k): kinds.count(k) for k in sorted(set(kinds))}, "triangles", len(faces), "of", len(faces) + len(s["faces"]))
    take = lambda key: np.r_[s[key], s[key][owners]]
    return dict(s, points=np.r_[points, verts], faces=np.r_[s["faces"], faces], uv=np.r_[s["uv"], corner], normals=np.r_[normal, normals],
                rgb=take("rgb"), indices=take("indices"), weights=take("weights"))


def near_coat(s, soft, drawn_over, name, look, triangle, corner, w, origin, body, faces, both, count, normal, p, n, comb, bone, at):
    folder = ROOT / f"assets/skin.{name}/paint"
    view = View(folder)
    posed = view.pose(drawn_over)
    turned = kit.vertex_normals(posed, both)
    plain = s["uv"]
    coat = np.array([0.52, 0.27, 0.13])
    # The tail had one swatch of fur.
    swatch = s["uv"][np.argmin(np.linalg.norm(body[faces].mean(1) - [-0.31, 0.53, 0], axis=1))]
    view.recover(posed, both, np.r_[plain, np.tile(swatch.mean(0), (len(both) - len(faces), 3, 1))], s["texture"].clip(0, 1))
    old = np.tile(coat, (len(p), 1))
    skin = triangle < len(faces)
    order = np.stack([(faces[triangle[skin]] == corner[skin][:, [k]]).argmax(1) for k in range(3)], 1)
    old[skin] = look((plain[triangle[skin][:, None], order] * w[skin]).sum(1))
    owner = bone[corner[:, 0]].astype(str)
    limb = np.char.rstrip(owner, "LR")
    luma = old @ [0.3, 0.6, 0.1]
    trunk = np.isin(limb, ["torso", "hip", "arm", "leg", "foreArm", "shin"]) | (limb == "head") & (p[:, 0] < 0.25)
    blood = trunk * smooth(2.5, 3.1, old[:, 0] / np.maximum(old[:, 1], 0.01)) * smooth(0.02, 0.06, luma)
    old += (coat - old) * blood[:, None]
    # Soles and palms were never painted. Nails are dark too, but sit on the tips.
    out = np.zeros(len(p))
    for end in ("handL", "handR", "footL", "footR"):
        mine = owner == end
        far = np.linalg.norm(p - s["rest"][end], axis=1)
        out[mine] = far[mine] / np.quantile(far[mine], 0.99)
    sole = (limb == "foot") & (n[:, 1] < -0.35) | (limb == "hand") & (n[:, 1] < -0.2) & (out < 0.7)
    pad = np.array([0.66, 0.36, 0.29])
    old += (pad - old) * (sole * smooth(0.45, 0.2, luma))[:, None]
    nail = np.isin(limb, ["hand", "foot"]) & ~sole & (out > 0.5)
    nail = nail * smooth(0.30, 0.2, old @ [0.3, 0.6, 0.1])
    old += (np.array([0.17, 0.13, 0.12]) - old) * nail[:, None]
    # Dark smudges of the scan on belly and flanks take the colour around them.
    dark = np.isin(limb, ["torso", "hip"]) & (old @ [0.3, 0.6, 0.1] < 0.2)
    _, around = cKDTree(p[~dark]).query(p[dark], k=24)
    old[dark] = np.median(old[~dark][around], 1)
    # Coat over the bare rump of the scan.
    rump = np.isin(limb, ["hip", "torso", "leg"]) & (n[:, 0] < 0.1) & (p[:, 0] < -0.12)
    old += (coat - old) * (rump * (1 - fur_share(old)))[:, None]

    colour, shown = view.read(at(posed), unit(at(turned)))
    shown *= ~dark
    # The other side of the body, where the camera saw that.
    flip = np.array([1, 1, -1])
    far, twin = cKDTree(np.c_[p, n * 0.03]).query(np.c_[p * flip, n * flip * 0.03])
    face = limb == "head"
    fits = smooth(0.012, 0.004, far) * np.where(face & (p[:, 0] > 0.24), 0.0, 1.0)
    other, shown_there = colour[twin], shown[twin] * fits
    print(f"seen {shown.mean():.2f}, on the other side {(shown_there * (1 - shown)).mean():.2f}")

    hair = fur_share(old)
    # The scan painted every tuft with a pale tip, like the scales of a cone.
    even = np.median(old[hair > 0.8], 0) * ((old @ [0.3, 0.6, 0.1]) / np.median((old @ [0.3, 0.6, 0.1])[hair > 0.8]))[:, None] ** 0.55
    old += (even - old) * hair[:, None]
    # Bring the unseen coat and skin to the colours of the picture.
    base = old.copy()
    for share in (hair, 1 - hair):
        seen = (shown > 0.8) & (share > 0.8) & (luma > 0.1)
        gain = np.median(colour[seen], 0) / np.maximum(np.median(old[seen], 0), 0.02)
        print("gain", gain.round(2))
        base += old * (gain.clip(0.6, 1.6) - 1) * share[:, None]
    fine, lock = strands(p, comb, 0.0042, 0.02, 3.0), strands(p, comb, 0.013, 0.05, 9.0)
    groom = 1 + hair * (0.24 * fine.clip(-1.5, 1.5) + 0.2 * lock.clip(-1.5, 1.5))
    warm = np.stack([groom**0.9, groom**1.1, groom**1.25], 1)
    base = base * warm
    # Fine wrinkles on bare hands, feet and ears.
    crease = kit.noise(p + 5, 160) - 0.5
    base *= (1 + (1 - hair) * 0.12 * crease)[:, None]
    result = base + (other - base) * shown_there[:, None]
    result += (colour - result) * shown[:, None]
    # The glow along the outline of the picture is light too: it must not turn with the body as pale fur.
    level = result @ [0.3, 0.6, 0.1]
    calm = np.where(level > 0.36, 0.36 + (level - 0.36) * 0.3, level) / np.maximum(level, 0.05)
    limbs = np.isin(limb, ["arm", "foreArm", "leg", "shin", "backpackSocket"]) | (limb == "torso") & (n[:, 1] > 0)
    limbs = np.maximum(limbs * smooth(0.3, 0.6, hair), (limb == "head") * smooth(0.6, 0.9, hair))
    tint = np.median(result[(hair > 0.8) & (shown > 0.8)], 0)
    warmer = 0.5 * result + 0.5 * tint * (level / (tint @ [0.3, 0.6, 0.1]))[:, None]
    result += (warmer * calm[:, None] - result) * (limbs * smooth(0.3, 0.42, level))[:, None]
    # The plates stay dark and sharp-edged through the smaller maps.
    sheen = 0.85 + 0.5 * kit.noise(p + 11, 90)
    plate = np.array([0.15, 0.115, 0.11]) * sheen[:, None]
    # Shadows between the fingers belong to the light of the picture, not to the skin.
    bright = result @ [0.3, 0.6, 0.1]
    result += (0.92 * pad - result) * (np.isin(limb, ["hand", "foot"]) * (1 - hair) * smooth(0.4, 0.22, bright))[:, None]
    # Soles show when it lies on its back, away from the sun.
    sole = (limb == "foot") * smooth(-0.3, -0.7, n[:, 1]) * smooth(0.09, 0.07, p[:, 1])
    result += (soles(p, owner, pad) - result) * sole[:, None]
    # Brighter, warmer coat: the picture's light left it brown, with near-black blotches.
    level = result @ [0.3, 0.6, 0.1]
    # The strands lie over the old edge of belly and flank.
    share = fur_share(result) * (np.isin(limb, ["hand", "foot"]) == 0) * ~((limb == "head") & (p[:, 0] > 0.3) & (p[:, 1] < 0.93))
    lifted = 0.86 * level**0.82
    glow = np.array([1.03, 1.13, 1.0])
    result += (result * (lifted / np.maximum(level, 0.03))[:, None] * glow - result) * share[:, None]
    # Tufts the scan tipped with cream, on the back of the head and down the limbs.
    level = result @ [0.3, 0.6, 0.1]
    wrist = np.linalg.norm(p * [1, 1, 0] + np.abs(p) * [0, 0, 1] - s["rest"]["handR"], axis=1)
    tufted = np.isin(limb, ["arm", "foreArm", "leg", "shin"]) & (n[:, 0] < 0.3) & (np.abs(p[:, 2]) > 0.17)
    tufted |= (limb == "head") & (p[:, 0] < 0.15) & (np.abs(p[:, 2]) < 0.17)
    calm = np.median(result[(hair > 0.8) & tufted], 0)
    even = calm * (np.minimum(level, 0.4 + 0.15 * (level - 0.4)) / (calm @ [0.3, 0.6, 0.1]))[:, None]
    result += (even - result) * (tufted * smooth(0.15, 0.24, wrist) * smooth(0.38, 0.5, level))[:, None]
    # Slivers of skin between the tufts of the shins.
    ankle = np.linalg.norm(p * [1, 1, 0] + np.abs(p) * [0, 0, 1] - s["rest"]["footR"], axis=1)
    level = result @ [0.3, 0.6, 0.1]
    # Behind the shin the coat reaches down to the heel.
    behind = np.isin(limb, ["shin", "foot"])
    heel = behind * smooth(0.0, 0.012, p[:, 1] - 0.1 - 0.05 * smooth(-0.2, 0.5, n[:, 0]) - 0.012 * fine)
    pale = np.maximum(np.isin(limb, ["shin", "leg"]) * smooth(0.03, 0.06, ankle), heel) * np.maximum(1 - fur_share(result), smooth(0.36, 0.46, level))
    calm = np.median(result[(hair > 0.8) & np.isin(limb, ["shin", "leg"])], 0)
    result += (calm * groom[:, None] - result) * pale[:, None]
    result = belly(result, p, unit(at(soft)), limb, fine, strands(p, comb, 0.009, 0.05, 21.0), coat * groom[:, None] * 1.25, [0.74, 0.525, 0.37] if name.startswith("inf.") else [0.8, 0.56, 0.34])
    # Light and dark locks over shoulders, back and limbs, with a warm glow on the light ones.
    share = fur_share(result) * np.isin(limb, ["arm", "torso", "hip", "foreArm", "leg", "shin", "backpackSocket"]) * ~sole.astype(bool)
    wave = strands(p, comb, 0.017, 0.06, 33.0).clip(-1.3, 1.3)
    result *= 1 + (share * (0.24 * wave + 0.08 * fine.clip(-1.5, 1.5)))[:, None] * [0.9, 1.05, 1.1]
    result = nails(result, p, n, owner, nail * ~(behind & (p[:, 1] > 0.095)), s["rest"], plate, 0.92 * pad)
    return (result * [1.0, 1.13, 1.08]).clip(0, 1)


def soles(p, owner, pad):
    """Leathery soles: worn pale pads under ball, heel and toes, a darker arch, and creases across."""
    out = np.tile(1.15 * pad, (len(p), 1))
    for end in ("footL", "footR"):
        mine = np.flatnonzero(owner == end)
        q = p[mine]
        low, high = np.quantile(q[:, 0], [0.01, 0.99])
        u, w = (q[:, 0] - low) / (high - low), q[:, 2] - np.median(q[:, 2])
        wavy = u + 0.05 * (kit.noise(q + 4, 25) - 0.5) + 6 * w * w
        shade = 1.06 - 0.3 * np.exp(-(((wavy - 0.4) / 0.13) ** 2)) - 0.16 * np.exp(-(((wavy - 0.75) / 0.03) ** 2))
        for line in (0.3, 0.43, 0.54, 0.66):
            shade *= 1 - 0.3 * np.exp(-(((wavy + 0.6 * w * (line - 0.45) - line) / 0.009) ** 2))
        shade *= 1 + 0.22 * (kit.noise(q * [1, 1, 0.35] + 8, 130) - 0.5) + 0.2 * (kit.noise(q + 11, 35) - 0.5)
        out[mine] = 1.15 * pad * np.stack([shade, shade**1.25, shade**1.2], 1)
    return out.clip(0, 0.9)


def belly(result, p, n, limb, fine, tongues, fur, tone):
    """One bare belly with the coat growing in from its edge; the scan had stripes, spots and a straight seam."""
    trunk = (np.isin(limb, ["torso", "hip", "arm", "foreArm"]) | (limb == "head") & (p[:, 1] < 0.66)) & (np.abs(p[:, 2]) < 0.17)
    front = smooth(0.0, 0.3, n @ unit(np.array([0.72, -0.7, 0])))
    edge = 1 - np.hypot(p[:, 2] / 0.144, (p[:, 1] - 0.512) / 0.16) + 0.065 * tongues.clip(-1.5, 1.5) + 0.03 * fine.clip(-1.5, 1.5)
    # The beard grows down between the breasts to a point.
    edge -= 0.6 * np.exp(-((p[:, 2] / (0.01 + 0.05 * smooth(0.55, 0.67, p[:, 1]))) ** 2)) * smooth(0.545, 0.655, p[:, 1])
    bare = trunk * front * smooth(0.0, 0.12, edge)
    shade = (0.78 + 0.22 * smooth(0.0, 0.5, edge)) * (1 + 0.1 * (kit.noise(p + 2, 60) - 0.5) + 0.08 * (kit.noise(p + 7, 190) - 0.5))
    # Two soft folds below the ribs.
    for height in (0.47, 0.425):
        shade *= 1 - 0.12 * np.exp(-(((p[:, 1] - height + 0.25 * p[:, 2] ** 2 / 0.15) / 0.006) ** 2))
    flank = np.isin(limb, ["torso", "hip", "arm"]) & (np.abs(p[:, 2]) < 0.2) & (p[:, 0] > -0.1) & (p[:, 1] < 0.68) | trunk
    was_bare = flank * smooth(-0.25, 0.1, n[:, 0] - n[:, 1]) * smooth(0.0, 0.5, 1 - fur_share(result))
    # Along the belly's edge the coat is one tone too: the scan left a red square there.
    was_bare = np.maximum(was_bare, 0.85 * flank * smooth(-0.1, 0.2, n[:, 0] - n[:, 1]) * smooth(-0.4, -0.15, edge))
    # Filled with the coat around it, or the patches show as bright squares below the armpits.
    beside = np.flatnonzero(flank & (was_bare < 0.05) & (bare < 0.05))[::7]
    _, found = cKDTree(p[beside]).query(p[flank], k=40)
    around = fur.copy()
    around[flank] = np.median(result[beside][found], 1) * (1 + 0.16 * fine[flank].clip(-1.5, 1.5))[:, None]
    result = result + (around - result) * was_bare[:, None]
    # What is still pale outside the belly are tips and creases the scan had left bare, down to the thighs.
    side = (np.isin(limb, ["torso", "hip", "arm", "leg"]) | trunk) & (p[:, 1] > 0.3) & (p[:, 1] < 0.72) & (p[:, 0] > -0.2)
    level = result @ [0.3, 0.6, 0.1]
    stray = side * np.maximum(smooth(0.62, 0.74, result[:, 2] / np.maximum(result[:, 1], 0.02)) * smooth(0.24, 0.32, level), smooth(0.36, 0.42, level)) * smooth(0.3, 0.1, bare)
    # Red dots in the crook of the arms.
    stray = np.maximum(stray, np.isin(limb, ["torso", "arm", "foreArm"]) * smooth(3.6, 4.4, result[:, 0] / np.maximum(result[:, 1], 0.01)) * smooth(0.1, 0.14, level))
    clean = np.flatnonzero(side & (stray < 0.03) & (bare < 0.03) & (level > 0.17))[::7]
    spots = np.flatnonzero(stray > 0.02)
    _, found = cKDTree(p[clean]).query(p[spots], k=40)
    result[spots] += (np.median(result[clean][found], 1) * (1 + 0.16 * fine[spots].clip(-1.5, 1.5))[:, None] - result[spots]) * stray[spots][:, None]
    return result + (np.array(tone) * shade[:, None] - result) * bare[:, None]


def nails(result, p, n, owner, dark, rest, plate, pad):
    """A rounded plate with a pale rim on the back of each fingertip and toe; the scan had blurred dark tips."""
    result = result + (pad - result) * dark[:, None]
    for end in ("handL", "handR", "footL", "footR"):
        mine = np.flatnonzero(owner == end)
        q, sign = p[mine], np.sign(rest[end][2])
        far = np.linalg.norm(q - rest[end], axis=1)
        tree = cKDTree(q)
        back = unit(np.array([0.35, 0.95, 0]))
        if end[0] == "h":
            # Square to the flat of the hand.
            flat = q[(far > 0.25 * far.max()) & (far < 0.6 * far.max())]
            axis = np.linalg.svd(flat - flat.mean(0), full_matrices=False)[2][2]
            back = axis * np.sign(axis @ [0.6, 0.65, 0.3 * sign])
        tips, room = [], 0.03 if end[0] == "h" else 0.02
        for i in np.argsort(-far):
            if far[i] < 0.72 * far.max() or (end[0] == "f" and q[i, 0] < rest[end][0] + 0.06):
                continue
            if far[tree.query_ball_point(q[i], room)].max() > far[i] + 1e-9 or any(np.linalg.norm(q[i] - t) < room for t in tips):
                continue
            tips.append(q[i])
        for tip in tips:
            finger = mine[tree.query_ball_point(tip, 0.05)]
            along = unit(tip - p[finger].mean(0))
            up = unit(back - along * (back @ along))
            wide = np.cross(up, along)
            slab = mine[tree.query_ball_point(tip, 0.024)]
            middle = (np.quantile((p[slab] - tip) @ wide, 0.03) + np.quantile((p[slab] - tip) @ wide, 0.97)) / 2
            half = np.clip(np.ptp(np.quantile((p[slab] - tip) @ wide, [0.03, 0.97])) / 2, 0.009, 0.017)
            b, a = 0.86 * half, 1.15 * half
            d = p - tip
            u, v = (d @ along + 1.1 * a) / a, (d @ wide - middle) / b
            r = (np.abs(u) ** 2.6 + np.abs(v) ** 2.6) ** (1 / 2.6)
            facing = (owner == end) * (np.linalg.norm(d, axis=1) < 0.04) * smooth(-0.1, 0.2, n @ up)
            result += (pad * 0.72 - result) * (0.7 * facing * smooth(1.4, 1.18, r))[:, None]
            shine = 1 + 0.9 * np.exp(-((v / 0.35) ** 2)) * smooth(-0.9, 0.3, u)
            result += (plate * shine[:, None] - result) * (facing * smooth(1.08, 0.98, r))[:, None]
    return result
