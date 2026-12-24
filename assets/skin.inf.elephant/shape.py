"""Shapes the infected elephant's fitted scan before paint.py colours it (x forward, y up, z to its right).

Rounds off the torn shell edges of the scan, hangs the trunk on its own two joints, and replaces what the scan
could not hold: tusks, metal teeth, the lower jaw, the skin around the eyes and a rim of hair.
"""

import numpy as np

# Where each eye ball sits, and the way it looks (right eye; mirror z for the left).
GAZE = np.array([0.67, 0.12, 0.733]) / np.linalg.norm([0.67, 0.12, 0.733])
EYE = np.array([1.755, 2.335, 0.4]) - 0.036 * GAZE
BALL = 0.086
# Joints of the trunk; soles.py writes the same ones into the rig.
TRUNK, TRUNK_TIP = np.array([1.86, 2.1, 0.0]), np.array([2.5, 2.2, 0.0])
# The trunk's middle line from the face to its tip.
CURVE = np.array([[1.75, 2.12], [2.0, 2.05], [2.25, 2.0], [2.43, 2.12], [2.5, 2.3], [2.47, 2.55], [2.38, 2.75], [2.29, 2.95], [2.3, 3.15]])
# Middle line, half width of a tusk.
TUSK = np.array([
    [1.74, 1.99, 0.35, 0.05], [1.79, 1.88, 0.37, 0.088], [1.865, 1.73, 0.396, 0.102], [1.99, 1.575, 0.405, 0.09],
    [2.19, 1.53, 0.4, 0.067], [2.35, 1.525, 0.39, 0.055], [2.49, 1.575, 0.375, 0.039], [2.57, 1.645, 0.365, 0.021], [2.592, 1.675, 0.362, 0.0],
])
BODY, LID, TOOTH, IVORY, JAW, HAIR, GUM = range(7)


def ease(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def normals(points, faces):
    # Smooth across split vertices.
    _, weld = np.unique(points.round(5), axis=0, return_inverse=True)
    weld = weld.ravel()
    n = np.zeros((weld.max() + 1, 3))
    cross = np.cross(points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]])
    for k in range(3):
        np.add.at(n, weld[faces[:, k]], cross)
    n = n[weld]
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def along(p, line):
    """Distance from a polyline and the place along it (0..1)."""
    step = np.linalg.norm(np.diff(line, axis=0), axis=1)
    start = np.concatenate([[0], np.cumsum(step)])
    best, place = np.full(len(p), 1e9), np.zeros(len(p))
    for i, length in enumerate(step):
        d = (line[i + 1] - line[i]) / length
        t = np.clip((p - line[i]) @ d, 0, length)
        off = np.linalg.norm(p - line[i] - t[:, None] * d, axis=1)
        near = off < best
        best[near], place[near] = off[near], (start[i] + t[near]) / start[-1]
    return best, place


def smooth(points, faces, rounds, share):
    """Taubin smoothing: rounds shards off without shrinking the body."""
    points = points.copy()
    edges = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    edges = np.concatenate([edges, edges[:, ::-1]])
    count = np.maximum(np.bincount(edges[:, 0], minlength=len(points)), 1)[:, None]
    for i in range(rounds * 2):
        mean = np.zeros_like(points)
        np.add.at(mean, edges[:, 0], points[edges[:, 1]])
        points += (mean / count - points) * (share * (0.6 if i % 2 == 0 else -0.5))[:, None]
    return points


def rounded(points, faces):
    """Smooths shards everywhere, the shoulder flaps, belly spikes, withers and ear hems most."""
    x, y, z = points.T
    share = np.full(len(points), 0.35)
    near = lambda a, b, r, soft=0.12: np.clip((r - np.hypot(x - a, y - b)) / soft, 0, 1)
    side = np.abs(z)
    share = np.maximum(share, near(0.42, 1.55, 0.42) * (side > 0.3))
    share = np.maximum(share, np.clip((1.25 - y) / 0.15, 0, 1) * np.clip((0.5 - side) / 0.1, 0, 1) * (y > 0.65))
    share = np.maximum(share, near(1.95, 1.95, 0.26) * (side > 0.1))
    ears = (side > 0.62) & (x > -0.1) & (x < 1.15) & (y > 1.4)
    share = np.maximum(share, 0.9 * ears)
    share = np.maximum(share, (x > 0.1) * (x < 1.4) * (y > 2.5) * (side < 0.45) * 1.0)
    share[y < 0.35] = 0.15
    return smooth(points, faces, 7, share)


