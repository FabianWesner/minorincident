"""Low-poly body of the guardsman, authored in the pixels of a 1254 x 1254 front view.

Points are (x, y, d): x to the viewer's right, y down, d towards the viewer. Every piece is a
swept grid, so it also carries its own rectangular chart for paint.py (no fragmented unwrap).
"""

import numpy as np

MID, SOLE, TALL = 626.0, 1228.0, 1218.0
# Sides per LOD: trunk, limb, finger.
SIDES = [(20, 14, 6), (8, 5, 3), (6, 4, 3)]
# Pieces whose left and right copy share one stretch of the map (near level only for the sleeve).
SHARED = {"leg", "cargo", "flap", "boot", "forearm", "glove", "pad", "strap", "ear", "sleeve", "rail"}


class Sculpt:
    def __init__(self, lod):
        self.lod = lod
        self.round, self.limb, self.finger = SIDES[lod]
        self.v, self.f, self.part = [], [], []
        self.uv, self.chart, self.twin = [], [], []  # per face
        self.charts = []  # width, height, piece

    def grid(self, part, rows, closed=True, caps=(False, False), focus=0.0, gain=1.0, flip=None):
        """Join equal point rows into a skin facing outwards."""
        rows = np.asarray(rows, float)
        m, n = rows.shape[:2]
        base = len(self.v)
        around = np.roll(rows, -1, 1) if closed else rows[:, 1:]
        here = rows if closed else rows[:, :-1]
        span = np.linalg.norm(around - here, axis=2).mean(0)
        if focus:
            ahead = ((around + here) / 2 - rows.mean((0, 1)))[:, :, 2].mean(0)
            span = span * (1 + focus * np.clip(ahead / max(ahead.max(), 1e-6), 0, 1))
        s = np.concatenate([[0], np.cumsum(span)])
        t = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(rows, axis=0), axis=2).mean(1))])
        faces, uv = [], []
        for j in range(m - 1):
            for i in range(len(span)):
                k = (i + 1) % n
                a, b, c, d = j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i
                A, B, C, D = (s[i], t[j]), (s[i + 1], t[j]), (s[i + 1], t[j + 1]), (s[i], t[j + 1])
                # Split along the shorter diagonal.
                p = rows.reshape(-1, 3)
                if np.linalg.norm(p[a] - p[c]) <= np.linalg.norm(p[b] - p[d]):
                    faces += [(a, b, c), (a, c, d)]
                    uv += [(A, B, C), (A, C, D)]
                else:
                    faces += [(a, b, d), (b, c, d)]
                    uv += [(A, B, D), (B, C, D)]
        verts = rows.reshape(-1, 3).tolist()
        low, high = 0.0, t[-1]
        for on, row in zip(caps, (0, m - 1)):
            if not on:
                continue
            centre = rows[row].mean(0)
            reach = np.linalg.norm(rows[row] - centre, axis=1).mean() * 0.8
            edge = t[row]
            tip = edge - reach if row == 0 else edge + reach
            low, high = min(low, tip), max(high, tip)
            verts.append(centre.tolist())
            for i in range(n):
                a, b = row * n + i, row * n + (i + 1) % n
                A, B, C = (s[i], edge), (s[i + 1], edge), ((s[i] + s[i + 1]) / 2, tip)
                faces.append((len(verts) - 1, b, a) if row == 0 else (len(verts) - 1, a, b))
                uv.append((C, B, A) if row == 0 else (C, A, B))
        faces, uv = np.array(faces), np.array(uv)
        if flip is None:
            tri = np.asarray(verts)[faces] - np.mean(verts, 0)
            # y runs down, so an outward shell has a negative volume here.
            flip = np.einsum("ij,ij->", tri[:, 0], np.cross(tri[:, 1], tri[:, 2])) > 0
        if flip:
            faces, uv = faces[:, ::-1], uv[:, ::-1]
        uv = (uv - [0, low]) * gain
        self.v += verts
        self.part += [part] * len(verts)
        self.f += (faces + base).tolist()
        self.uv += uv.tolist()
        self.chart += [len(self.charts)] * len(faces)
        self.twin += [False] * len(faces)
        self.charts.append((s[-1] * gain, (high - low) * gain, part))

    def loft(self, part, rings, caps=(True, True), **more):
        self.grid(part, rings, True, caps, **more)

    def sheet(self, part, rows, towards, **more):
        """An open piece of cloth whose right side looks along `towards`."""
        rows = np.asarray(rows, float)
        a = np.cross(rows[0, -1] - rows[-1, 0], rows[-1, -1] - rows[0, 0])
        # First triangle order is (row, along); y down mirrors the handedness.
        self.grid(part, rows, False, flip=bool(np.dot(a, towards) > 0), **more)

    def mark(self):
        return len(self.v), len(self.f)

    def mirror(self, mark):
        """Repeat everything added since the mark on the other side."""
        start_v, start_f = mark
        base, end = len(self.v), len(self.f)
        self.v += [[2 * MID - x, y, d] for x, y, d in self.v[start_v:base]]
        self.part += self.part[start_v:base]
        renamed = {}
        for i in range(start_f, end):
            a, b, c = self.f[i]
            self.f.append([a - start_v + base, c - start_v + base, b - start_v + base])
            self.uv.append([self.uv[i][0], self.uv[i][2], self.uv[i][1]])
            chart = self.chart[i]
            shared = self.charts[chart][2] in SHARED and not (self.lod and self.charts[chart][2] == "sleeve")
            if not shared and chart not in renamed:
                renamed[chart] = len(self.charts)
                self.charts.append(self.charts[chart])
            self.chart.append(chart if shared else renamed[chart])
            self.twin.append(shared)


