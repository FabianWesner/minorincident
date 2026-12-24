"""The infected elephant's fitted scan with a friendly face (x forward, y up, z to its right).

Uses ../skin.inf.elephant/shape.py. New here: the jaw is lifted to a smile with a tongue in it, thick blunt tusks, soft
lids without the heavy brow, an open trunk tip with two nostrils, combed hair on the crown. torso.py makes the body and the legs.
"""

import numpy as np
import gaze  # noqa: F401  sizes the eyes
import parts as made
import torso
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree
from shape import (
    BALL, BODY, EYE, GAZE, GUM, HAIR, IVORY, JAW, LID, TUSK, along, ease, hang_trunk, hinge, normals, rounded, surface, thin, tube,
)

NOSE, TONGUE, PALATE, NAIL = 7, 8, 9, 10
# Thick and blunt; they grow out of the lip.
TUSKS = np.array([
    [1.74, 1.99, 0.35, 0.07], [1.79, 1.88, 0.375, 0.118], [1.86, 1.71, 0.405, 0.132], [1.985, 1.56, 0.41, 0.127],
    [2.19, 1.5, 0.385, 0.108], [2.38, 1.525, 0.34, 0.092], [2.52, 1.61, 0.29, 0.074], [2.58, 1.69, 0.262, 0.046], [2.594, 1.715, 0.256, 0.0],
])
# Even steps along the curve, or its bend shows corners.
_step = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(TUSKS[:, :3], axis=0), axis=1))])
ROUND = PchipInterpolator(_step, TUSKS)(np.append(np.linspace(0, _step[-2], 12), _step[-1]))
JAW_JOINT, LIFT = np.array([1.5, 1.95]), 0.42
# Middle of the trunk's open end and the way it faces.
# Faces of the skin below the neck.
SKIN = 1860
TAIL = np.array([[-1.12, 2.13, 0, 0.12], [-1.38, 2.0, 0, 0.1], [-1.52, 1.82, 0, 0.064], [-1.575, 1.55, 0, 0.05], [-1.6, 1.25, 0, 0.041], [-1.612, 1.03, 0, 0.042], [-1.62, 0.9, 0, 0.07], [-1.62, 0.76, 0, 0.074], [-1.62, 0.6, 0, 0.045], [-1.62, 0.48, 0, 0]])
TIP, FACING = np.array([2.34, 3.11, 0.0]), np.array([0.96, 0.28, 0.0])


def membrane(points, faces, share, rounds):
    """Pulls folds and shards flat between the skin around them, as far as `share` says."""
    points = points.copy()
    edges = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    edges = np.concatenate([edges, edges[:, ::-1]])
    count = np.maximum(np.bincount(edges[:, 0], minlength=len(points)), 1)[:, None]
    for _ in range(rounds):
        mean = np.zeros_like(points)
        np.add.at(mean, edges[:, 0], points[edges[:, 1]])
        points += (mean / count - points) * share[:, None]
    return points


def fan(points, ear):
    """Rounds the outline of each ear: a broad fan without the pinched corner and the torn hem."""
    points = points.copy()
    for side in (-1, 1):
        own = (ear > 0.5) & (points[:, 2] * side > 0)
        root = np.array([1.05, 2.35, 0.5 * side])
        off = points[own] - root
        # Along the ear away from the head, and up.
        out = off[np.hypot(off[:, 0], off[:, 2]) > 0.35][:, [0, 2]].mean(0)
        out /= np.linalg.norm(out)
        u, v = off[:, [0, 2]] @ out, off[:, 1]
        turn, far = np.arctan2(v, u), np.hypot(u, v)
        bins = np.linspace(-1.7, 1.7, 46)
        edge = np.array([far[np.abs(turn - t) < 0.06].max(initial=0) for t in bins])
        edge = np.where(edge < 0.2, np.interp(bins, bins[edge >= 0.2], edge[edge >= 0.2]), edge)
        even = gaussian_filter1d(edge, 4.0, mode="nearest")
        k = np.interp(turn, bins, even / edge)
        inner = np.clip(far / np.interp(turn, bins, edge), 0, 1) ** 3 * (np.abs(turn) < 1.7)
        k = 1 + (k - 1) * inner * ease((ear[own] - 0.5) / 0.4)
        points[own] = root + off * k[:, None]
    return points