def surface(points, faces, origin, way):
    """First hide met by a ray from outside."""
    a, b, c = (points[faces[:, i]] for i in range(3))
    e, f = b - a, c - a
    h = np.cross(way, f)
    det = (e * h).sum(1)
    det = np.where(np.abs(det) < 1e-12, 1e-12, det)
    s = origin - a
    u = (s * h).sum(1) / det
    q = np.cross(s, e)
    v = (q @ way) / det
    t = (f * q).sum(1) / det
    hit = (u >= -1e-3) & (v >= -1e-3) & (u + v <= 1.002) & (t > 0)
    return t[hit].min() if hit.any() else None


def tube(rows, sides, squash=1.0):
    """Rings around a middle line, closed to a point where the radius is 0. rows: x, y, z, radius[, radius z]."""
    rows = np.asarray(rows, float)
    line = rows[:, :3]
    points, faces, previous = [], [], None
    for i, row in enumerate(rows):
        d = line[min(i + 1, len(rows) - 1)] - line[max(i - 1, 0)]
        d /= np.linalg.norm(d)
        across = np.array([0, 0, 1.0]) - d * d[2]
        across /= np.linalg.norm(across)
        up = np.cross(across, d)
        width = row[4] if len(row) > 4 else row[3]
        ring = []
        for k in range(sides if row[3] else 1):
            q = 2 * np.pi * (k + 0.5) / sides
            ring.append(len(points))
            points.append(row[:3] + up * np.sin(q) * row[3] * squash + across * np.cos(q) * width)
        if previous:
            for k in range(sides):
                a, b = previous[k % len(previous)], previous[(k + 1) % len(previous)]
                c, e = ring[k % len(ring)], ring[(k + 1) % len(ring)]
                if a != b:
                    faces.append((a, b, c))
                if c != e:
                    faces.append((b, e, c))
        previous = ring
    points, faces = np.array(points), np.array(faces)
    a, b, c = (points[faces[:, i]] for i in range(3))
    middle = (a + b + c) / 3
    core = line[np.argmin(np.linalg.norm(middle[:, None] - line[None], axis=2), axis=1)]
    if (((middle - core) * np.cross(b - a, c - a)).sum(1)).sum() < 0:
        faces = faces[:, ::-1]
    return points, faces


def socket(points, faces, side):
    """Skin gathered around one eye: a heavy brow above, a soft bag below, its rim lying on the ball."""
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
            # The brow drops towards the trunk.
            brow = np.clip(s + 0.35 * c, 0, 1)
            if ring == 0:
                a, b = 0.07 * c, s * (0.05 if s > 0 else 0.056) - 0.014 * c * (s > 0)
                height = np.sqrt(max(BALL**2 - a * a - b * b, 0)) + 0.002
                at = eye + front * a + up * b + gaze * height
            else:
                reach, rise = ((0.092, 0.014 + 0.05 * brow), (0.135, 0.01 + 0.042 * brow), (0.21, -0.012))[ring - 1]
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


def ball(side, sides=10):
    """The front of one eye ball."""
    gaze, eye = GAZE * [1, 1, side], EYE * [1, 1, side]
    u = np.cross([0, 1.0, 0], gaze)
    u /= np.linalg.norm(u)
    v = np.cross(gaze, u)
    points, faces = [eye + gaze * BALL], []
    for r, angle in enumerate((0.42, 0.84, 1.25)):
        for k in range(sides):
            q = 2 * np.pi * (k + 0.5 * r) / sides
            points.append(eye + BALL * (np.cos(angle) * gaze + np.sin(angle) * (np.cos(q) * u + np.sin(q) * v)))
            a, b = 1 + r * sides + k, 1 + r * sides + (k + 1) % sides
            faces += [(0, a, b)] if r == 0 else [(a - sides, a, b - sides), (b - sides, a, b)]
    points, faces = np.array(points), np.array(faces)
    a, b, c = (points[faces[:, i]] for i in range(3))
    flip = (np.cross(b - a, c - a) * ((a + b + c) / 3 - eye)).sum(1) < 0
    faces[flip] = faces[flip][:, ::-1]
    return points, faces


