"""Body of the yellow-vest Alpha in the game's rest pose: x ahead, y up, z to his right, metres.

The scan (paint.py) supplies his face, fists and boots. Vest, shirt, sleeves, forearms, trousers and hair
are separate closed pieces with their own joints, so a raised arm never drags the vest along and a lost
limb leaves a closed stump.
"""

import numpy as np

BONES = ("hip", "torso", "head", "arm", "foreArm", "hand", "leg", "shin", "foot")
# The head sits low and forward between the shoulders.
HEAD_SCALE, HEAD_SHIFT = 0.81, np.array((0.115, -0.15, 0.0))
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
    n = (12, 6, 4)[lod]
    heights = [(0.97, 1.12, 1.28, 1.45, 1.6, 1.72, 1.82, 1.9, 1.945), (1.0, 1.6, 1.93), (1.0, 1.92)][lod]
    low = lambda y: 1 - ease(0.98, 1.22, y)
    y = np.array(heights)
    if lod < 2:
        # Fewer corners stand out further: the coarse shirt stays inside the vest.
        b.loft("shirt", [ring(n, h, *(np.array(chest(h)) * (0.93 if lod and h < 1.7 else 1))) for h in y], {"hip": low(y), "torso": 1 - low(y)}, (False, True))
    # Shirt tail, hanging ragged out of the vest.
    if lod == 0:
        n = 26
        torn = np.array([0.0, 0.035, 0.012, 0.05, -0.008, 0.03, 0.018, 0.042])[np.arange(n) % 8]
        rows = [ring(n, 0.915 - torn, 0.415, 0.335, -0.42), ring(n, 1.03, 0.405, 0.32, -0.415)]
        b.loft("hem", rows, {"hip": (1, 0.8), "torso": (0, 0.2)})
    # The vest: an open shell round the chest with turned edges.
    n = (23, 9, 7)[lod]
    heights = [(0.945, 1.06, 1.2, 1.36, 1.52, 1.66, 1.76, 1.85, 1.915, 1.945), (0.95, 1.28, 1.6, 1.8, 1.9), (0.95, 1.5, 1.92)][lod]
    gap = lambda h: np.interp(h, (0.94, 1.05, 1.2, 1.45, 1.62, 1.76, 1.88, 1.95), (0.15, 0.17, 0.165, 0.18, 0.205, 0.22, 0.225, 0.2))
    rows = []
    for h in heights:
        half, front, back = chest(h)
        out = (0.026, 0.034 if h < 1.7 else 0.008, 0.05)[lod] + 0.02 * ease(1.12, 0.96, h)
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
    if lod:
        return
    n = 12
    rows = [(0.12, 1.66, 0, 0.235, 0.255), (0.17, 1.80, 0, 0.2, 0.205), (0.24, 1.89, 0, 0.165, 0.165), (0.26, 1.90, 0, 0.13, 0.14)]
    hold = np.array((1, 1, 0.9, 0.7))
    b.loft("neck", limb(rows, n, 1, (1, -0.3, 0)), {"torso": hold, "head": 1 - hold})
    half = np.array([
        (0.385, 1.53, 0.045), (0.385, 1.62, 0.125), (0.34, 1.72, 0.185), (0.25, 1.815, 0.226), (0.14, 1.885, 0.21), (0.045, 1.92, 0.14), (0.01, 1.93, 0),
    ])
    path = np.vstack([half, half[-2::-1] * (1, 1, -1)])
    rows = []
    for i, at in enumerate(path):
        k = min(i, len(path) - 1 - i)
        out = np.array((at[0] - 0.13, 0, at[2]))
        out /= np.linalg.norm(out)
        tall, fall = np.interp(k, (0, 1, 3, 6), (0.006, 0.03, 0.035, 0.03)), np.interp(k, (0, 1, 2, 4, 6), (0.03, 0.115, 0.075, 0.05, 0.05))
        up = np.array((-0.15, 1, 0))
        rows.append([at - 0.02 * out, at - 0.004 * out + up * tall, at + 0.022 * out + up * tall * 0.9, at + (0.045 if k > 1 else 0.03) * out - (0, fall, 0) + np.array((0, 0, np.sign(at[2]) * 0.05 * (k == 1)))])
    rows = np.array(rows)
    # Open underneath: a closed edge would shade as a pale border.
    b.loft("collar", rows, {"torso": 1}, closed=False)