def shut(points, share, angle=LIFT):
    """Turns points up around the jaw joint."""
    points = points.copy()
    a = angle * share
    x, y = points[:, 0] - JAW_JOINT[0], points[:, 1] - JAW_JOINT[1]
    points[:, 0] = JAW_JOINT[0] + x * np.cos(a) - y * np.sin(a)
    points[:, 1] = JAW_JOINT[1] + x * np.sin(a) + y * np.cos(a)
    return points


def spread(points, share):
    """The healthy ears are larger: `share` of the ear joint opens each one out, down and back from its root."""
    root = np.array([1.05, 2.45, 0.5])
    side = np.sign(points[:, 2:]) * [0, 0, 1] + [1, 1, 0]
    off = points * side - root
    grow = off * [0.3, 0.26, 0.26] * [1, 1, 1]
    grow[:, 0] = np.minimum(grow[:, 0], 0)
    grow[:, 1] = np.minimum(grow[:, 1], 0)
    grow[:, 2] = np.maximum(grow[:, 2], 0)
    return points + grow * side * ease(share)[:, None]


def socket(points, faces, side):
    """Skin gathered around one eye: thin lids, a soft fold above, laughing bags below."""
    mirror = np.array([1, 1, side])
    gaze, eye = GAZE * mirror, EYE * mirror
    front = np.cross([0, 1.0, 0], gaze)
    front /= np.linalg.norm(front)
    if front[0] < 0:
        front = -front
    up = np.cross(gaze, front)
    up *= np.sign(up[1])
    n, out, tri = 12, [], []
    for ring in range(4):
        for k in range(n):
            q = 2 * np.pi * k / n
            c, s = np.cos(q), np.sin(q)
            fold = np.clip(s, 0, 1)
            if ring == 0:
                a, b = 0.091 * c, s * (0.029 if s > 0 else 0.045)
                height = np.sqrt(max(BALL**2 - a * a - b * b, 0)) + 0.007
                at = eye + front * a + up * b + gaze * height
            else:
                reach, rise = ((0.111, 0.014 + 0.028 * fold), (0.152, 0.008 + 0.018 * fold), (0.22, -0.012))[ring - 1]
                at = eye + front * c * reach * 1.1 + up * s * reach
                t = surface(points, faces, at + gaze * 0.4, -gaze)
                floor = 0.4 - t if t is not None and t < 0.6 else 0.0
                if ring == 1:
                    floor = max(floor, np.sqrt(max(BALL**2 - reach**2, 0)) - 0.004, 0.022)
                at = at + gaze * (floor + rise)
            out.append(at)
    for r in range(3):
        for k in range(n):
            a, b = r * n + k, r * n + (k + 1) % n
            tri += [(a, a + n, b), (b, a + n, b + n)]
    out, tri = np.array(out), np.array(tri)
    a, b, c = (out[tri[:, i]] for i in range(3))
    if (np.cross(b - a, c - a) @ gaze).sum() < 0:
        tri = tri[:, ::-1]
    return out, tri


def nose(sides=16):
    """A thick soft rim on the end of the trunk around the sunken nostrils."""
    way = FACING / np.linalg.norm(FACING)
    rows = [(-0.19, 0.11), (-0.085, 0.142), (-0.01, 0.17), (0.045, 0.163), (0.068, 0.128), (0.03, 0.082), (0.012, 0)]
    return tube([[*(TIP + way * a), r] for a, r in rows], sides)