def spike(at, tip, r, sides=4):
    at, tip = np.array(at, float), np.array(tip, float)
    return tube([[*at, r], [*(at * 0.45 + tip * 0.55), r * 0.62], [*tip, 0]], sides)


def thin(points, faces, uv, target, care=None):
    """Collapses edges where the hide is flat and rarely seen, until the body fits its share of the budget.
    `care` tells how much an edge at a place is worth."""
    points, faces, uv = points.copy(), faces.copy(), uv.copy()
    while len(faces) > target:
        n = normals(points, faces)
        edges = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
        a, b = points[edges[:, 0]], points[edges[:, 1]]
        middle = (a + b) / 2
        bend = 1 - (n[edges[:, 0]] * n[edges[:, 1]]).sum(1)
        cost = np.linalg.norm(a - b, axis=1) * (0.04 + bend)
        under = (middle[:, 1] < 0.03) | ((np.abs(middle[:, 2]) < 0.4) & (middle[:, 1] < 1.2) & (middle[:, 0] < 1.2))
        cost *= np.where(under, 0.3, 1) * np.where((middle[:, 0] > 1.2) & (middle[:, 1] > 1.9), 4, 1)
        if care:
            cost *= care(middle)
        used, moved, drop = set(), {}, 0
        # A batch of edges that do not touch each other's fans.
        for i in np.argsort(cost, kind="stable"):
            p, q = edges[i]
            if p in used or q in used:
                continue
            fan = np.unique(faces[(faces == p).any(1) | (faces == q).any(1)])
            if used & set(fan.tolist()):
                continue
            ring = np.intersect1d(faces[(faces == p).any(1)], faces[(faces == q).any(1)])
            if len(ring) != 4:
                continue
            used |= set(fan.tolist())
            moved[q] = p
            points[p] = points[q] = (points[p] + points[q]) / 2
            drop += 2
            if len(moved) > 60 or len(faces) - drop <= target:
                break
        if not moved:
            break
        faces = np.where(np.isin(faces, list(moved)), np.vectorize(lambda k: moved.get(k, k))(faces), faces)
        keep = (faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 2] != faces[:, 0])
        faces, uv = faces[keep], uv[keep]
    return points, faces, uv


def hang_trunk(points, indices, weights, names):
    """The scan's trunk followed one joint at its foot. Hand it over smoothly: head, trunk, trunk tip."""
    off, s = along(points[:, :2], CURVE)
    inside = (np.abs(points[:, 2]) < 0.3) & (points[:, 0] > 1.7)
    level = np.where(points[:, 1] > 2.35, points[:, 0] > 2.02, True)
    radius = 0.36 - 0.1 * s
    share = np.clip((radius - off) / 0.08, 0, 1) * inside * level
    # The chin and tusk roots below it stay with the skull.
    share *= np.clip((points[:, 1] - (1.62 + 0.2 * np.clip((2.15 - points[:, 0]) / 0.3, 0, 1))) / 0.12, 0, 1)
    # The curled tip lies well off the middle line.
    curl = (points[:, 1] > 2.62) & (points[:, 0] > 1.95) & (np.abs(points[:, 2]) < 0.3)
    share[curl] = 1
    follow, tip = ease((s - 0.06) / 0.34) * share, ease((s - 0.3) / 0.42) * share
    dense = np.zeros((len(points), len(names)))
    np.put_along_axis(dense, indices, weights, 1)
    trunk = dense[:, names.index("trunk")] + dense[:, names.index("trunkTip")]
    dense[:, names.index("head")] += trunk
    dense[:, [names.index("trunk"), names.index("trunkTip")]] = 0
    # Up the trunk nothing but its own joints may pull.
    solid = np.maximum(ease((points[:, 0] - 1.95) / 0.25), curl) * share
    dense *= (1 - solid)[:, None]
    dense[:, names.index("head")] += solid
    head = dense[:, names.index("head")] * 1.0
    dense[:, names.index("head")] = head * (1 - follow)
    dense[:, names.index("trunk")] += head * follow * (1 - tip)
    dense[:, names.index("trunkTip")] += head * follow * tip
    order = np.argsort(-dense, axis=1)[:, :3]
    value = np.take_along_axis(dense, order, 1)
    value[value < 0.02] = 0
    return order, value / value.sum(1, keepdims=True)