def arm(b, side, lod):
    s = "R" if side > 0 else "L"
    n = (16, 5, 4)[lod]
    rows = np.array([
        (0.00, 1.61, 0.25, 0.23, 0.23), (0.045, 1.625, 0.36, 0.285, 0.285), (0.09, 1.615, 0.475, 0.305, 0.30), (0.15, 1.555, 0.57, 0.295, 0.285),
        (0.21, 1.475, 0.63, 0.265, 0.26), (0.262, 1.405, 0.66, 0.243, 0.243), (0.275, 1.392, 0.662, 0.2, 0.2),
    ])
    pull = np.array((0, 0.35, 0.86, 1, 1, 0.93, 0.93))
    keep = [range(7), (1, 2, 4, 6), (0, 2, 6)][lod]
    rows, pull = rows[list(keep)], pull[list(keep)]
    rings = limb(rows, n, side, (0.6, 1, 0))
    # The root lies smooth under the armhole of the vest.
    rings[-4:] = swell(rings[-4:], 1.0, 0.035)
    if lod == 0:
        # Ragged cuff.
        way = (ELBOW - SHOULDER) * (1, 1, side)
        way /= np.linalg.norm(way)
        rings[-2] += way * np.resize([0.014, -0.008, 0.02, -0.012, 0.006, -0.018, 0.01], n)[:, None]
    last = np.where(np.array(keep) >= 5, 0.07, 0)
    b.loft("sleeve", rings, {"torso": 1 - pull, "arm" + s: pull - last * (pull > 0.9), "foreArm" + s: last}, (False, lod < 2))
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
    n = (13, 5, 4)[lod]
    # x, y, z, radius ahead, radius across; then hip, leg and shin shares.
    rows = np.array([
        (-0.045, 1.00, 0.165, 0.27, 0.21, 1, 0, 0), (-0.02, 0.90, 0.205, 0.32, 0.25, 0.6, 0.4, 0), (0.04, 0.79, 0.245, 0.325, 0.265, 0.12, 0.88, 0),
        (0.105, 0.68, 0.275, 0.305, 0.26, 0, 1, 0), (0.155, 0.585, 0.30, 0.285, 0.255, 0, 0.7, 0.3), (0.15, 0.505, 0.318, 0.27, 0.245, 0, 0.3, 0.7),
        (0.085, 0.475, 0.332, 0.243, 0.215, 0, 0.05, 0.95), (0.03, 0.455, 0.34, 0.27, 0.235, 0, 0, 1), (-0.02, 0.412, 0.35, 0.255, 0.21, 0, 0, 1), (-0.025, 0.402, 0.352, 0.2, 0.165, 0, 0, 1),
    ])
    keep = [range(10), (0, 2, 4, 6, 8), (0, 4, 8)][lod]
    rows = rows[list(keep)]
    t = (np.arange(n) + 0.5 * (n == 4)) * 2 * np.pi / n
    rings = []
    for x, y, z, ahead, across, *_ in rows:
        ahead, across = ahead * (1.2 if n == 4 else 1), across * (1.2 if n == 4 else 1)
        c, k = np.cos(t), np.sin(t)
        # Rings tip with the thigh, so the knee stays round.
        rings.append(np.column_stack([x + c * ahead, y - 0.10 * c * ease(1.0, 0.8, y) * ease(0.3, 0.55, y) + (0.012 * np.sin(3 * t) + 0.035 * np.minimum(c, 0)) * ease(0.45, 0.38, y), (z + k * across) * side]))
    rings = swell(rings, 2.0 + side, 0.045)
    # Cloth sags over the boot in one deep fold.
    b.loft("trousers", rings, {"hip": rows[:, 5], "leg" + s: rows[:, 6], "shin" + s: rows[:, 7]}, (False, lod < 2))
    if lod:
        return
    b.disc("stump", (0.02, 0.85, 0.22 * side), (0.2, -1, 0.15 * side), 0.205, {"hip": 1})
    # No disc at the knee: the cloth closes over that cut by itself, and a folded knee pressed the disc out.
    # Laced shaft of the boot. The scan ends below it, the trouser leg hangs over it.
    rows = [(-0.09, 0.19, 0.35, 0.172, 0.150), (-0.088, 0.27, 0.35, 0.172, 0.150), (-0.08, 0.35, 0.35, 0.168, 0.148), (-0.07, 0.425, 0.35, 0.172, 0.152), (-0.068, 0.435, 0.35, 0.13, 0.115)]
    hold = np.array((1, 1, 0.85, 0.6, 0.6))
    b.loft("shaft", limb(rows, 12, side), {"foot" + s: hold, "shin" + s: 1 - hold})


