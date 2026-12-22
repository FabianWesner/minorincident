"""Body of the yellow-vest Alpha in the game's rest pose: x ahead, y up, z to his right, metres.

The scan (paint.py) supplies his face, fists and boots. Vest, shirt, sleeves, forearms, trousers and hair
are separate closed pieces with their own joints, so a raised arm never drags the vest along and a lost
limb leaves a closed stump.
"""

import numpy as np

BONES = ("hip", "torso", "head", "arm", "foreArm", "hand", "leg", "shin", "foot")
# The head sits low and forward between the shoulders.
HEAD_SCALE, HEAD_SHIFT = 0.89, np.array((0.10, -0.165, 0.0))
SHOULDER, ELBOW, WRIST = np.array((0.109, 1.5285, 0.425)), np.array((0.3046, 1.3575, 0.6661)), np.array((0.569, 1.4163, 0.8224))
# Chest outline: height, half width, front, back.
CHEST = np.array([
    (0.90, 0.34, 0.27, -0.31), (1.00, 0.40, 0.31, -0.40), (1.12, 0.43, 0.335, -0.455), (1.28, 0.46, 0.35, -0.475),
    (1.45, 0.49, 0.37, -0.46), (1.60, 0.50, 0.365, -0.40), (1.72, 0.47, 0.33, -0.32), (1.82, 0.40, 0.28, -0.225),
    (1.90, 0.31, 0.225, -0.13), (1.945, 0.22, 0.19, -0.05),
])