def hinge(points):
    """How far the lower jaw carries a point: the whole lip and chin, fading out at the throat."""
    x, y, z = points.T
    below = ease((1.9 - 1.0 * (x - 1.55) - y) / 0.1 + 0.3)
    return ease((x - 1.42) / 0.24) * below * np.clip((0.36 - np.abs(z)) / 0.08, 0, 1) * (y > 1.2) * (y < 1.95)


def hairs(points, faces, count, rng):
    """Single blades along the outlines: spine, brow, ear rims, backs of the legs, tail."""
    n = normals(points, faces)
    a, b, c = (points[faces[:, i]] for i in range(3))
    middle, area = (a + b + c) / 3, np.linalg.norm(np.cross(b - a, c - a), axis=1)
    way = n[faces].mean(1)
    x, y, z = middle.T
    side = np.abs(z)
    want = np.zeros(len(faces))
    want[(way[:, 1] > 0.75) & (side < 0.3) & (y > 2.2) & (x < 1.75)] = 1.0
    rim = (side > 0.5) & (x > -0.1) & (x < 1.15) & (y > 1.9) & (np.abs(way[:, 2]) < 0.62)
    want[rim] = 3.2
    want[(way[:, 0] < -0.72) & (y < 2.4) & (y > 0.4) & (side > 0.2)] = 1.0
    want[(way[:, 0] > 0.8) & (y < 1.5) & (y > 0.45) & (x < 1.5)] = 0.5
    want[(x < -1.62)] = 1.6
    want[(x > 1.4) & (y < 2.3)] = 0
    pick = rng.choice(len(faces), count, p=want * area / (want * area).sum())
    s, t = rng.random((2, count, 1))
    s, t = np.where(s + t > 1, 1 - s, s), np.where(s + t > 1, 1 - t, t)
    root = a[pick] * (1 - s - t) + b[pick] * s + c[pick] * t
    out = way[pick] / np.linalg.norm(way[pick], axis=1, keepdims=True)
    lean = np.array([-0.55, 0.1, 0]) + rng.normal(0, 0.4, (count, 3))
    grow = out + lean - out * (lean * out).sum(1, keepdims=True) * 0.6
    grow /= np.linalg.norm(grow, axis=1, keepdims=True)
    length = rng.uniform(0.04, 0.1, (count, 1))
    broad = np.cross(grow, rng.normal(size=(count, 3)))
    broad *= 0.0045 / np.linalg.norm(broad, axis=1, keepdims=True)
    root = root - out * 0.01
    blades = np.stack([root - broad, root + broad, root + grow * length], 1)
    return blades.reshape(-1, 3), np.arange(count * 3).reshape(-1, 3), faces[pick, 0], np.repeat(out, 3, axis=0)