def seat(b, lod):
    n = (14, 7, 5)[lod]
    rows = [(0.77, 0.15, 0.13, -0.2), (0.83, 0.3, 0.22, -0.33), (0.92, 0.38, 0.285, -0.40), (1.02, 0.385, 0.29, -0.40)]
    b.loft("trousers", [ring(n, *r) for r in (rows if lod == 0 else [rows[1], (1.02, 0.33, 0.24, -0.33)])], {"hip": 1}, (True, False))


# Middle and half axes of the hair in scan head space.
CROWN, DOME = np.array((0.125, 2.235, 0.0)), np.array((0.235, 0.185, 0.222))
# The fringe falls over the brow from its own roots: turn, height on the dome, length, half width, sideways pull.
FRINGE = [(-0.62, 0.78, 0.23, 0.052, 0.3), (-0.34, 0.92, 0.27, 0.058, 0.5), (-0.08, 0.90, 0.22, 0.054, 0.9), (0.2, 0.98, 0.26, 0.058, 0.7),
          (0.46, 0.88, 0.24, 0.054, 0.2), (0.74, 0.8, 0.22, 0.05, 0.0), (-0.88, 0.7, 0.22, 0.05, 0.1), (0.05, 1.15, 0.28, 0.058, 1.1), (-0.45, 1.12, 0.29, 0.056, 0.5)]
# Loose curls that stand off the crown: turn, height, length, half width.
CURLS = [(3.1, 1.3, 0.3, 0.06), (-2.9, 1.1, 0.26, 0.052), (0.6, 1.15, 0.22, 0.04), (-0.6, 1.2, 0.24, 0.042), (0.1, 1.4, 0.27, 0.046), (1.7, 1.1, 0.24, 0.046), (-1.7, 1.05, 0.24, 0.046), (2.9, 0.95, 0.3, 0.054), (3.6, 1.0, 0.3, 0.054), (2.3, 1.0, 0.28, 0.052), (2.0, 1.22, 0.25, 0.056), (2.65, 1.28, 0.26, 0.058), (3.35, 1.2, 0.27, 0.058), (4.0, 1.25, 0.26, 0.058), (4.6, 1.2, 0.25, 0.056), (1.95, 0.72, 0.25, 0.055), (2.6, 0.68, 0.25, 0.056), (3.7, 0.7, 0.25, 0.056), (4.3, 0.74, 0.25, 0.055), (2.75, 0.12, 0.2, 0.054), (3.2, 0.1, 0.2, 0.056), (3.6, 0.14, 0.2, 0.054), (3.14, 1.42, 0.24, 0.062), (2.4, 1.36, 0.24, 0.06), (3.9, 1.36, 0.24, 0.06), (1.7, 1.38, 0.22, 0.058), (4.7, 1.38, 0.22, 0.058), (-2.2, 1.15, 0.28, 0.052)]