def oval(n, power=2.0, start=np.pi):
    """Starts at the back, where the seam of the chart hides."""
    t = start + np.arange(n) * 2 * np.pi / n
    s, c = np.sin(t), np.cos(t)
    k = 2 / power
    return np.sign(s) * abs(s) ** k, np.sign(c) * abs(c) ** k


def column(rows, n, power=2.0):
    """Upright tube. Rows run bottom to top: y, left, right, half depth, centre depth."""
    s, c = oval(n, power)
    return [np.column_stack([(l + r) / 2 + s * (r - l) / 2, np.full(n, y), d + c * h]) for y, l, r, h, d in rows]


def branch(rows, n, power=2.0):
    """Tube along a limb in the picture plane: x, y, d, half width, half depth."""
    rows = np.asarray(rows, float)
    s, c = oval(n, power)
    rings = []
    for i, (x, y, d, w, h) in enumerate(rows):
        t = rows[min(i + 1, len(rows) - 1), :3] - rows[max(i - 1, 0), :3]
        t /= np.linalg.norm(t)
        side = np.array([t[1], -t[0], 0.0])
        side = side / max(np.linalg.norm(side), 1e-6)
        out = np.cross(side, t)
        out = out if out[2] >= 0 else -out
        rings.append(np.array([x, y, d]) - s[:, None] * side * w + c[:, None] * out * h)
    return rings


def pick(rows, lod, one, two):
    return rows if lod == 0 else [rows[i] for i in (one if lod == 1 else two)]


def turned(yaw=0.0, roll=0.0, pitch=0.0):
    a, b, c = np.radians([yaw, roll, pitch])
    y = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
    r = np.array([[np.cos(b), -np.sin(b), 0], [np.sin(b), np.cos(b), 0], [0, 0, 1]])
    p = np.array([[1, 0, 0], [0, np.cos(c), -np.sin(c)], [0, np.sin(c), np.cos(c)]])
    return y @ r @ p


def block(g, part, centre, half, turn=None, rows=((1, 0.86), (0.84, 1), (-0.84, 1), (-1, 0.86)), sides=8, power=4.5, caps=(True, True), **more):
    """A rounded box: half width, half height, half depth. Rows are (height, girth) from the bottom up."""
    s, c = oval(sides, power, np.pi + (np.pi / 4 if sides == 4 else 0))
    turn = np.eye(3) if turn is None else turn
    rings = [np.column_stack([s * half[0] * k, np.full(sides, h * half[1]), c * half[2] * k]) @ turn.T + centre for h, k in rows]
    g.loft(part, rings, caps, **more)