def ease(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Body:
    def __init__(self):
        self.p, self.f, self.part, self.param, self.weight = [], [], [], [], []

    def add(self, part, points, faces, param, weight):
        """`param` is (cos, sin, along) round a loft. `weight` maps bones to one value or one per point."""
        base, n = len(self.p), len(points)
        self.p += np.asarray(points, float).tolist()
        self.f += (np.asarray(faces) + base).tolist()
        self.part += [part] * n
        self.param += np.asarray(param, float).tolist()
        table = np.zeros((n, len(BONES) * 2))
        for name, value in weight.items():
            side = int(name.endswith("R"))
            table[:, BONES.index(name.rstrip("LR")) * 2 + side] = value
        self.weight += (table / table.sum(1, keepdims=True)).tolist()

    def loft(self, part, rings, weight, caps=(False, False), closed=True):
        """Skin over equal point rows. `weight` gives per bone one value for every row."""
        rings = np.asarray(rings, float)
        m, n = rings.shape[:2]
        faces = []
        for j in range(m - 1):
            for i in range(n if closed else n - 1):
                a, b = j * n + i, j * n + (i + 1) % n
                faces += [(a, b, b + n), (a, b + n, a + n)]
        points = rings.reshape(-1, 3).tolist()
        turn = np.arange(n) * 2 * np.pi / n
        param = [(np.cos(t), np.sin(t), j / (m - 1)) for j in range(m) for t in turn]
        rows = [j for j in range(m) for _ in range(n)]
        for on, j in zip(caps, (0, m - 1)):
            if on:
                points.append(rings[j].mean(0).tolist())
                param.append((0, 0, j / (m - 1)))
                rows.append(j)
                for i in range(n):
                    a, b = j * n + i, j * n + (i + 1) % n
                    faces.append((len(points) - 1, b, a) if j == 0 else (len(points) - 1, a, b))
        faces, points = np.array(faces), np.array(points)
        tri = points[faces] - points.mean(0)
        if np.einsum("ij,ij->", tri[:, 0], np.cross(tri[:, 1], tri[:, 2])) < 0:
            faces = faces[:, ::-1]
        self.add(part, points, faces, param, {k: np.broadcast_to(v, m)[rows] for k, v in weight.items()})

    def disc(self, part, centre, normal, radius, weight, sides=8, dome=0.03):
        """The raw end a lost limb leaves behind. It hides inside the limb until then."""
        normal = np.array(normal, float) / np.linalg.norm(normal)
        u = np.cross(normal, (0.3, 0.2, 1.0))
        u /= np.linalg.norm(u)
        v = np.cross(normal, u)
        t = np.arange(sides) * 2 * np.pi / sides
        rim = np.array(centre) + radius * (np.cos(t)[:, None] * u + np.sin(t)[:, None] * v)
        points = np.vstack([rim, np.array(centre) + normal * dome])
        faces = [(sides, i, (i + 1) % sides) for i in range(sides)]
        self.add(part, points, faces, [*np.column_stack([np.cos(t), np.sin(t), np.ones(sides)]), (0, 0, 0)], weight)


def ring(n, y, half, front, back, power=2.3, start=0.0):
    t = start + np.arange(n) * 2 * np.pi / n
    return outline(t, y, half, front, back, power)


def outline(t, y, half, front, back, power=2.3):
    c, s, k = np.cos(t), np.sin(t), 2 / power
    x = (front + back) / 2 + np.sign(c) * abs(c) ** k * (front - back) / 2
    return np.column_stack([x, np.broadcast_to(y, np.shape(t)), np.sign(s) * abs(s) ** k * half])


def chest(y):
    return [np.interp(y, CHEST[:, 0], CHEST[:, i]) for i in (1, 2, 3)]


def limb(rows, n, side, hint=(1.0, 0.0, 0.0)):
    """Rings square to a path: x, y, z, radius ahead, radius across."""
    rows = np.asarray(rows, float)
    # Four sides make a box: turn its faces outward and keep the girth.
    t, girth = (np.arange(4) + 0.5) * np.pi / 2 if n == 4 else np.arange(n) * 2 * np.pi / n, 1.22 if n == 4 else 1
    rings = []
    for i, (*at, ahead, across) in enumerate(rows):
        way = rows[min(i + 1, len(rows) - 1), :3] - rows[max(i - 1, 0), :3]
        way /= np.linalg.norm(way)
        u = np.array(hint) - way * (way @ np.array(hint))
        u /= np.linalg.norm(u)
        v = np.cross(way, u)
        points = np.array(at) + girth * (np.cos(t)[:, None] * u * ahead + np.sin(t)[:, None] * v * across)
        rings.append(points * (1, 1, side))
    return np.array(rings)


def swell(rings, seed, amount):
    """Uneven folds, the same on every LOD."""
    p = np.asarray(rings)
    centre = p.mean(1, keepdims=True)
    x, y, z = np.moveaxis(p, -1, 0)
    bump = np.sin(17 * x + 23 * y + seed) * np.sin(19 * z - 13 * y + 2 * seed)
    return centre + (p - centre) * (1 + amount * bump)[..., None]


def trunk(b, lod):
    n = (16, 8, 4)[lod]
    heights = [(0.97, 1.12, 1.28, 1.45, 1.6, 1.72, 1.82, 1.9, 1.945), (1.0, 1.6, 1.93), (1.0, 1.92)][lod]
    low = lambda y: 1 - ease(0.98, 1.22, y)
    y = np.array(heights)
    if lod < 2:
        b.loft("shirt", [ring(n, h, *chest(h)) for h in y], {"hip": low(y), "torso": 1 - low(y)}, (False, True))
    # Shirt tail, hanging ragged out of the vest.
    if lod == 0:
        n = 26
        torn = np.array([0.0, 0.035, 0.012, 0.05, -0.008, 0.03, 0.018, 0.042])[np.arange(n) % 8]
        rows = [ring(n, 0.915 - torn, 0.415, 0.335, -0.42), ring(n, 1.03, 0.405, 0.32, -0.415)]
        b.loft("hem", rows, {"hip": (1, 0.8), "torso": (0, 0.2)})
    # The vest: an open shell round the chest with turned edges.
    n = (23, 10, 7)[lod]
    heights = [(0.945, 1.06, 1.2, 1.36, 1.52, 1.66, 1.76, 1.85, 1.915, 1.945), (0.95, 1.28, 1.6, 1.8, 1.94), (0.95, 1.5, 1.92)][lod]
    gap = lambda h: np.interp(h, (0.94, 1.05, 1.2, 1.45, 1.62, 1.76, 1.88, 1.95), (0.15, 0.17, 0.165, 0.18, 0.205, 0.22, 0.225, 0.2))
    rows = []
    for h in heights:
        half, front, back = chest(h)
        out = (0.026, 0.034, 0.05)[lod] + 0.02 * ease(1.12, 0.96, h)
        half, front, back = half + out, front + out, back - out
        c = 2 / 2.3
        a = np.arcsin(np.clip(gap(h) / half, 0, 0.98) ** (1 / c))
        t = np.linspace(a, 2 * np.pi - a, n)
        # The front corners hang lower than the back.
        drop = 0.035 * np.maximum(np.cos(t), 0) if h < 1 else 0
        row = outline(t, h - drop, half, front, back)
        lip = row[[0, -1]] - [[0.05, 0, -0.012], [0.05, 0, 0.012]]
        rows.append(np.vstack([lip[:1], row, lip[1:]]) if lod == 0 else row)
    y = np.array(heights)
    rows, y = np.array(rows), y.tolist()
    if lod == 0:
        hem, top = rows[0].copy(), rows[-1].copy()
        hem[:, [0, 2]] *= 0.93
        top[:, [0, 2]] *= 0.9
        top[:, 1] -= 0.02
        rows, y = np.concatenate([hem[None], rows, top[None]]), [y[0], *y, y[-1]]
    y = np.array(y)
    b.loft("vest", rows, {"hip": low(y), "torso": 1 - low(y)}, (False, lod == 2), lod == 2)


def collar(b, lod):
    """Neck, and the shirt collar folded over the edge of the vest."""
    if lod == 2:
        return
    n = (12, 7)[lod]
    rows = [(0.12, 1.66, 0, 0.235, 0.255), (0.16, 1.82, 0, 0.215, 0.225), (0.22, 1.95, 0, 0.19, 0.19), (0.235, 1.985, 0, 0.175, 0.18)]
    hold = np.array((1, 1, 0.9, 0.7))
    keep = [0, 1, 2, 3] if lod == 0 else [0, 2]
    b.loft("neck", limb([rows[i] for i in keep], n, 1, (1, -0.3, 0)), {"torso": hold[keep], "head": 1 - hold[keep]})
    if lod:
        return
    b.disc("stump", (0.232, 1.98, 0), (0.25, 1, 0), 0.172, {"torso": 1}, 10)
    half = np.array([
        (0.372, 1.50, 0.055), (0.372, 1.60, 0.135), (0.33, 1.72, 0.2), (0.245, 1.83, 0.243), (0.12, 1.915, 0.245), (0.0, 1.96, 0.165), (-0.045, 1.975, 0),
    ])
    path = np.vstack([half, half[-2::-1] * (1, 1, -1)])
    rows = []
    for i, at in enumerate(path):
        k = min(i, len(path) - 1 - i)
        out = np.array((at[0] - 0.13, 0, at[2]))
        out /= np.linalg.norm(out)
        tall, fall = np.interp(k, (0, 1, 3, 6), (0.01, 0.05, 0.055, 0.045)), np.interp(k, (0, 1, 2, 4, 6), (0.03, 0.12, 0.085, 0.06, 0.06))
        up = np.array((-0.15, 1, 0))
        rows.append([at - 0.02 * out, at - 0.004 * out + up * tall, at + 0.022 * out + up * tall * 0.9, at + (0.062 if k > 1 else 0.03) * out - (0, fall, 0) + np.array((0, 0, np.sign(at[2]) * 0.05 * (k == 1)))])
    rows = np.array(rows)
    b.loft("collar", rows, {"torso": 1}, (True, True))


def arm(b, side, lod):
    s = "R" if side > 0 else "L"
    n = (16, 6, 4)[lod]
    rows = np.array([
        (0.00, 1.61, 0.25, 0.23, 0.23), (0.045, 1.625, 0.36, 0.285, 0.285), (0.09, 1.615, 0.475, 0.305, 0.30), (0.15, 1.555, 0.57, 0.295, 0.285),
        (0.21, 1.475, 0.63, 0.265, 0.26), (0.262, 1.405, 0.66, 0.243, 0.243), (0.275, 1.392, 0.662, 0.2, 0.2),
    ])
    pull = np.array((0, 0.35, 0.86, 1, 1, 0.93, 0.93))
    keep = [range(7), (1, 2, 4, 6), (0, 2, 6)][lod]
    rows, pull = rows[list(keep)], pull[list(keep)]
    rings = swell(limb(rows, n, side, (0.6, 1, 0)), 1.0, 0.03)
    if lod == 0:
        # Ragged cuff.
        way = (ELBOW - SHOULDER) * (1, 1, side)
        way /= np.linalg.norm(way)
        rings[-2] += way * np.resize([0.03, -0.02, 0.012, -0.03, 0.036, -0.008], n)[:, None]
    last = np.where(np.array(keep) >= 5, 0.07, 0)
    b.loft("sleeve", rings, {"torso": 1 - pull, "arm" + s: pull - last * (pull > 0.9), "foreArm" + s: last}, (False, lod < 2))
    if lod == 0:
        b.disc("stump", (0.10, 1.60, 0.53 * side), (0.25, -0.1, side), 0.255, {"torso": 1}, 11, 0.05)
    # A forearm as thick as a leg.
    rows = np.array([
        (0.215, 1.45, 0.62, 0.18, 0.18), (0.285, 1.375, 0.665, 0.205, 0.205), (0.35, 1.357, 0.70, 0.222, 0.215), (0.425, 1.375, 0.745, 0.232, 0.22),
        (0.50, 1.395, 0.79, 0.218, 0.205), (0.565, 1.41, 0.825, 0.19, 0.178), (0.60, 1.415, 0.845, 0.135, 0.13),
    ])
    fore = np.ones(7) if lod == 0 else np.array((0, 0.45, 0.88, 1, 1, 1, 1))
    keep = [range(7), (0, 1, 3, 5), (1, 5)][lod]
    n = (12, 5, 4)[lod]
    rings = swell(limb(rows[list(keep)], n, side, (0, 1, 0)), 4.0, 0.035)
    b.loft("arm", rings, {"arm" + s: 1 - fore[list(keep)], "foreArm" + s: fore[list(keep)]}, (lod == 0, lod == 0))
    if lod == 0:
        b.disc("stump", (0.605, 1.417, 0.847 * side), (0.846, 0.189, 0.5 * side), 0.138, {"foreArm" + s: 1}, 9, 0.04)
        b.disc("stump", (0.255, 1.41, 0.652 * side), (0.6, -0.5, 0.6 * side), 0.175, {"arm" + s: 1}, 10, 0.05)


def leg(b, side, lod):
    s = "R" if side > 0 else "L"
    n = (13, 6, 4)[lod]
    # x, y, z, radius ahead, radius across; then hip, leg and shin shares.
    rows = np.array([
        (-0.045, 1.00, 0.165, 0.27, 0.21, 1, 0, 0), (-0.02, 0.90, 0.205, 0.32, 0.25, 0.6, 0.4, 0), (0.04, 0.79, 0.245, 0.325, 0.265, 0.12, 0.88, 0),
        (0.105, 0.68, 0.275, 0.305, 0.26, 0, 1, 0), (0.155, 0.585, 0.30, 0.285, 0.255, 0, 0.7, 0.3), (0.15, 0.505, 0.318, 0.27, 0.245, 0, 0.3, 0.7),
        (0.07, 0.44, 0.335, 0.25, 0.22, 0, 0.05, 0.95), (0.02, 0.40, 0.343, 0.275, 0.237, 0, 0, 1), (-0.025, 0.34, 0.352, 0.275, 0.225, 0, 0, 1), (-0.025, 0.32, 0.352, 0.225, 0.18, 0, 0, 1),
    ])
    keep = [range(10), (0, 2, 4, 6, 8), (0, 4, 8)][lod]
    rows = rows[list(keep)]
    t = (np.arange(n) + 0.5 * (n == 4)) * 2 * np.pi / n
    rings = []
    for x, y, z, ahead, across, *_ in rows:
        ahead, across = ahead * (1.2 if n == 4 else 1), across * (1.2 if n == 4 else 1)
        c, k = np.cos(t), np.sin(t)
        # Rings tip with the thigh, so the knee stays round.
        rings.append(np.column_stack([x + c * ahead, y - 0.10 * c * ease(1.0, 0.8, y) * ease(0.3, 0.55, y) + (0.012 * np.sin(3 * t) + 0.035 * np.minimum(c, 0)) * ease(0.42, 0.34, y), (z + k * across) * side]))
    rings = swell(rings, 2.0 + side, 0.03)
    # Cloth sags over the boot in one deep fold.
    b.loft("trousers", rings, {"hip": rows[:, 5], "leg" + s: rows[:, 6], "shin" + s: rows[:, 7]}, (False, lod < 2))
    if lod:
        return
    b.disc("stump", (0.02, 0.86, 0.22 * side), (0.2, -1, 0.15 * side), 0.2, {"hip": 1})
    b.disc("stump", (0.15, 0.56, 0.305 * side), (0.1, -1, 0.05 * side), 0.21, {"leg" + s: 1})


def seat(b, lod):
    n = (14, 7, 5)[lod]
    rows = [(0.77, 0.15, 0.13, -0.2), (0.83, 0.3, 0.22, -0.33), (0.92, 0.38, 0.285, -0.40), (1.02, 0.385, 0.29, -0.40)]
    b.loft("trousers", [ring(n, *r) for r in (rows if lod == 0 else [rows[1], rows[3]])], {"hip": 1}, (True, False))


# Locks in scan head space: root, two bends and tip as x, y, z, then the half width and the sideways wave.
LOCKS = [
    # Fringe, swept to his right over the brow.
    [(0.27, 2.38, -0.12), (0.42, 2.43, -0.12), (0.475, 2.38, -0.05), (0.475, 2.33, 0.035), 0.057, 0.018],
    [(0.27, 2.4, -0.04), (0.43, 2.46, -0.02), (0.5, 2.42, 0.06), (0.5, 2.375, 0.15), 0.062, 0.020],
    [(0.27, 2.38, 0.07), (0.4, 2.43, 0.11), (0.445, 2.38, 0.185), (0.435, 2.31, 0.225), 0.057, -0.018],
    [(0.25, 2.35, -0.17), (0.37, 2.38, -0.2), (0.43, 2.33, -0.185), (0.45, 2.275, -0.095), 0.051, 0.016],
    [(0.3, 2.35, 0.01), (0.43, 2.38, 0.02), (0.465, 2.34, 0.04), (0.47, 2.29, 0.09), 0.037, 0.012],
    [(0.21, 2.34, 0.15), (0.31, 2.36, 0.215), (0.335, 2.3, 0.25), (0.325, 2.225, 0.275), 0.057, 0.018],
    [(0.21, 2.33, -0.18), (0.31, 2.35, -0.235), (0.335, 2.28, -0.255), (0.335, 2.205, -0.2), 0.053, -0.018],
    # Crown, long waves from the whorl forward. Their tips flick up.
    [(0.1, 2.41, -0.09), (0.25, 2.49, -0.1), (0.38, 2.46, -0.06), (0.445, 2.46, 0), 0.057, 0.027],
    [(0.09, 2.42, 0), (0.22, 2.53, 0), (0.34, 2.49, 0.07), (0.415, 2.49, 0.14), 0.061, -0.027],
    [(0.1, 2.4, 0.09), (0.2, 2.47, 0.15), (0.31, 2.42, 0.2), (0.375, 2.37, 0.25), 0.057, 0.025],
    [(0.03, 2.42, -0.05), (0.13, 2.535, -0.09), (0.25, 2.5, -0.15), (0.33, 2.48, -0.215), 0.059, 0.027],
    [(0.02, 2.42, 0.05), (0.1, 2.51, 0.1), (0.2, 2.46, 0.18), (0.27, 2.42, 0.265), 0.059, -0.025],
    [(0.08, 2.38, -0.14), (0.18, 2.43, -0.2), (0.28, 2.38, -0.245), (0.34, 2.33, -0.28), 0.052, -0.022],
    [(0.16, 2.45, -0.03), (0.28, 2.54, -0.04), (0.36, 2.52, 0.02), (0.38, 2.57, 0.09), 0.040, 0.027],
    [(0.14, 2.44, 0.05), (0.23, 2.52, 0.08), (0.32, 2.5, 0.03), (0.37, 2.56, -0.03), 0.039, -0.027],
    [(0.18, 2.42, 0.03), (0.32, 2.47, 0.06), (0.41, 2.41, 0.12), (0.44, 2.37, 0.17), 0.048, 0.024],
    # Sides over the ears.
    [(0.1, 2.36, 0.16), (0.15, 2.38, 0.25), (0.19, 2.3, 0.275), (0.22, 2.215, 0.288), 0.058, 0.020],
    [(0.1, 2.35, -0.16), (0.15, 2.37, -0.25), (0.185, 2.29, -0.275), (0.21, 2.205, -0.288), 0.058, -0.020],
    [(0, 2.33, 0.16), (0.03, 2.35, 0.255), (0.05, 2.25, 0.27), (0.1, 2.155, 0.27), 0.062, 0.022],
    [(0, 2.33, -0.16), (0.03, 2.35, -0.255), (0.05, 2.25, -0.27), (0.1, 2.155, -0.27), 0.062, -0.022],
    # Back and nape, short and tousled.
    [(0.04, 2.43, -0.03), (-0.08, 2.48, -0.07), (-0.16, 2.4, -0.13), (-0.17, 2.28, -0.175), 0.063, 0.025],
    [(0.03, 2.42, 0.06), (-0.08, 2.46, 0.11), (-0.145, 2.36, 0.17), (-0.15, 2.23, 0.185), 0.062, -0.025],
    [(0.02, 2.41, 0.01), (-0.12, 2.44, 0.01), (-0.195, 2.32, 0.03), (-0.19, 2.18, 0.075), 0.066, 0.027],
    [(-0.03, 2.33, -0.1), (-0.14, 2.33, -0.13), (-0.17, 2.21, -0.12), (-0.14, 2.05, -0.075), 0.062, 0.024],
    [(-0.03, 2.31, 0.11), (-0.13, 2.31, 0.15), (-0.145, 2.18, 0.155), (-0.1, 2.02, 0.125), 0.062, -0.024],
    [(-0.05, 2.27, 0), (-0.165, 2.26, -0.01), (-0.175, 2.13, 0), (-0.11, 1.98, 0.035), 0.063, 0.024],
    [(-0.01, 2.26, -0.16), (-0.07, 2.25, -0.22), (-0.085, 2.12, -0.205), (-0.02, 1.98, -0.18), 0.057, -0.020],
    [(-0.01, 2.24, 0.16), (-0.06, 2.23, 0.225), (-0.07, 2.1, 0.205), (0, 1.97, 0.175), 0.055, 0.020],
    [(-0.07, 2.36, -0.05), (-0.17, 2.36, -0.06), (-0.2, 2.26, -0.05), (-0.215, 2.16, -0.02), 0.044, -0.018],
]


def far(b, lod):
    """Plain head, fists and boots for the coarse levels. Near by, the scan has them."""
    n = (0, 7, 5)[lod]
    rows = [(1.72, 0.09, 0.46, 0.30), (1.82, 0.16, 0.485, 0.17), (2.0, 0.21, 0.47, -0.02), (2.17, 0.25, 0.455, -0.12), (2.34, 0.25, 0.47, -0.14), (2.46, 0.13, 0.36, 0.02)]
    b.loft("head", [ring(n, *row, start=np.pi / n * (lod == 2)) for row in (rows[:1] + rows[2:] if lod == 1 else [rows[0], rows[2], (2.45, *rows[4][1:])])], {"head": 1}, (True, True))
    head = len(b.p)
    for side in (-1, 1):
        s = "R" if side > 0 else "L"
        rows = [(0.50, 1.40, 0.79, 0.19, 0.18), (0.72, 1.37, 0.87, 0.225, 0.225), (0.93, 1.335, 0.95, 0.225, 0.235), (1.03, 1.335, 0.985, 0.15, 0.17)]
        b.loft("fist", limb(rows if lod == 1 else [rows[0], rows[2]], 5 if lod == 1 else 4, side, (0, 1, 0)), {"hand" + s: 1}, (False, True))
        rows = [(0.0, 0.21, 0.34, -0.29), (0.13, 0.225, 0.36, -0.30), (0.24, 0.19, 0.29, -0.29), (0.40, 0.16, 0.10, -0.285)]
        rings = [ring(6 if lod == 1 else 4, *row, 2.8, np.pi / 4 if lod == 2 else 0) + (0, 0, 0.35 * side) for row in (rows[0], rows[1], rows[3])]
        b.loft("boot", rings, {"foot" + s: 1}, (lod == 1, False))
    return head


def hair(b, lod=0):
    n, m = 12, 6
    rings = []
    for j in range(m):
        a = np.interp(j, (0, m - 1), (-0.62, 1.35))
        r = np.cos(a)
        t = np.arange(n) * 2 * np.pi / n
        # The hairline lifts over the face and drops at the nape.
        rise = 0.10 * ease(-0.2, 0.9, np.cos(t)) * ease(0.9, -0.6, a)
        rings.append(np.column_stack([0.135 + 0.245 * r * np.cos(t), 2.215 + 0.2 * np.sin(a) + rise, 0.225 * r * np.sin(t)]))
    b.loft("scalp", rings, {"head": 1}, (True, True))
    for *path, width, bend in LOCKS:
        path = np.array(path)
        # Quadratic B-spline through the bends keeps the lock round.
        t = np.linspace(0, 1, 6)[:, None]
        rows = (1 - t) ** 3 * path[0] + 3 * t * (1 - t) ** 2 * (path[1] * 1.12 - path[0] * 0.12) + 3 * t**2 * (1 - t) * (path[2] * 1.12 - path[1] * 0.12) + t**3 * path[3]
        size = width * np.array((0.7, 1.0, 1.08, 0.95, 0.6, 0.05))
        across = np.cross(path[3] - path[0], rows[2] - np.array((0.135, 2.2, 0)))
        rows += np.sin(t * 2 * np.pi * 0.8) * bend * across / np.linalg.norm(across)
        centre = np.array((0.135, 2.2, 0))
        rings = []
        for i in range(6):
            way = rows[min(i + 1, 5)] - rows[max(i - 1, 0)]
            way /= np.linalg.norm(way)
            out = rows[i] - centre
            out -= way * (out @ way)
            out /= np.linalg.norm(out)
            wide = np.cross(way, out)
            a = np.arange(5) * 2 * np.pi / 5
            rings.append(rows[i] + np.cos(a)[:, None] * out * size[i] * 0.58 + np.sin(a)[:, None] * wide * size[i])
        b.loft("hair", rings, {"head": 1})


def settle(points, joint):
    """Scan head space to its low, forward seat."""
    return joint + (np.asarray(points) - joint) * HEAD_SCALE + HEAD_SHIFT


def sculpt(lod, joint):
    b = Body()
    trunk(b, lod)
    collar(b, lod)
    if lod < 2:
        seat(b, lod)
    for side in (-1, 1):
        arm(b, side, lod)
        leg(b, side, lod)
    start = len(b.p)
    end = far(b, lod) if lod else hair(b, lod)
    b.p[start:end] = settle(b.p[start:end], joint).tolist()
    return b