def strands():
    """Tousled locks: roots all over the dome, each combed along one flowing field and waved on its way."""
    rng = np.random.default_rng(11)
    count = 38
    k = np.arange(count) + 0.5
    tall, turn = 1 - 1.12 * k / count, k * np.pi * (3 - 5**0.5)
    level = np.sqrt(1 - tall**2)
    roots = [(d, rng.uniform(0.2, 0.3), rng.uniform(0.046, 0.06), 0.35) for d in np.column_stack([level * np.cos(turn), tall, level * np.sin(turn)]) if d[1] > (0.62 if d[0] > 0.35 else -0.05 if d[0] < 0.1 else 0.22)]
    for around, up, length, wide, pull in FRINGE:
        roots.append((np.array((np.cos(up) * np.cos(around), np.sin(up), np.cos(up) * np.sin(around))), length, wide, pull))
    for around, up, length, wide in CURLS:
        roots.append((np.array((np.cos(up) * np.cos(around), np.sin(up), np.cos(up) * np.sin(around))), length, wide, 0.6))
    for i, (at, length, wide, pull) in enumerate(roots):
        curl = i >= len(roots) - len(CURLS)
        fringe = not curl and i >= len(roots) - len(CURLS) - len(FRINGE)
        swing, beat = rng.uniform(0.45, 0.85) * rng.choice((-1, 1)), rng.uniform(0, 1.2)
        lift = 0.012 + 0.015 * (i % 3) if fringe else rng.uniform(0.0, 0.024)
        flick = 0.045 if curl else rng.uniform(0.0, 0.03 if not fringe else 0.022)
        steps, path = 7, []
        for j in range(steps):
            t = j / (steps - 1)
            path.append(CROWN + DOME * at + at * (-0.022 * (1 - t) ** 3 + lift * min(1, 2.5 * t) + 0.03 * np.sin(np.pi * min(1, 1.25 * t)) + flick * t**3 * 1.6))
            # Forward over the crown, down at the sides and behind.
            way = np.array((1.1 * (at[0] > (-0.8 if curl else -0.45)) - 0.35, -0.3 - 1.1 * (1 - at[1]), -0.55 * pull * (at[0] > 0) + 0.9 * at[2]))
            way -= at * (way @ at)
            way /= np.linalg.norm(way)
            turned = swing * np.sin(2 * np.pi * (0.95 * t) + beat)
            way = way * np.cos(turned) + np.cross(at, way) * np.sin(turned)
            at = at + way * length / (steps - 1) / 0.21
            at /= np.linalg.norm(at)
        yield np.array(path), wide * np.array((0.62, 0.95, 1.08, 1.02, 0.8, 0.46, 0.03))


def far(b, lod):
    """Plain head, fists and boots for the coarse levels. Near by, the scan has them."""
    n = (0, 7, 5)[lod]
    rows = [(1.72, 0.09, 0.46, 0.30), (1.82, 0.16, 0.485, 0.17), (2.0, 0.21, 0.47, -0.02), (2.17, 0.25, 0.455, -0.12), (2.34, 0.25, 0.47, -0.14), (2.46, 0.13, 0.36, 0.02)]
    if lod == 1:
        b.loft("head", [ring(n, *row) for row in [(1.72, 0.13, 0.47, 0.22), (1.86, 0.19, 0.485, 0.05), (2.2, 0.215, 0.44, -0.1)]], {"head": 1}, (True, False))
        # The hair overhangs the brow and falls to the nape.
        mop = [ring(n, *row) for row in [(2.14, 0.245, 0.485, -0.16), (2.36, 0.255, 0.475, -0.15), (2.47, 0.15, 0.36, 0.0)]]
        mop[0][:, 1] += 0.09 * np.cos(np.arange(n) * 2 * np.pi / n)
        mop[1][:, 1] += np.resize((0.02, -0.015, 0.012), n)
        b.loft("mop", mop, {"head": 1}, (False, True))
    else:
        b.loft("head", [ring(n, *row, start=np.pi / n) for row in [rows[0], rows[2], (2.44, *rows[4][1:])]], {"head": 1}, (True, True))
    head = len(b.p)
    for side in (-1, 1):
        s = "R" if side > 0 else "L"
        rows = [(0.50, 1.40, 0.79, 0.19, 0.18), (0.72, 1.37, 0.87, 0.225, 0.225), (0.93, 1.335, 0.95, 0.225, 0.235), (1.03, 1.335, 0.985, 0.15, 0.17)]
        b.loft("fist", limb(rows if lod == 1 else [rows[0], rows[2]], 5 if lod == 1 else 4, side, (0, 1, 0)), {"hand" + s: 1}, (False, True))
        rows = [(0.0, 0.21, 0.34, -0.29), (0.13, 0.225, 0.36, -0.30), (0.24, 0.19, 0.29, -0.29), (0.47, 0.13, 0.09, -0.24)]
        rings = [ring(6 if lod == 1 else 4, *row, 2.8, np.pi / 4 if lod == 2 else 0) + (0, 0, 0.35 * side) for row in (rows[0], rows[1], rows[3])]
        b.loft("boot", rings, {"foot" + s: 1}, (False, False))
    return head