def build(points, faces, uv, indices, weights, names, lod, budget):
    """The finished surface with the kind of every face. `uv` stays the scan's own on BODY faces."""
    if lod == 0:
        points = rounded(points, faces)
    if lod == 0:
        # The scanned tusks end in torn stumps and the scanned teeth are loose shards.
        m = points[faces].mean(1)
        line = TUSK[:, :3] * [1, 1, 1]
        off, s = along(m * [1, 1, 0] + np.abs(m) * [0, 0, 1], line)
        gone = (off < 0.17) & (s > 0.31) & (np.abs(m[:, 2]) > 0.26)
        gone |= (np.abs(m[:, 2]) < 0.26) & (m[:, 0] > 1.84) & (m[:, 1] > 1.48) & (m[:, 1] < 1.71)
        # What is left of the scanned tusk roots hangs from the cheeks as a flap.
        gone |= (np.abs(m[:, 2]) > 0.24) & (np.abs(m[:, 2]) < 0.54) & (m[:, 0] > 1.7) & (m[:, 0] < 2.05) & (m[:, 1] > 1.42) & (m[:, 1] < 1.77)
        faces, uv = faces[~gone], uv[~gone]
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
    extra = []
    for side in (-1, 1):
        rows = TUSK.copy()
        rows[:, 2] *= side
        if lod:
            rows = rows[[0, 2, 4, 6, 8]] if lod == 1 else rows[[1, 4, 8]]
            rows[:, 3] *= (1, 1.15, 1.3)[lod]
        extra.append((*tube(rows, (8, 4, 3)[lod]), "head", IVORY))
        if lod == 0:
            # A fold of skin grips the tusk where it leaves the cheek.
            fold = [[1.77, 1.93, 0.355, 0.085], [1.83, 1.81, 0.38, 0.124], [1.878, 1.715, 0.396, 0.12], [1.872, 1.73, 0.396, 0.09]]
            extra.append((*tube(np.array(fold) * [1, 1, side, 1], 9), "head", GUM))
            extra.append((*socket(points, faces, side), "head", LID))
    if lod == 0:
        # A thick lower jaw closes the gap to the throat behind the scanned lip.
        rows = [[1.4, 1.78, 0, 0.2, 0.29], [1.56, 1.61, 0, 0.15, 0.285], [1.73, 1.47, 0, 0.11, 0.255], [1.88, 1.4, 0, 0.07, 0.19], [1.95, 1.39, 0, 0, 0]]
        extra.append((*tube(rows, 8), "jaw", JAW))
        for z in (-0.12, 0.0, 0.12):
            extra.append((*spike([1.83, 1.48, z], [1.9, 1.6, z * 1.1], 0.042), "jaw", TOOTH))
        for z in (-0.16, -0.055, 0.055, 0.16):
            extra.append((*spike([1.86, 1.79, z], [1.93, 1.665, z * 1.05], 0.042), "head", TOOTH))
    left = budget - sum(len(e[1]) for e in extra)
    grown = 560 if lod == 0 else 0
    if lod == 0:
        points, faces, uv = thin(points, faces, uv, left - grown)
    kinds = np.zeros(len(faces), int)
    custom = None
    if grown:
        p, f, root, way = hairs(points, faces, grown, np.random.default_rng(7))
        extra.append((p, f, root, HAIR))
        custom = way
    for p, f, joint, kind in extra:
        base = len(points)
        points, faces = np.concatenate([points, p]), np.concatenate([faces, f + base])
        uv = np.concatenate([uv, np.zeros((len(f), 3, 2))])
        kinds = np.append(kinds, np.full(len(f), kind))
        if isinstance(joint, str):
            row = np.tile([names.index(joint), names.index("head"), 0], (len(p), 1))
            hold = ease((p[:, 0] - 1.42) / 0.24) if kind == JAW else np.ones(len(p))
            share = np.column_stack([hold, 1 - hold, np.zeros(len(p))])
        else:
            row, share = indices[np.repeat(joint, 3)], weights[np.repeat(joint, 3)]
        indices, weights = np.concatenate([indices, row]), np.concatenate([weights, share])
    used, faces = np.unique(faces, return_inverse=True)
    faces = faces.reshape(-1, 3)
    shade = normals(points[used], faces)
    # The gathered skin lights as part of the hide it grows from.
    lid = np.unique(faces[kinds == LID])
    if len(lid):
        hide = np.unique(faces[kinds == BODY])
        spot = points[used]
        near = np.argmin(((spot[lid][:, None] - spot[hide][None]) ** 2).sum(2), axis=1)
        ring = np.tile(np.repeat([0.0, 0.0, 0.25, 1.0], 12), 2)[:, None]
        shade[lid] = shade[lid] * (1 - ring) + shade[hide[near]] * ring
    if custom is not None:
        shade[-len(custom):] = custom
    print("elephant lod", lod, {k: int((kinds == i).sum()) for i, k in enumerate(("body", "lid", "tooth", "ivory", "jaw", "hair", "gum"))})
    return points[used], faces, uv, indices[used], weights[used], kinds, shade
