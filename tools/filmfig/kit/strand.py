"""Strand picture shared by all locks: colour, normal and roughness of hair drawn along V. One big picture for everybody is far
sharper than a small own island per lock; tone, dark roots, light tips and occlusion sit in the vertex colour (COLOR_0)."""
import numpy as np

# section of a game lock: five points on the outside, one below. 0..pi is the outside.
SEC = np.radians([0, 40, 90, 140, 180, 270]); SEC5 = np.radians([0, 55, 125, 180, 270])
FLAT = np.radians([0, 90, 180, 270])


def uv(n, sec, box, t=None, open_bottom=False):
    """loop UVs in the face order of hair.lock (rings of quads, then both caps). box = (u0, v0, u1, v1) of one strand column"""
    sec = np.asarray(sec); m = len(sec); t = np.linspace(0, 1, n) if t is None else t; f = lambda a: a / np.pi if a <= np.pi else 2 - a / np.pi; u = [f(a) for a in sec] + [0.]; L = []
    s = np.sin(sec); back = [k for k in range(m) if s[k] < .1 and s[(k + 1) % m] < .1] if open_bottom else []
    for i in range(n - 1):
        for k in range(m):
            if k in back: continue
            L += [(u[k], t[i]), (u[k + 1], t[i]), (u[k + 1], t[i + 1]), (u[k], t[i + 1])]
    for r in (0, n - 1): L += [(u[k], t[r]) for k in (range(m) if r else range(m)[::-1])]
    L = np.array(L); m0 = .02; L[:, 0] = m0 + L[:, 0] * (1 - 2 * m0); L[:, 1] = .004 + L[:, 1] * .992
    return np.array(box[:2]) + L * (np.array(box[2:]) - np.array(box[:2]))


def column(w, h, seed, slope=.55):
    """one lock laid flat, root at the bottom -> (tone about 1, normal 0..1, roughness)"""
    rng = np.random.default_rng(seed); u = (np.arange(w) + .5) / w; v = (np.arange(h) + .5) / h; U, V = np.meshgrid(u, v)
    X = U + .022 * np.sin(2 * np.pi * (V * 1.1 + rng.random())) * np.sin(np.pi * U) + .008 * np.sin(2 * np.pi * (V * 3.3 + U * 2 + rng.random())); H = np.zeros((h, w)); D = np.zeros((h, w))
    for cells, rows, amp, ridge in ((6, 3, 1., 1), (15, 5, .55, 1), (40, 9, .30, 0), (90, 14, .16, 0)):
        T = rng.uniform(-1, 1, (rows + 1, cells + 3)); a = V * rows; i = np.minimum(a.astype(int), rows - 1); fa = a - i; fa = fa * fa * (3 - 2 * fa); b = np.clip(X, 0, 1) * cells; j = b.astype(int); fb = b - j; fb = fb * fb * (3 - 2 * fb)
        g = (T[i, j] * (1 - fb) + T[i, j + 1] * fb) * (1 - fa) + (T[i + 1, j] * (1 - fb) + T[i + 1, j + 1] * fb) * fa
        H += amp * (1 - 2 * np.abs(g) if ridge else g) / cells * 6
        D += amp * (1 - 2 * np.abs(g) if ridge else g)
    dx = np.gradient(H, axis=1) * w / 6; dy = np.gradient(H, axis=0) * h / 30; nx = -np.tanh(dx * slope * .9) * .75; ny = -np.tanh(dy * slope * .3) * .3; nz = np.sqrt(np.maximum(1 - nx ** 2 - ny ** 2, .05))
    d = (D - D.mean()) / D.std(); edge = np.abs(2 * U - 1) ** 5
    tone = np.clip(1 + .13 * d, .6, 1.35) * (1 - .12 * edge); rough = np.clip(.50 - .05 * d + .1 * edge, .32, .75)
    return tone, np.stack([nx, ny, nz], -1) * .5 + .5, rough


def paint(maps, box, color, columns=3, seed=5):
    """draws the columns into colour, normal and ORM arrays (rows from the bottom, like Blender pixels). box in texels."""
    x0, y0, x1, y1 = box; cw = (x1 - x0) // columns; out = []
    for c in range(columns):
        t, n, r = column(cw, y1 - y0, seed + c); s = (slice(y0, y1), slice(x0 + c * cw, x0 + (c + 1) * cw))
        maps['color'][s][..., :3] = np.clip(np.asarray(color) * t[..., None], 0, 1); maps['normal'][s][..., :3] = n; maps['orm'][s][..., 0] = 1; maps['orm'][s][..., 1] = r; maps['orm'][s][..., 2] = 0; out.append((x0 + c * cw, y0, x0 + (c + 1) * cw, y1))
    return out


def occlusion(P, N, tree, rays=28, reach=.05, seed=0):
    """share of open directions over each vertex, 0..1 (tree = BVH of the whole head)"""
    from mathutils import Vector
    i = np.arange(rays) + .5; ph = np.arccos(1 - 2 * i / rays); th = np.pi * (1 + 5 ** .5) * i; D = np.stack([np.cos(th) * np.sin(ph), np.sin(th) * np.sin(ph), np.cos(ph)], 1); out = np.ones(len(P))
    for k in range(len(P)):
        d = np.where((D @ N[k])[:, None] < 0, -D, D); o = Vector(P[k] + N[k] * 1e-3); s = w = 0
        for q in d:
            c = float(q @ N[k]); h = tree.ray_cast(o, Vector(q), reach); w += c; s += c * (1 if h[0] is None else (h[3] / reach) ** .7 * .6)
        out[k] = s / max(w, 1e-6)
    return out