def hairs(points, faces, rng):
    """Combed locks over the crown and the tail's tuft: curved, tapering blades of five faces. Returns for each face whether it
    is dark and how far along the lock its corners lie."""
    n = normals(points, faces)
    a, b, c = (points[faces[:, i]] for i in range(3))
    middle, area = (a + b + c) / 3, np.linalg.norm(np.cross(b - a, c - a), axis=1)
    way = n[faces].mean(1)
    x, y, z = middle.T
    side = np.abs(z)
    crown = (way[:, 1] > 0.5) & (side < 0.2) & (y > 2.55) & (x > 0.95) & (x < 1.6)
    tuft = (x < -1.38) & (y < 0.98) & (side < 0.25)
    along = np.array([0, 0, 0.36, 0.36, 0.72, 0.72, 1])
    out = []
    for where, count, long, broad, dark in ((crown, 72, (0.24, 0.42), 0.0125, 0), (tuft, 14, (0.12, 0.24), 0.018, 1)):
        pick = rng.choice(len(faces), count, p=where * area / (where * area).sum())
        s, t = rng.random((2, count, 1))
        s, t = np.where(s + t > 1, 1 - s, s), np.where(s + t > 1, 1 - t, t)
        root = a[pick] * (1 - s - t) + b[pick] * s + c[pick] * t
        up = way[pick] / np.linalg.norm(way[pick], axis=1, keepdims=True)
        if dark:
            comb, lift = np.array([0, -1.0, 0]) + rng.normal(0, 0.12, (count, 3)), 0.25
        else:
            # Swept back from the forehead in loose waves, a little to each side; a few stand up in the light.
            comb = np.array([-1.0, 0, 0]) + 0.35 * np.sin(root[:, :1] * 9 + root[:, 2:] * 14) * [0, 0, 1] + np.sign(root[:, 2:]) * [0, 0, 0.2]
            lift = rng.uniform(0.08, 0.24, (count, 1)) + 0.2 * (rng.random((count, 1)) > 0.88)
        comb -= up * (comb * up).sum(1, keepdims=True)
        comb /= np.linalg.norm(comb, axis=1, keepdims=True)
        across = np.cross(comb, up)
        length = rng.uniform(*long, (count, 1))
        curl = across * rng.normal(0, 0.09, (count, 1)) + (0 if dark else across * 0.1 * np.sin(root[:, :1] * 11))
        rows = [root - up * 0.01 + (comb * k + up * lift * np.sin(k * 2.5) * 0.6 + curl * k * k * 2) * length for k in (0, 0.36, 0.72, 1)]
        wide = across + up * rng.normal(0, 0.3, (count, 1))
        wide *= broad / np.linalg.norm(wide, axis=1, keepdims=True)
        blade = [rows[0] - wide, rows[0] + wide, rows[1] - wide * 0.95, rows[1] + wide * 0.95, rows[2] - wide * 0.6, rows[2] + wide * 0.6, rows[3]]
        out.append((np.stack(blade, 1).reshape(-1, 3), faces[pick, 0], up, np.full(count, dark)))
    points, joint, shade, dark = (np.concatenate(k) for k in zip(*out))
    strip = np.array([[0, 1, 2], [2, 1, 3], [2, 3, 4], [4, 3, 5], [4, 5, 6]])
    faces = (np.arange(len(joint))[:, None, None] * 7 + strip).reshape(-1, 3)
    tint = np.column_stack([np.repeat(dark, 5), np.tile(along[strip], (len(joint), 1))])
    return points, faces, np.repeat(joint, 7), np.repeat(shade, 7, axis=0), tint


def worth(at):
    """The outlines of ears, forehead and trunk keep their edges longer, the tail all of them."""
    ear = (np.abs(at[:, 2]) > 0.62) & (at[:, 0] < 1.25) & (at[:, 1] > 1.45)
    crown = (np.abs(at[:, 2]) < 0.25) & (at[:, 0] > 1.1) & (at[:, 1] > 2.3)
    return np.where(at[:, 0] < -1, 100, np.where(ear, 4.5, np.where(crown, 1.8, 1.0)))