def raised(g, part, surface, us, vs, high, **more):
    """A flat pocket sewn onto `surface(u, v)`: its border drops back into the cloth."""
    a = [us[0]] + list(us) + [us[-1]]
    b = [vs[0]] + list(vs) + [vs[-1]]
    rows = []
    for j, v in enumerate(b):
        row = []
        for i, u in enumerate(a):
            edge = i in (0, len(a) - 1) or j in (0, len(b) - 1)
            row.append(surface(u, v, -3.0 if edge else high))
        rows.append(row)
    rows = np.array(rows)
    middle = rows[len(b) // 2, len(a) // 2]
    inner = np.array(surface((us[0] + us[-1]) / 2, (vs[0] + vs[-1]) / 2, -30.0))
    g.sheet(part, rows, middle - inner, **more)


LEG = np.array([  # bottom to top: y, left, right, half depth, centre depth
    (1074, 457, 551, 57, -8), (1056, 450, 562, 62, -8), (1036, 447, 567, 67, -8), (1014, 453, 565, 65, -7),
    (996, 447, 571, 69, -6), (962, 455, 571, 67, -4), (905, 459, 583, 69, 3), (850, 464, 599, 75, 9),
    (790, 471, 613, 80, 12), (740, 480, 622, 81, 12), (704, 497, 626, 76, 9), (668, 524, 622, 58, 6),
], float)


def leg_skin(degrees, y, off):
    """A point on the trouser leg; 0 looks at the viewer, 90 to the outside."""
    rows = LEG[::-1]
    left, right, h, d = (np.interp(y, rows[:, 0], rows[:, k]) for k in (1, 2, 3, 4))
    t = np.radians(degrees)
    s, c = -np.sin(t), np.cos(t)
    k = 2 / 2.2
    s, c = np.sign(s) * abs(s) ** k, np.sign(c) * abs(c) ** k
    return [(left + right) / 2 + s * ((right - left) / 2 + off), y, d + c * (h + off)]


def legs(g):
    g.loft("leg", column(pick(LEG, g.lod, (0, 2, 4, 6, 9, 11), (0, 2, 6, 11)), g.limb, 2.2), (False, False))
    if g.lod == 0:
        raised(g, "cargo", leg_skin, [8, 38, 68, 98, 126], [758, 815, 890, 914], 10)
        raised(g, "flap", leg_skin, [4, 38, 68, 98, 130], [724, 750, 777], 15)
    elif g.lod == 1:
        raised(g, "cargo", leg_skin, [14, 122], [735, 906], 12)


def foot(n, cx, half, back, front, y):
    s, c = oval(n, 2.7)
    d = (front + back) / 2 + c * (front - back) / 2
    along = np.clip((d + 50) / 170, 0, 1)
    return np.column_stack([cx - 10 * along + s * half * (0.88 + 0.12 * along), np.full(n, float(y)), d])


def boots(g):
    n = [16, 5, 4][g.lod]
    upper = [  # centre x, half width, back, front, y
        (503, 64, -57, 137, 1194), (503, 64, -58, 139, 1174), (503, 62, -57, 131, 1152), (503, 58, -56, 106, 1133),
        (502, 54, -54, 72, 1115), (502, 52, -53, 56, 1092), (501, 50, -52, 50, 1068), (501, 48, -50, 48, 1050),
    ]
    if g.lod == 0:
        sole = [(503, 63, -58, 138, 1228), (503, 68, -63, 145, 1222), (503, 68, -63, 145, 1200), (503, 64, -58, 138, 1192)]
        g.loft("sole", [foot(n, *row) for row in sole], (True, False), gain=0.8)
        g.loft("boot", [foot(n, *row) for row in upper], (False, True), focus=0.6, gain=1.25)
    else:
        # The far boots are one closed volume, so no seam can open above the sole.
        rows = [(503, 65, -60, 140, 1228), (503, 68, -62, 145, 1200)] + pick(upper, g.lod, (2, 4, 7), (7,))
        g.loft("boot", [foot(n, *row) for row in rows], (True, True))


SLEEVE = [  # cuff to shoulder: x, y, d, half width, half depth
    (388, 600, -16, 34, 34), (386, 597, -16, 49, 49), (389, 586, -16, 53, 53), (394, 570, -17, 51, 51),
    (402, 548, -17, 43, 43), (416, 522, -18, 46, 46), (438, 482, -18, 49, 50), (461, 440, -18, 51, 53),
    (487, 401, -16, 54, 57), (505, 395, -13, 48, 54), (531, 393, -10, 36, 47), (562, 390, -8, 23, 34),
]


def arms(g):
    fore = [(400, 562, -17, 30, 30), (372, 622, -13, 26, 25), (358, 650, -10, 22, 21)]
    sleeve = pick(SLEEVE, g.lod, (0, 2, 4, 6, 8, 9, 11), (0, 2, 6, 9, 11))
    if g.lod == 2:
        sleeve[-1] = (596, 372, -8, 36, 44)
    fore = pick(fore, g.lod, (0, 2), (0, 2))
    g.loft("sleeve", branch(sleeve, g.limb, 2.2), (g.lod == 0, True), focus=0.5)
    g.loft("forearm", branch(fore, g.limb), (False, False), gain=0.7)
    if g.lod == 2:
        g.loft("glove", branch([(366, 628, -12, 30, 24), (338, 690, -8, 44, 24), (318, 772, -6, 26, 9)], 4), (True, True), gain=0.7)
        return
    # Gauntlet, palm and four separate fingers with a thumb.
    palm = [(369, 620, -13, 28, 26), (364, 634, -12, 37, 31), (359, 648, -11, 35, 29), (352, 662, -10, 32, 24),
            (338, 692, -8, 43, 23), (329, 716, -7, 42, 21), (325, 730, -7, 32, 15)]
    g.loft("glove", branch(pick(palm, g.lod, (0, 2, 4, 6), ()), g.limb, 2.5), (True, True), focus=0.5)
    if g.lod == 0:
        # A padded plate over the knuckles, on the back of the hand.
        block(g, "pad", (321, 689, 7), (30, 24, 6), turned(yaw=-16, roll=21, pitch=-4), ((1, 0.9), (0, 1), (-1, 0.9)), 8, 5.0)
    fingers = [  # x, y, d, radius
        [(368, 672, 4, 18), (392, 696, 14, 15), (404, 718, 18, 13.5), (408, 732, 19, 8)],
        [(354, 712, 6, 15.5), (357, 744, 12, 14.5), (356, 764, 12, 13), (354, 777, 10, 8)],
        [(337, 718, -4, 15.5), (334, 755, 1, 14.5), (326, 778, 0, 13), (321, 791, -2, 8)],
        [(322, 715, -16, 14.5), (311, 749, -13, 13.5), (303, 769, -14, 12), (298, 782, -16, 7)],
        [(313, 704, -27, 12.5), (297, 728, -27, 11.5), (290, 746, -28, 10), (286, 758, -29, 6)],
    ]
    if g.lod:
        fingers = [[(368, 672, 4, 18), (408, 732, 19, 9)], [(340, 712, -4, 34), (312, 784, -4, 14)]]
    for row in fingers:
        if not g.lod:
            x, y, d, r = row[0]
            # Fingers start well inside the palm, so no open edge shows at the root.
            row = [((x + 342) / 2, (y + 684) / 2, (d - 10) / 2, r * 0.9)] + row
        g.loft("glove", branch([(x, y, d, r * 1.16, r * 1.1) for x, y, d, r in row], g.finger if g.lod == 0 else 4), (False, True), gain=0.8)


def flag_frame():
    """Where the shoulder flag sits: centre, right, down and outward directions on the sleeve."""
    a, b = np.array([(438, 482, -18), (500, 384, -14)], float)
    along = (b - a) / np.linalg.norm(b - a)
    side = np.array([along[1], -along[0], 0])
    side = side if side[0] < 0 else -side
    front = np.array([0, 0, 1.0])
    out = np.cos(np.radians(52)) * side + np.sin(np.radians(52)) * front
    centre = a + (b - a) * 0.62
    right = np.array([0.94, 0.34, 0.0])
    right -= (right @ out) * out
    right /= np.linalg.norm(right)
    down = np.cross(out, right)
    down = down if down[1] > 0 else -down
    return centre, right, down, out, along


def flag_patch(g):
    """The shoulder flag lies on the sleeve like a sewn patch."""
    centre, right, down, out, along = flag_frame()
    rows = []
    for v in (-1, 0, 1):
        row = []
        for u in (-1, -0.33, 0.33, 1):
            p = right * u * 31 + down * v * 21
            lift = p @ along
            around = p - lift * along
            angle = np.linalg.norm(around) / 58
            swing = around / max(np.linalg.norm(around), 1e-9)
            radius = np.interp(lift, [-40, 40], [54.5, 62.5])
            row.append(centre + lift * along + (out * np.cos(angle) + swing * np.sin(angle)) * radius)
        rows.append(row)
    g.sheet("flag", rows, out, gain=1.5)


def collar(g):
    """An open shirt collar: two leaves folded over the shoulders, falling in points beside the bare throat."""
    #        fold line (x, y, d)                    lower edge
    half = [((0, 312, -62), (0, 344, -82)), ((34, 313, -54), (48, 345, -70)), ((54, 319, -26), (74, 350, -34)),
            ((60, 328, 6), (88, 356, 14)), ((54, 342, 34), (90, 374, 62)), ((40, 364, 60), (76, 406, 102)), ((17, 396, 84), (42, 424, 118))]
    rows = [[], [], [], []]
    for (x, y, d), (X, Y, D) in half:
        k = np.array([x, y, d], float), np.array([X, Y, D], float)
        rows[0].append(k[0] * [0.9, 1, 0.9] + [0, 22, 0])
        rows[1].append(k[0] + [0, -2, 0])
        rows[2].append(k[0] * 0.5 + k[1] * 0.5 + [x * 0.09, -5, 4 * np.sign(d)])
        rows[3].append(k[1])
    rows = np.array(rows) + [MID, 0, 0]
    left = (rows - [MID, 0, 0]) * [-1, 1, 1] + [MID, 0, 0]
    whole = np.concatenate([left[:, :0:-1], rows], axis=1)
    g.grid("collar", whole, False, flip=True)
    # The underside shows at the tips and the open throat.
    g.grid("collar", whole[1:] - [0, 1.0, 1.5], False, flip=False, gain=0.4)


def trunk(g):
    pelvis = [(752, 502, 750, 62, 8), (712, 486, 766, 86, 8), (664, 488, 764, 91, 6), (626, 498, 754, 91, 4), (592, 510, 742, 84, 3)]
    g.loft("pelvis", column(pick(pelvis, g.lod, (0, 4), (0, 4)), g.round, 2.4), (g.lod < 2, False), gain=0.6)
    # Shirt: the front dips to the open throat.
    n = g.round
    t = np.pi + np.arange(n) * 2 * np.pi / n
    turn = np.degrees(np.abs(np.arctan2(np.sin(t), np.cos(t))))
    shirt = [(470, 508, 744, 70, -2), (410, 498, 754, 72, -4), (372, 496, 756, 70, -7), (342, 512, 740, 62, -8), (322, 562, 690, 46, -8)]
    shirt = np.array(column(pick(shirt, g.lod, (0, 2, 4), (0, 2, 4)), n, 2.4))
    dip = np.interp(turn, [0, 26, 60, 180], [76, 44, 0, 0])
    shirt[-1, :, 1] += dip
    shirt[-1, :, 2] += np.interp(turn, [0, 26, 60], [26, 14, 0])
    if g.lod == 0:
        shirt[-2, :, 1] += dip * 0.72
        shirt[-2, :, 2] += np.interp(turn, [0, 26, 60], [14, 6, 0])
    g.loft("shirt", shirt, (False, g.lod == 0), gain=0.7)
    # Plate carrier: broad chest, drawn in at the waist, closed all round.
    vest = [
        (622, 512, 740, 82, 2), (614, 506, 746, 92, 2), (572, 508, 744, 95, 3), (524, 506, 746, 99, 4), (478, 499, 753, 105, 5),
        (444, 502, 750, 106, 4), (424, 512, 740, 102, 2), (416, 522, 730, 93, 1),
    ]
    vest = np.array(column(pick(vest, g.lod, (1, 2, 4, 7), (1, 7)), g.round, 3.2))
    # The plate is cut away under the arms.
    out = np.abs(np.sin(t)) ** 3
    vest[-1, :, 1] += out * 26
    if g.lod == 0:
        vest[-2, :, 1] += out * 24
        vest[-3, :, 1] += out * 10
    g.loft("vest", vest, (g.lod < 2, True), focus=0.7)
    belt = [(624, 507, 745, 92, 3), (620, 500, 752, 101, 3), (584, 500, 752, 101, 3), (580, 507, 745, 92, 3)]
    if g.lod == 0:
        g.loft("belt", column(belt, g.round, 2.8), (False, False), gain=0.7)
        pouches = [(0, 104, 24, 0), (-50, 101, 23, -7), (50, 101, 23, 7), (-95, 84, 20, -34), (95, 84, 20, 34)]
        for x, d, w, yaw in pouches:
            tall = 33 if abs(x) < 80 else 27
            facing = turned(yaw=yaw)
            centre = np.array([MID + x, 596 + (33 - tall) * 0.6, d + 10])
            block(g, "pouch", centre, (w, tall, 19), facing, ((1, 0.8), (0.8, 1), (-0.8, 1)), 8, 5.0, (True, False))
            lid = centre + facing @ np.array([0, -tall * 0.52, 2.5])
            block(g, "lid", lid, (w + 1.8, tall * 0.56, 20.5), facing, ((1, 0.97), (0.8, 1.02), (-0.55, 1.0), (-1, 0.8)), 8, 5.0, (False, True))
        # Angled holster pair behind the right hip, folded map at the left, pack at the back.
        block(g, "holster", (MID - 128, 598, -8), (11, 60, 26), turned(yaw=8, roll=-13, pitch=8), ((1, 0.7), (-0.8, 1.06), (-1, 0.9)), 8, 4.5, gain=0.7)
        block(g, "holster", (MID - 122, 594, -56), (11, 54, 22), turned(yaw=30, roll=-15, pitch=-6), ((1, 0.7), (-0.8, 1.06), (-1, 0.9)), 8, 4.5, gain=0.7)
        block(g, "map", (MID + 119, 562, 34), (4, 38, 22), turned(yaw=14, roll=9, pitch=-14), ((1, 1), (-0.7, 1), (-1, 0.7)), 4, 9.0)
        block(g, "map", (MID + 125, 570, 22), (4, 34, 20), turned(yaw=8, roll=14, pitch=10), ((1, 1), (-1, 1)), 4, 9.0, gain=0.7)
        block(g, "sidepouch", (MID + 124, 600, -34), (15, 32, 26), turned(yaw=4), ((1, 0.9), (-0.8, 1), (-1, 0.84)), 8, 4.5, gain=0.7)
        block(g, "backpouch", (MID, 582, -106), (62, 38, 17), None, ((1, 0.94), (-0.8, 1), (-1, 0.9)), 8, 6.0, gain=0.7)
    else:
        # Far away the belt itself bulges into the row of pouches.
        rows = np.array(column([(628, 502, 750, 100, 3), (566, 502, 750, 100, 3)], g.round, 2.8))
        ahead = np.clip((rows[:, :, 2] - 30) / 70, 0, 1)
        rows[:, :, 2] += 26 * ahead
        g.loft("pouch", rows, (True, g.lod == 1), focus=0.8)
    if g.lod < 2:
        # Quilted straps lie on the shoulder and run into the carrier front and back.
        path = [(456, 101), (436, 113), (404, 109), (374, 92), (350, 62), (332, 24), (328, -14), (338, -54), (362, -84), (400, -106), (440, -112), (458, -102)]
        lean = np.interp([p[0] for p in path], [330, 400, 460], [97, 90, 78])
        path = [(MID - x, y, d) for x, (y, d) in zip(lean, path)]
        if g.lod:
            path = [path[i] for i in (0, 2, 6, 10)]
        rings = []
        s, c = oval(6 if g.lod == 0 else 4, 4.0, np.pi + (0 if g.lod == 0 else np.pi / 4))
        for i, p in enumerate(path):
            p = np.array(p)
            run = np.array(path[min(i + 1, len(path) - 1)]) - np.array(path[max(i - 1, 0)])
            run /= np.linalg.norm(run)
            wide = np.array([1.0, 0, 0]) - run[0] * run
            wide /= np.linalg.norm(wide)
            up = np.cross(run, wide)
            up = up if up @ (p - [p[0], 440, 0]) > 0 else -up
            rings.append(p + s[:, None] * wide * 26 + c[:, None] * up * 9)
        start = g.mark()
        g.loft("strap", rings, (g.lod == 0,) * 2)
        g.mirror(start)
    if g.lod == 0:
        collar(g)
    neck = [(420, 588, 664, 34, 32), (376, 580, 672, 46, 8), (330, 582, 670, 44, -2), (262, 586, 666, 40, -6)]
    g.loft("neck", column(pick(neck, g.lod, (1, 3), (1, 3)), g.limb), (False, False), gain=0.8 if g.lod == 0 else 0.5)


FACE = np.array([  # y, half width, front depth of the skull
    (100, 80, 80), (135, 88, 98), (165, 93, 108), (190, 95, 107), (215, 93, 106), (238, 87, 105),
    (256, 80, 103), (272, 70, 101), (286, 54, 96), (297, 35, 84), (303, 14, 64),
], float)
FACE_D = -8.0


def face_front(x, y, lod=0):
    w, b = np.interp(y, FACE[:, 0], FACE[:, 1]), np.interp(y, FACE[:, 0], FACE[:, 2])
    u = x - MID
    d = FACE_D + (b - FACE_D) * np.clip(1 - (abs(u) / np.maximum(w, 1)) ** 2.4, 0, 1) ** (1 / 2.4)
    bump = lambda cx, cy, sx, sy: np.exp(-(((abs(u) - cx) / sx) ** 2) - ((y - cy) / sy) ** 2)
    if lod:
        return d + 14 * bump(0, 222, 16, 14)
    # A round ball of a nose on a soft bridge.
    ball = np.sqrt(np.clip(1 - (u / 19.5) ** 2 - ((y - 222) / 16.5) ** 2, 0, 1))
    d += np.maximum(27 * ball, 9 * bump(0, 214, 12, 20))
    d -= 7 * bump(45, 190, 26, 20)
    d += 5 * bump(44, 152, 34, 9) + 3 * bump(52, 234, 24, 16)
    d += 3 * bump(0, 252, 26, 8) + 5 * bump(0, 282, 26, 11)
    return d


def head(g):
    ys = [
        [112, 135, 150, 164, 178, 192, 203, 209, 215, 222, 229, 235, 242, 252, 262, 274, 288, 300],
        [112, 160, 195, 230, 270, 299], [112, 195, 250, 299],
    ][g.lod]
    front = [3.2, 8.2, 13.5, 22, 34, 48, 65, 86]
    angles = np.radians([
        [-180, -120] + [-a for a in front[::-1]] + front + [120],
        [-180, -110, -55, 0, 55, 110], [-180, -90, -38, 38, 90],
    ][g.lod])
    rows = []
    for y in ys[::-1]:
        w = np.interp(y, FACE[:, 0], FACE[:, 1])
        s = np.sin(angles)
        x = MID + np.sign(s) * abs(s) ** (2 / 2.4) * w
        d = face_front(x, y, g.lod)
        behind = np.cos(angles) < -1e-6
        back = np.interp(y, [100, 200, 240, 270, 303], [92, 96, 80, 55, 30])
        d[behind] = FACE_D + np.cos(angles[behind]) * back
        rows.append(np.column_stack([x, np.full(len(x), float(y)), d]))
    g.loft("face", rows, (True, False), focus=2.6, gain=[1.12, 1.6, 2.2][g.lod])
    if g.lod < 1:
        start = g.mark()
        x = MID - 101
        g.loft("ear", column([(246, x - 8, x + 8, 9, -14), (232, x - 15, x + 15, 17, -12), (208, x - 17, x + 17, 20, -14), (192, x - 9, x + 9, 11, -15)], 6))
        g.mirror(start)
    # A full mop of curls fills the helmet at the temples, ears and nape.
    mop = [(268, 552, 700, 40, -44), (244, 518, 734, 56, -48), (206, 501, 751, 66, -50), (162, 500, 752, 74, -44),
           (120, 516, 736, 74, -34), (84, 556, 696, 54, -26)]
    mop = pick(mop, g.lod, (0, 2, 5), (0, 2, 5))
    g.loft("curl", column(mop, [11, 6, 4][g.lod], 2.4), (True, True), gain=0.35)
    if g.lod:
        return
    curls = [  # x from the middle, y, d, radius
        (-110, 178, 22, 22), (-106, 160, -8, 27), (-120, 222, -34, 23), (-94, 236, -54, 27),
        (-64, 248, -76, 29), (-22, 254, -88, 30), (-90, 196, -72, 32), (-46, 214, -92, 34),
    ]
    curls = [(x, y, d, r) for x, y, d, r in curls] + [(-x, y + 3, d, r) for x, y, d, r in curls]
    for i, (x, y, d, r) in enumerate(curls):
        flick = (1 if x > 0 else -1) * (0.35 + 0.3 * (i % 3))
        s, c = oval(6, start=i * 0.4)
        rows = [(1.2, 0.22, 0.9), (0.6, 0.9, 0.3), (-0.3, 1.08, 0.0), (-0.95, 0.55, 0.0)]
        g.loft("curl", [np.column_stack([MID + x + s * r * k + lean * flick * r, np.full(6, y + r * h), d + c * r * k * 0.82]) for h, k, lean in rows], gain=0.4)


def shell(t, level, grow=1.0, lift=0.0, off=0.0):
    """A point of the helmet: `t` round the head (0 faces the viewer), `level` crown to rim."""
    t = np.asarray(t, float)
    turn = np.abs(np.degrees(np.arctan2(np.sin(t), np.cos(t))))
    rim = np.interp(turn, [0, 32, 52, 72, 100, 130, 180], [131, 134, 152, 190, 208, 206, 200])
    s, c = np.sin(t), np.cos(t)
    k = 2 / 2.25
    y = 20 + (rim - 20) * level
    w = np.interp(y, [20, 34, 52, 75, 108, 150, 215], [22, 72, 102, 120, 131, 135, 134]) * grow + off
    front = np.interp(y, [20, 34, 52, 75, 108, 150], [20, 68, 98, 115, 128, 130]) * grow + off
    back = np.interp(y, [20, 34, 52, 75, 108, 150, 215], [-40, -88, -116, -132, -143, -146, -140]) * grow - off
    mid = -10.0
    d = mid + np.sign(c) * abs(c) ** k * np.where(c >= 0, front - mid, mid - back)
    return np.stack([MID + np.sign(s) * abs(s) ** k * w, y - lift, d], -1)


def helmet(g):
    n = [26, 9, 6][g.lod]
    t = np.pi + np.arange(n) * 2 * np.pi / n
    levels = [[0.03, 0.14, 0.32, 0.53, 0.74, 0.88, 1.0], [0.05, 0.36, 1.0], [0.05, 0.42, 1.0]][g.lod]
    rows = [shell(t, v, 0.97 if g.lod == 2 else 1.0) for v in levels[::-1]]
    if g.lod == 0:
        # A rolled edge gives the shell its thickness.
        rows = [shell(t, 1.0, 0.94, 3), shell(t, 1.0, 1.015), shell(t, 0.93, 1.03), shell(t, 0.87, 1.0)] + [shell(t, v) for v in levels[-3::-1]]
    # The far shells are closed flat; up close a dark liner leaves no daylight above the head.
    g.loft("helmet", rows, (g.lod > 0, True), focus=0.4)
    if g.lod:
        return
    # Seen from below and above alike, so both windings.
    rim = shell(t, 1.0, 0.96, 3)
    top = rim.mean(0) + (rim - rim.mean(0)) * 0.3 - [0, 34, 0]
    g.grid("liner", [rim, top], True, (False, True), flip=False, gain=0.12)
    g.grid("liner", [rim - [0, 1, 0], top - [0, 1, 0]], True, (False, True), flip=True, gain=0.12)
    # The webbing band stands proud of the cover, with a wide keeper over each ear.
    g.loft("band", [shell(t, 0.83, 1.0), shell(t, 0.815, 1.045), shell(t, 0.66, 1.045), shell(t, 0.645, 1.0)], (False, False), gain=0.8)
    start = g.mark()
    raised(g, "rail", lambda u, v, off: shell(-np.radians(u), v, 1.045, 0, off), [58, 76, 96, 116], [0.58, 0.74, 0.92], 8, gain=0.9)
    g.mirror(start)
    # Night-vision mount: a bevelled frame round a sunken plate, with a lug on either side.
    s, c = oval(8, 5.0, np.pi / 8)
    face = lambda k, d: np.column_stack([MID + s * 31 * k, 93 + c * 35 * k, np.full(8, d)])
    lean = [0, 0, 0.22]
    rings = [face(1.06, 104), face(1.06, 131), face(0.94, 144), face(0.66, 144), face(0.6, 137)]
    rings = [r + (93 - r[:, 1:2]) * -0.16 * np.array([[0, 0, 1]]) for r in rings]
    g.loft("mount", rings, (False, True), gain=1.2)
    start = g.mark()
    block(g, "lug", (MID - 40, 104, 116), (11, 12, 7), turned(yaw=-14), ((1, 0.8), (-1, 0.8)), 6, 2.6)
    g.mirror(start)


def sculpt(lod):
    g = Sculpt(lod)
    start = g.mark()
    legs(g)
    boots(g)
    arms(g)
    g.mirror(start)
    trunk(g)
    head(g)
    helmet(g)
    if lod == 0:
        flag_patch(g)
    return g


def proportion(points, part):
    """Toward the target's chunkier build: big gloves, thick arms, heavy boots."""
    out = points.copy()
    side = np.where(points[:, 0] < MID, 1, -1)
    x = MID - (MID - points[:, 0]) * side
    p = np.column_stack([x, points[:, 1], points[:, 2]])
    arm = np.isin(part, ["sleeve", "forearm", "flag"])
    line = np.array([(520, 362, -14), (430, 500, -18), (362, 645, -11)], float)
    best = np.full(len(p), np.inf)
    spot, down = np.zeros_like(p), np.zeros(len(p))
    for i in range(2):
        axis = line[i + 1] - line[i]
        t = np.clip((p - line[i]) @ axis / (axis @ axis), 0, 1)
        at = line[i] + t[:, None] * axis
        far = np.linalg.norm(p - at, axis=1)
        take = far < best
        best[take], spot[take], down[take] = far[take], at[take], i + t[take]
    thick = spot + (p - spot) * (1.24 + 0.12 * np.clip(down, 0, 1))[:, None]
    glove = np.isin(part, ["glove", "pad"])
    thick[glove] = line[2] + (p[glove] - line[2]) * 1.24
    # Sleeves are rolled higher than in the front view, baring a strong forearm.
    forearm = part == "forearm"
    thick[forearm] = spot[forearm] + (p - spot)[forearm] * 1.46
    lower = (arm & (down > 1.0)) | glove
    lower &= ~glove
    wanted = np.where(forearm, np.interp(down, [1.55, 2.0], [1.34, 2.0]), np.interp(down, [1.0, 1.7], [1.0, 1.44]))
    elbow, wrist = line[1], line[2]
    thick[lower] += (wanted - down)[lower][:, None] * (wrist - elbow)
    move = arm | glove
    out[move] = thick[move]
    out[move, 0] = MID - (MID - thick[move, 0]) * side[move]
    boot = np.isin(part, ["boot", "sole"])
    out[boot, 0] = MID - (MID - (500 + (x[boot] - 496) * 1.16)) * side[boot]
    out[boot, 2] = points[boot, 2] * 1.06
    out[boot, 1] = SOLE - (SOLE - points[boot, 1]) * 1.08
    # Broad shoulders: the chest and arms spread from the spine.
    upper = np.isin(part, ["shirt", "vest", "strap", "collar", "pouch", "lid", "sidepouch", "backpouch", "holster", "map", "flag", "sleeve", "forearm", "glove", "pad", "belt"])
    wide = np.interp(points[:, 1], [300, 370, 620], [1.0, 1.18, 1.16])
    out[upper, 0] = MID + (out[upper, 0] - MID) * wide[upper]
    out[upper, 2] *= 1.1
    legs_ = np.isin(part, ["leg", "cargo", "flap"])
    wide_leg = 530 + (x[legs_] - 540) * 1.34
    # The knees and cuffs keep a slit of daylight between them.
    gap = 7 * np.clip((points[legs_, 1] - 720) / 60, 0, 1)
    out[legs_, 0] = MID - (MID - np.minimum(wide_leg, MID - gap)) * side[legs_]
    out[legs_, 2] *= 1.2
    return out


def space(points):
    """Front-view pixels to the scan space the exporter reads: X to the viewer's right, Y up, Z forward."""
    return np.column_stack([(points[:, 0] - MID) / TALL, (SOLE - points[:, 1]) / TALL, points[:, 2] / TALL])