def hair(b, lod=0):
    n, m = 14, 7
    rings = []
    for j in range(m):
        a = np.interp(j, (0, m - 1), (-0.72, 1.4))
        t = np.arange(n) * 2 * np.pi / n
        # The hairline lifts over the face and drops at the nape.
        rise = 0.11 * ease(-0.2, 0.9, np.cos(t)) * ease(0.9, -0.6, a)
        round_ = np.column_stack([np.cos(a) * np.cos(t), np.full(n, np.sin(a)), np.cos(a) * np.sin(t)])
        rings.append(CROWN + DOME * 0.985 * round_ + np.column_stack([0 * t, rise, 0 * t]))
    b.loft("scalp", rings, {"head": 1}, (False, True))
    # An open arch per lock. Its edges sink into the hair below.
    arch = np.radians((-112, -42, 42, 112))
    for path, size in strands():
        rows, faces, param = [], [], []
        for i, at in enumerate(path):
            way = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
            way /= np.linalg.norm(way)
            out = (at - CROWN) / DOME**2
            out -= way * (out @ way)
            out /= np.linalg.norm(out)
            wide = np.cross(way, out)
            rows += [at + size[i] * (np.sin(a) * wide + 0.62 * np.cos(a) * out) for a in arch]
            param += [(np.cos(a), np.sin(a), i / (len(path) - 1)) for a in arch]
        for i in range(len(path) - 1):
            for j in range(3):
                a, c = 4 * i + j, 4 * i + j + 4
                faces += [(a, a + 1, c + 1), (a, c + 1, c)]
        faces, rows = np.array(faces), np.array(rows)
        tri = rows[faces]
        face = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
        if np.einsum("ij,ij->", face, (tri.mean(1) - CROWN)) < 0:
            faces = faces[:, ::-1]
        b.add("hair", rows, faces, param, {"head": 1})
    # Head behind the scanned face, and an ear on either side of it.
    rows = [(1.77, 0.14, 0.28, 0.05), (1.86, 0.182, 0.32, -0.01), (2.0, 0.205, 0.33, -0.05), (2.15, 0.205, 0.32, -0.08), (2.28, 0.19, 0.27, -0.08)]
    b.loft("skull", [ring(11, *row) for row in rows], {"head": 1}, (True, False))
    for side in (-1, 1):
        shell = []
        for depth, size in ((0.0, 0.8), (0.04, 1.0), (0.05, 0.8), (0.022, 0.5)):
            t = np.arange(8) * np.pi / 4
            lobe = 1 - 0.28 * np.clip(-np.sin(t), 0, 1)
            shell.append(np.column_stack([0.212 + 0.058 * size * np.cos(t) * lobe - 0.7 * depth, 2.085 + 0.092 * size * np.sin(t), side * (0.198 + 1.3 * depth + 0.014 * np.sin(t))]))
        b.loft("ear", shell, {"head": 1}, (False, True))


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