def build(points, faces, uv, indices, weights, names, lod, budget, sails=()):
    """The finished surface with the kind of every face, its shading normals and the tint of the hair blades."""
    if lod == 0:
        points = rounded(points, faces)
        # The scanned tusks end in torn stumps and the scanned teeth are loose shards.
        m = points[faces].mean(1)
        off, s = along(m * [1, 1, 0] + np.abs(m) * [0, 0, 1], TUSK[:, :3])
        gone = (off < 0.17) & (s > 0.31) & (np.abs(m[:, 2]) > 0.26)
        gone |= (np.abs(m[:, 2]) < 0.26) & (m[:, 0] > 1.84) & (m[:, 1] > 1.48) & (m[:, 1] < 1.71)
        gone |= (np.abs(m[:, 2]) > 0.24) & (np.abs(m[:, 2]) < 0.54) & (m[:, 0] > 1.7) & (m[:, 0] < 2.05) & (m[:, 1] > 1.42) & (m[:, 1] < 1.77)
        gone |= (off < 0.135) & (m[:, 1] < 1.85) & (m[:, 0] > 1.7)
        # Shards hang around the corner of the mouth, where the pad of cheek goes.
        gone |= (np.abs(m[:, 2]) > 0.26) & (m[:, 0] > 1.6) & (m[:, 0] < 1.73) & (m[:, 1] > 1.66) & (m[:, 1] < 1.93)
        # The donor's closed trunk tip would poke through the open one.
        way = FACING / np.linalg.norm(FACING)
        ahead = (points[faces] - TIP) @ way
        gone |= (ahead.max(1) > -0.03) & (np.linalg.norm(np.cross(m - TIP, way), axis=1) < 0.17) & (m[:, 1] > 2.88)
        faces, uv = faces[~gone], uv[~gone]
        # What the cuts leave around each tusk hangs in splinters: draw their rims in.
        edges = np.sort(np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]]), axis=1)
        single, count = np.unique(edges, axis=0, return_counts=True)
        rim = np.zeros(len(points), bool)
        rim[single[count == 1]] = True
        x, y, z = points.T
        rim[faces[rim[faces].any(1)]] = True
        points = membrane(points, faces, 0.6 * rim * ((x > 1.62) & (x < 2.05) & (y > 1.6) & (y < 2.05) & (np.abs(z) > 0.3)), 25)
        indices, weights = hang_trunk(points, indices, weights, names)
        dense = np.zeros((len(points), len(names)))
        np.put_along_axis(dense, indices, weights, 1)
        dense[:, names.index("head")] += dense[:, names.index("jaw")]
        dense[:, names.index("jaw")] = 0
        share = hinge(points)[:, None]
        dense *= 1 - share
        dense[:, [names.index("jaw")]] += share
        indices = np.argsort(-dense, axis=1)[:, :3]
        weights = np.take_along_axis(dense, indices, 1)
        weights /= weights.sum(1, keepdims=True)
        points = shut(points, share[:, 0])
        # The flank under the ear is no part of the ear, or `spread` pulls it out into a shelf and every flap drags it along.
        x, y, z = points[:, 0], points[:, 1], np.abs(points[:, 2])
        under = ease((0.76 - 0.1 * ease((y - 1.75) / 0.25) - z) / 0.06) * ease((0.95 - x) / 0.25) * ease((2.45 + 0.25 * ease((0.45 - x) / 0.3) - y) / 0.2)
        lobes = dense[:, [names.index("earL"), names.index("earR")]]
        free = lobes * (1 - under)[:, None]
        # Where the scan fused the back of the ear to the shoulder, the skin between them gives way evenly.
        fused = ease((x - 0.3) / 0.15) * ease((1.05 - x) / 0.15) * ease((2.65 - y) / 0.15) * ease((y - 1.3) / 0.1)
        free = membrane(free, faces, 0.7 * fused, 14)
        dense[:, names.index("body")] += (lobes - free).sum(1)
        dense[:, [names.index("earL"), names.index("earR")]] = free
        dense = np.maximum(dense, 0)
        # The barrel between the legs is the body's: hung on the legs, the belly stretched whenever they parted.
        barrel = ease((0.6 - np.abs(x - 0.04)) / 0.42) * ease((y - 0.7) / 0.15)
        limbs = [names.index(k) for k in names if k[:3] in ("arm", "leg", "for", "shi")]
        moved = dense[:, limbs] * barrel[:, None]
        dense[:, limbs] -= moved
        dense[:, names.index("body")] += moved.sum(1)
        seams = ease((1.0 - np.abs(x - 0.04)) / 0.2) * ease((y - 0.75) / 0.15) * ease((2.5 - y) / 0.2) * (np.abs(x - 0.04) < 1)
        dense = membrane(dense, faces, 0.7 * seams, 16)
        # Softer ankles for the folded legs of a kneeling body.
        dense = membrane(dense, faces, 0.6 * ease((y - 0.14) / 0.1) * ease((0.8 - y) / 0.15) * (x > 0.2), 8)
        indices = np.argsort(-dense, axis=1)[:, :3]
        weights = np.take_along_axis(dense, indices, 1)
        weights /= weights.sum(1, keepdims=True)
        ear = dense[:, names.index("earL")] + dense[:, names.index("earR")]
        # The scan's flat brow slopes away; a healthy one is domed.
        x, y, z = points.T
        dome = np.exp(-(((x - 1.46) / 0.34) ** 2) - ((z / 0.33) ** 2)) * ease((y - 2.38) / 0.35) * (1 - ear)
        points = points + dome[:, None] * [0.12, 0.2, 0]
        # And the forehead bulges out over the eyes before it runs into the trunk.
        x, y, z = points.T
        brow = np.exp(-(((x - 1.62) / 0.24) ** 2) - ((y - 2.7) / 0.27) ** 2 - ((z / 0.36) ** 2)) * (1 - ear)
        points = points + brow[:, None] * [0.13, 0.09, 0]
        # Front and back of an ear open out together.
        near = cKDTree(points).query(points, k=14)[1]
        points = fan(spread(points, ear[near].mean(1)), ear[near].mean(1))
        # The front corner of the hem ends round, not in a spike.
        x, y, z = points[:, 0], points[:, 1], np.abs(points[:, 2])
        hem = ease((0.32 - np.hypot(x - 1.0, y - 1.5)) / 0.12) * ease((z - 0.58) / 0.1)
        hem = np.maximum(hem, ease((0.27 - np.hypot(x - 1.15, y - 1.42)) / 0.14) * ease((z - 0.33) / 0.1))
        points = membrane(points, faces, 0.8 * hem, 30)
        dense = made.hang(dense, names)
        # The nape gives way evenly between skull, ears and withers.
        nape = ease((y - 2.02) / 0.12) * ease((x - 0.1) / 0.15) * ease((1.05 - x) / 0.2) * ease((0.72 - np.abs(z)) / 0.15)
        dense = membrane(dense, faces, 0.7 * nape, 40)
        # So does the crook where the trunk rises.
        crook = ease((0.3 - np.hypot(x - 2.12, y - 2.28)) / 0.15)
        dense = membrane(dense, faces, 0.6 * crook, 10)
        # Head, ears and tail are the scan's; everything below the neck is one new skin.
        part = lambda joints: dense[:, [names.index(k) for k in joints]].sum(1)
        skull, tail = part(("head", "neck", "earL", "earR", "jaw", "trunk", "trunkTip")), part(("tail",))
        fresh = torso.skin(points, dense, names, SKIN)
        x, y, z = points.T
        lobe = part(("earL", "earR"))
        hem = np.maximum(ease((1.52 - x) / 0.2) * ease((2.0 - y) / 0.2), ease((0.95 - x) / 0.2) * ease((y - 2.0) / 0.1)) * ease((0.35 - lobe) / 0.25)
        points = torso.tuck(points, hem)
        dense += (torso.neck(points, dense, names) - dense) * hem[:, None]
        kept = ((skull > 0.35) & (x > 0.5) | (lobe > 0.12))[faces].all(1)
        kept &= ~(tail > 0.1)[faces].any(1)
        # What still ties an ear to the shoulder would tear when the head moves; the new lobe hides the gap.
        tied = 1 - part(("head", "earL", "earR", "jaw", "trunk", "trunkTip"))
        away = (lobe[faces].max(1) > 0.3) & (y[faces].max(1) < 1.95)
        kept &= ~(away & (np.ptp(tied[faces], axis=1) > 0.3))
        faces, uv = faces[kept], uv[kept]
        # A round tail in place of the scan's flat strip.
        p, f = tube(TAIL, 7)
        faces, uv = np.concatenate([faces, f + len(points)]), np.concatenate([uv, np.zeros((len(f), 3, 2))])
        points, share = np.concatenate([points, p]), np.zeros((len(p), len(names)))
        share[:, names.index("tail")] = ease((-1.2 - p[:, 0]) / 0.2)
        share[:, names.index("hip")] = 1 - share[:, names.index("tail")]
        dense = np.concatenate([dense, share])
        indices = np.argsort(-dense, axis=1)[:, :3]
        weights = np.take_along_axis(dense, indices, 1)
        weights /= weights.sum(1, keepdims=True)
        lobes = []
        for side in (-1, 1):
            points, sheet = made.lobe(points, dense, names, side)
            lobes.append(sheet)
        parts = [(BODY, *fresh[:3])] + [(BODY, *k) for k in lobes] + [(NAIL, *k) for k in ((p, f, s) for p, f, s, _ in torso.horn(names))]
    extra = [(*k, BODY) for k in sails]
    if lod == 0:
        extra += [(p, f, share, kind) for kind, p, f, share in parts]
    if lod:
        # Far away the tail is three plain sides: the simplifier would pinch it off.
        rows = TAIL[[1, 3, 5, 7, 9]] if lod == 1 else TAIL[[1, 4, 7, 9]]
        extra.append((*tube(rows * [1, 1, 1, (1.15, 1.5)[lod - 1]], 3), "tail", BODY))
    for side in (-1, 1):
        rows = (TUSKS if lod else ROUND).copy()
        rows[:, 2] *= side
        if lod:
            rows = rows[[1, 2, 4, 6, 8]] if lod == 1 else rows[[1, 4, 8]]
            rows[:, 3] *= (1, 1.15, 1.3)[lod]
        extra.append((*tube(rows, (12, 4, 3)[lod]), "head", IVORY))
        if lod == 0:
            extra.append((*made.muzzle(side), "head", GUM))
            extra += [(p, f, "head", IVORY) for p, f in made.horns(side)]
            extra.append((*socket(points, faces, side), "head", LID))
    if lod == 0:
        rows = [[1.4, 1.78, 0, 0.2, 0.29], [1.56, 1.61, 0, 0.15, 0.285], [1.73, 1.47, 0, 0.11, 0.25], [1.86, 1.41, 0, 0.075, 0.195], [1.95, 1.4, 0, 0.05, 0.115], [1.985, 1.41, 0, 0, 0]]
        p, f = tube(rows, 10)
        extra.append((shut(p, ease((p[:, 0] - 1.42) / 0.24)), f, "jaw", JAW))
        # The roof of the mouth, behind the gaps the donor's teeth left.
        roof = [[1.42, 1.9, 0, 0.08, 0.24], [1.62, 1.86, 0, 0.08, 0.29], [1.82, 1.83, 0, 0.075, 0.29], [1.98, 1.85, 0, 0.07, 0.24], [2.1, 1.9, 0, 0.08, 0.18], [2.2, 1.95, 0, 0, 0]]
        extra.append((*tube(roof, 8), "head", PALATE))
        tongue = [[1.55, 1.72, 0, 0.05, 0.13], [1.68, 1.64, 0, 0.055, 0.15], [1.8, 1.565, 0, 0.05, 0.13], [1.89, 1.54, 0, 0.03, 0.08], [1.92, 1.54, 0, 0, 0]]
        p, f = tube(tongue, 7)
        extra.append((shut(p, np.ones(len(p))), f, "jaw", TONGUE))
        extra.append((*nose(), "trunkTip", NOSE))
    tint = np.zeros((0, 4))
    grown = 430 if lod == 0 else 0
    if lod == 0:
        points, faces, uv = thin(points, faces, uv, budget - sum(len(e[1]) for e in extra) - grown, worth)
    kinds = np.zeros(len(faces), int)
    scanned = len(points)
    custom = None
    if grown:
        p, f, root, custom, tint = hairs(points, faces, np.random.default_rng(7))
        extra.append((p, f, root, HAIR))
    for p, f, joint, kind in extra:
        base = len(points)
        points, faces = np.concatenate([points, p]), np.concatenate([faces, f + base])
        # The lobes of the ears are marked by a place on the scan's map: the picture may paint them.
        uv = np.concatenate([uv, np.full((len(f), 3, 2), 0.5 * (lod == 0 and any(p is k[0] for k in lobes)))])
        kinds = np.append(kinds, np.full(len(f), kind))
        if isinstance(joint, str):
            row = np.tile([names.index(joint), names.index("head"), 0], (len(p), 1))
            hold = ease((p[:, 0] - 1.42) / 0.24) if kind == JAW else np.ones(len(p))
            share = np.column_stack([hold, 1 - hold, np.zeros(len(p))])
        elif np.ndim(joint) == 2:
            row = np.argsort(-joint, axis=1)[:, :3]
            share = np.take_along_axis(joint, row, 1)
            share /= share.sum(1, keepdims=True)
        else:
            row, share = indices[joint], weights[joint]
        indices, weights = np.concatenate([indices, row]), np.concatenate([weights, share])
    used, faces = np.unique(faces, return_inverse=True)
    faces = faces.reshape(-1, 3)
    shade = normals(points[used], faces)
    if lod == 0:
        claw = np.unique(faces[kinds == NAIL])
        shade[claw] = np.concatenate([way for *_, way in torso.horn(names)])
        shade[claw] /= np.linalg.norm(shade[claw], axis=1, keepdims=True)
    if lod:
        # Far away lobe and ear light as one sheet, or the lobe stands out as a paler patch.
        ear = np.isin(indices[used], [names.index("earL"), names.index("earR")])
        sail = np.flatnonzero((ear * weights[used]).sum(1) > 0.4)
        spot, own = points[used][sail], shade[sail]
        pull = np.exp(-((np.linalg.norm(spot[:, None] - spot[None], axis=2) / 0.4) ** 2)) * np.maximum(own @ own.T, 0) * (spot[:, None, 2] * spot[None, :, 2] > 0)
        shade[sail] = pull @ own
        shade[sail] /= np.maximum(np.linalg.norm(shade[sail], axis=1, keepdims=True), 1e-9)
    # The gathered skin lights as part of the hide it grows from.
    lid = np.unique(faces[kinds == LID])
    if len(lid):
        hide = np.unique(faces[kinds == BODY])
        spot = points[used]
        near = np.argmin(((spot[lid][:, None] - spot[hide][None]) ** 2).sum(2), axis=1)
        ring = np.tile(np.repeat([0.0, 0.0, 0.25, 1.0], 12), 2)[:, None]
        shade[lid] = shade[lid] * (1 - ring) + shade[hide[near]] * ring
    if lod == 0:
        spot = points[used]
        # The new skin lights by its own round form, and so does the scan where the two meet.
        first = scanned + len(fresh[0])
        mine = (used >= scanned) & (used < first)
        shade[mine] = fresh[3][used[mine] - scanned]
        old = np.flatnonzero(used < scanned)
        away, near = cKDTree(fresh[0]).query(spot[old])
        lobe = np.isin(indices[used[old], 0], [names.index("earL"), names.index("earR")])
        share = (np.clip(1.4 - away / 0.09, 0, 1) * ~lobe)[:, None]
        shade[old] += (fresh[3][near] - shade[old]) * share
        shade /= np.maximum(np.linalg.norm(shade, axis=1, keepdims=True), 1e-9)
        # The lobes run on from the lining of the scan.
        count = len(lobes[0][0])
        sheet = np.flatnonzero((used >= first) & (used < first + 2 * count))
        ring, step = np.divmod((used[sheet] - first) % count, made.STEPS)
        end = np.minimum(step, made.STEPS - 1 - step)
        share = np.maximum(np.array([1, 0.75, 0.25, 0, 0, 0, 0, 0, 1])[ring], np.array([1, 0.7, 0.3, 0])[np.minimum(end, 3)] * (ring < 4))[:, None]
        front = old[lobe & (np.abs(shade[old][:, 2]) > 0.3) & (shade[old][:, 0] > -0.1)]
        away, near = cKDTree(spot[front]).query(spot[sheet], k=12)
        pull = np.exp(-((away / 0.12) ** 2)) + 1e-9
        shade[sheet] += ((shade[front][near] * pull[..., None]).sum(1) / pull.sum(1, keepdims=True) - shade[sheet]) * share
        # Around the joint sheet and scan light as one surface: the torn hem below it left a dark smudge.
        both = np.concatenate([front, sheet[ring < 4]])
        away, near = cKDTree(spot[both]).query(spot[both], k=14)
        pull = np.exp(-((away / 0.09) ** 2)) * ((spot[both][near][..., 2] * spot[both][:, None, 2]) > 0)
        even = (shade[both][near] * pull[..., None]).sum(1) / pull.sum(1, keepdims=True)
        close = np.clip(1.6 - cKDTree(spot[sheet]).query(spot[both])[0] / 0.1, 0, 1)
        shade[both] += (even - shade[both]) * close[:, None]
        shade /= np.maximum(np.linalg.norm(shade, axis=1, keepdims=True), 1e-9)
    # So does the lip around each tusk, all but its rim.
    lip = np.unique(faces[kinds == GUM])
    if len(lip):
        spot = points[used]
        away, near = cKDTree(spot[hide]).query(spot[lip])
        share = 0.9 * np.maximum(np.clip((spot[lip][:, 1] - 1.78) / 0.12, 0, 1), np.clip(1.6 - away / 0.12, 0, 1) * (spot[lip][:, 0] < 1.7))[:, None]
        shade[lip] = shade[lip] * (1 - share) + shade[hide[near]] * share
    # The open end of the trunk is one soft disc.
    disc = np.unique(faces[kinds == NOSE])
    if len(disc):
        way = FACING / np.linalg.norm(FACING)
        off = points[used][disc] - TIP
        level = 0.6 * np.clip((0.15 - np.linalg.norm(np.cross(off, way), axis=1)) / 0.05, 0, 1) * (off @ way > 0.02)
        shade[disc] += (way - shade[disc]) * level[:, None]
    if custom is not None:
        shade[-len(custom):] = custom
    print("elephant lod", lod, np.bincount(kinds).tolist(), len(faces))
    return points[used], faces, uv, indices[used], weights[used], kinds, shade, tint
