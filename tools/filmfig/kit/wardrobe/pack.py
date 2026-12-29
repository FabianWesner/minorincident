"""School backpack: soft box with a front pocket under a flap, side pockets, buckles, handle, shoulder straps with sliders, and a patch sewn on behind.
Drawn once, 120 wide, 68 deep and 162 high, with its middle at 0; the cut's `size` (half width, depth, height in chest widths) fits it to a body. x his left, y forward, z down."""
import numpy as np
from .. import wear as W
from ..part import Moving
from ..shape import catmull
from .sweater import TAU, FAR, IN

ring = lambda n, x, y, a, b: [(x + a * np.cos(k), y + b * np.sin(k)) for k in np.linspace(0, TAU, n, endpoint=False)]


JOINT = 'backpackSocket'          # the pack swings a little on its straps (life/tune.ts: pack)


def both(pts): return [pts, [(-x, y) for x, y in pts]]


def corgi():
    """head of a dog, front view: (outline, material, thickness, height over the pack, middle, dome). x right, y down"""
    face = [(-27, 5), (-23, -8), (-12, -14), (0, -15), (12, -14), (23, -8), (27, 5), (22, 17), (10, 23), (0, 24), (-10, 23), (-22, 17)]
    out = [([(-27, 5), (-25, -6), (-24.6, -20), (-22, -31), (-17, -27), (-11, -15), (0, -15), (11, -15), (17, -27), (22, -31), (24.6, -20), (25, -6), (27, 5), (22, 17), (10, 23), (0, 24), (-10, 23), (-22, 17)], 'patch_orange', 1.2, .1, (0, 8), 0), (face, 'patch_orange', 1.8, .2, None, 1.)]
    for s in (1, -1):
        out += [([(24 * s, -6), (24.5 * s, -20), (22 * s, -31), (17 * s, -27), (8 * s, -14), (14 * s, -8)], 'patch_orange', 1.6, .1, (19 * s, -15), 0), ([(21.5 * s, -12), (22 * s, -20), (20.6 * s, -25), (17 * s, -20), (13 * s, -14), (17 * s, -10)], 'patch_pink', .5, 1.7, (18.5 * s, -16), 0),
                (ring(12, 11 * s, 0, 3.4, 3.8), 'patch_dark', .7, 3.1, (11 * s, 0), 0), (ring(8, 11 * s + 1, -1.4, 1.1, 1.1), 'patch_white', .2, 3.8, (11 * s + 1, -1.4), 0)]
    out += [([(-26, 9), (-15, 6), (-7, 4), (-3.4, -5), (-2.4, -14), (2.4, -14), (3.4, -5), (7, 4), (15, 6), (26, 9), (21, 17.5), (10, 23), (0, 24), (-10, 23), (-21, 17.5)], 'patch_white', .8, 2., (0, 10), 1.), (ring(12, 0, 8, 5, 3.4), 'patch_dark', .8, 3.6, (0, 8), 0), ([(0, 13), (4, 15), (3.6, 21), (0, 23.5), (-3.6, 21), (-4, 15)], 'patch_pink', .6, 3.4, (0, 18), 0)]
    return out + [([(0, 11), (.8 * s, 13.6), (5 * s, 15.6), (9 * s, 13.4), (5 * s, 14.2), (1.6 * s, 12.6)], 'patch_dark', .4, 3.5, (3 * s, 14.4), 0) for s in (1, -1)]


def slice_():
    """a slice of pizza, its tip down: (outline, material, thickness, height over the pack, middle, dome)"""
    rim = [(-27, -20), (-24, -27), (-12, -31), (0, -32), (12, -31), (24, -27), (27, -20)]
    return [([*rim, (24, -15), (3, 31), (0, 34), (-3, 31), (-24, -15)], 'patch_crust', 1.2, .1, (0, -4), 0), ([(-21, -17), (0, -21), (21, -17), (1.6, 26), (0, 28), (-1.6, 26)], 'patch_red', .9, 1.2, (0, -3), 0),
            *((ring(16, x, y, r, r), 'patch_cheese', .8, 2., (x, y), 0) for x, y, r in ((-8, -10, 5.2), (8, -7, 4.6), (-1, 8, 4.4)))]


PATCHES = dict(corgi=corgi, slice=slice_)


def soft(P):
    """stuffed cloth: slow uneven bulges, away from the middle"""
    x, d, y = P.T; w = np.sin(x * .11 + 1.3) * np.sin(y * .083 + .4) + .6 * np.sin(d * .17 + y * .12) + .5 * np.sin(x * .21 - y * .16 + 2); n = P / np.maximum(np.linalg.norm(P, axis=1, keepdims=True), 1e-6); return P + n * (.9 * w)[:, None]


def backpack(s, D, T, over, c):
    """T = what is worn outermost on the trunk, over = the same with neck and shoulders for the straps, c = middle of the pack"""
    g = s.M.wide; k = np.array(D['size']) * g / [60, 34, 81]; u = float(k.mean()); mat, trim, web, plastic = D['mat'], D['trim'], D['web'], D['metal']
    def put(name, V, F, m, sub=1): s.add('bag_' + name, np.asarray(V, float) * k + c, F, m, '@' + JOINT, sub=sub)
    box = lambda at, half, r, seg=4, shape=None: W.rbox(np.array(at, float), half, r, seg, shape)
    def belly(q, V): V = V.copy(); V[:, 0] *= 1 - .07 * np.clip(-q[:, 2], 0, 1) ** 2; V[:, 1] -= np.where(q[:, 1] < 0, 5 * (1 - q[:, 2] ** 2) * (1 - q[:, 0] ** 2), 0); V[:, 1] += 7 * np.clip(-q[:, 2], 0, 1) * (q[:, 1] < 0); return V
    round_ = lambda q, V: V + np.stack([0 * q[:, 0], -3 * (1 - q[:, 0] ** 2) * (q[:, 1] < 0), 0 * q[:, 0]], 1)
    V, F = box((0, 0, 0), (60, 34, 81), 24, 5, belly); V = soft(V); put('body', V, F, mat); B = W.Surface(V, F)
    for d, r in ((-14, 1.5), (15, 1.1)):                 # piping and zip run right round
        H = [B.cast(np.array([0, d, 0.]) + v * 200, -v) for v in (np.array([np.sin(a), 0, -np.cos(a)]) for a in np.linspace(0, TAU, 72, endpoint=False))]; put('piping', *W.tube(np.array([h[0] + h[1] * .4 for h in H]), r, 6, True, up=np.array([h[1] for h in H])), trim, 0)
    V, F = box((0, -33, 51), (48, 14, 27), 9, 4, round_); put('pocket', V, F, mat); Q = W.Surface(V, F); V, F = box((0, -34, 31), (51, 16.5, 10), 5, 3, round_); put('flap', V, F, mat); L = W.Surface(V, F)
    way = [L.near((0, -74, y)) for y in (24, 30, 36)] + [(Q.near((0, -74, y))[0] + [0, -1.2, 0], np.array([0, -1., 0])) for y in (44, 54, 66)]; put('tongue', *W.ribbon(np.array([p for p, _ in way]), np.array([n for _, n in way]), 17, 2.4, 20), web); q = way[3][0] + [0, -3, -2]
    put('buckle', *box(q, (10.5, 2.6, 8), 2, 3), plastic); put('buckle', *box(q + [0, -2.2, 0], (6.5, 1.6, 4.5), 1.2, 2), web)
    for m in (1, -1):
        put('side', *box((60 * m, 1, 52), (10, 24, 27), 8, 4, lambda q, V: V + np.stack([m * 2.5 * (1 - q[:, 1] ** 2) * (1 - q[:, 2] ** 2) * (q[:, 0] * m > 0), 0 * V[:, 0], 0 * V[:, 0]], 1)), mat); put('rim', *box((60.3 * m, 1, 26), (10.3, 24.2, 2.2), 2., 3), trim)
        put('sideweb', *box((61.5 * m, -8, -18), (2.6, 17, 5), 1.6, 3), web); put('sidebuckle', *box((63.5 * m, -14, -18), (3, 9, 8), 2, 3), plastic)
    put('handle', *W.tube(catmull(np.array([(-18, 22, -76), (-17.5, 20, -88), (-9, 19, -93), (9, 19, -93), (17.5, 20, -88), (18, 22, -76.)]), 24), 3.4, 8, flat=.8), plastic); put('handletab', *box((0, 2, -79), (9, 9, 3), 2, 3), plastic); put('pull', *box((-51, -15, -54), (2.6, 2.6, 9), 1.6, 3), plastic)
    for pts, m, th, off, mid, dome in PATCHES[D['patch']]() if D.get('patch') else (): put('patch' if off < 1 else 'patchtop', *W.decal(B, (0, -114, -8), pts, th, off, 4, mid, n=70 if off < 1 else 40, dome=dome), m, 0)
    straps(s, D, over, c, k, u)


def carton(s, D, T, over, c):
    """stiff insulated box of a delivery driver: bound edges, a lid that reaches over, a pale panel with a patch behind, a clip and a handle. It hangs on the straps of the backpack"""
    H = np.array(D['size']) * s.M.wide; k = H / [60, 34, 81]; u = float(H[0]) / 60; w, d, h = H / u; mat, trim = D['mat'], D['trim']; box = lambda at, half, r, seg=3: W.rbox(np.array(at, float), half, r, seg)
    def put(name, V, F, m, sub=1): s.add('bag_' + name, np.asarray(V, float) * u + c, F, m, '@' + JOINT, sub=sub)
    put('body', *box((0, 0, 7), (w, d, h - 7), 6, 4), mat); put('lid', *box((0, 0, 11 - h), (w + 3, d + 3, 11), 5, 4), mat); q = np.linspace(26 - h, h - 5, 12)
    for x in (1, -1):
        for y in (1, -1): put('piping', *W.tube(np.stack([0 * q + x * (w - 1.4), 0 * q + y * (d - 1.4), q], 1), 2.4, 6), trim)
    for z, m in ((22 - h, 3.6), (h - 3, -1.)): put('piping', *W.tube(np.array([(x, y, z) for x, y in square(w + m, d + m, 7)]), 2., 6, True), trim)
    V, F = box((0, -d, 17), (w * .74, 2., h * .62), 1.8, 3); put('panel', V, F, D['panel']); B = W.Surface(V, F)
    for pts, m, th, off, mid, dome in PATCHES[D['patch']]() if D.get('patch') else (): put('patch' if off < 1 else 'patchtop', *W.decal(B, (0, -d - 80, 17), [(1.12 * x, 1.12 * y) for x, y in pts], th, off, 4, tuple(1.12 * x for x in mid), n=70 if off < 1 else 40, dome=dome), m, 0)
    put('tongue', *box((0, -d - 4.2, 20 - h), (7, 1.4, 13), 1.2), D['web']); put('buckle', *box((0, -d - 6, 27 - h), (9.5, 2.4, 6.5), 2), D['metal'])
    put('handle', *W.tube(catmull(np.array([(-20, 4, 1 - h), (-19, 4, -9 - h), (-9, 4, -13 - h), (9, 4, -13 - h), (19, 4, -9 - h), (20, 4, 1 - h)]), 24), 3.4, 8, flat=.8), D['metal'])
    straps(s, D, over, c, k, float(np.mean([.0187, .0194, .0205])) * s.M.wide)


def square(w, d, r, n=6):
    """outline of a box from above, its corners rounded"""
    return [(sx * (w - r) + r * np.cos(a), sy * (d - r) + r * np.sin(a)) for i, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))) for a in (i + np.linspace(0, 1, n)) * np.pi / 2]


def straps(s, D, T, c, k, u):
    """from the top of the pack over the shoulder, down in front and back under the arm to its lower corner, lying on the clothes"""
    M = s.M; g = M.wide; x = D.get('strap_at', .50) * g; w = 20 * u; top, low = c[2] - 74 * k[2], c[2] + 58 * k[2]; back = c[1] + 30 * k[1]; arm = M.J['armL'][2]; H = []; s.pack = back + .06 * g, M.J['armL'][1] + .10 * g, JOINT; s.loose = bool(D.get('loose')); s.hung = np.array([[0, back, top], [0, c[1], c[2] + 40 * k[2]]])          # held at the top of the straps
    mid = M.J['armL'][1]; o = arm + .25 * g; fan = []       # a fan of rays round the shoulder joint finds the way over it without cutting a corner
    for q in np.linspace(-.62, .98, 13) * np.pi / 2: v = np.array([0, np.sin(q), -np.cos(q)]); fan.append(T.cast(np.array([x, mid, o]) + v * 1.8 * g, -v))
    front = [T.cast((x * (1 + .16 * t), FAR, z), IN) for t, z in zip(np.linspace(.2, 1, 5), np.linspace(o + .25 * g, low - .55 * g, 5))]; side = [T.cast((FAR, y, z), (-1, 0, 0)) for y, z in ((.30 * g + mid, low - .38 * g), (mid - .10 * g, low - .22 * g))]
    H = [(np.array([x * .92, back, top]), np.array([0, -.3, -1.]))] + [h for h in fan + front if h and abs(h[1][0]) < .85] + [h for h in side if h] + [(np.array([.80 * 60 * k[0], back, low]), np.array([1., .1, 0]))]; P = np.array([h[0] + h[1] * 2.6 for h in H]); N = np.array([h[1] for h in H])
    t = np.linspace(0, 1, 121)
    for m in (1, -1):
        A, B = P * [m, 1, 1], N * [m, 1, 1]; s.add('bag_strap' + 'LR'[m < 0], *W.ribbon(A, B, w, 4.2 * u, 60, width_prof=[(0, 1), (.68, 1), (.76, .72), (1, .6)]), D['mat'], 'strap', sub=1)
        C = catmull(A, t); n = np.stack([np.interp(t, np.linspace(0, 1, len(B)), B[:, i]) for i in range(3)], 1); T_ = np.gradient(C, axis=0); T_ /= np.linalg.norm(T_, axis=1, keepdims=True); n -= (n * T_).sum(1)[:, None] * T_; n /= np.linalg.norm(n, axis=1, keepdims=True); side = np.cross(T_, n); on = slice(3, 84)
        for e in (1, -1):
            s.add('bag_strappipe', *W.tube(C[on] + side[on] * .48 * w * e + n[on] * 2. * u, 1.6 * u, 6, up=n[on]), D['trim'], 'strap'); s.seam(C[on] + side[on] * .33 * w * e + n[on] * 4.4 * u, n[on], 'bag_strap' + 'LR'[m < 0], D['thread'], rule='strap')
        i = int(np.flatnonzero((C[:, 1] > mid) & (C[:, 2] < o + .62 * (low - o)))[-1]); a = np.linspace(0, TAU, 32, endpoint=False); sq = lambda v: np.sign(v) * np.abs(v) ** .4; z = C[i] + n[i] * 4.6 * u; s.add('bag_slider', *W.tube(z + side[i] * (sq(np.cos(a)) * .46 * w)[:, None] + T_[i] * (sq(np.sin(a)) * 9 * u)[:, None], 1.9 * u, 8, True, up=n[i]), D['metal'], 'strap', sub=1); s.add('bag_slider', *W.tube(np.array([z - side[i] * .43 * w, z + n[i] * .6 * u, z + side[i] * .43 * w]), 1.7 * u, 8), D['metal'], 'strap', sub=1)


def moving(s):
    a, b = (tuple(map(float, s.M.m(q))) for q in s.hung); return [Moving('own', 'pack', 'pack', 'chest', (), dict(joints=[JOINT], tip=b))]


def more(s):
    """the joint itself, and the body of the pack for hair that falls on it. `loose` in the cut: bag and straps become a node "bag" of their own (forge.py, light.py), so that the motion can let go of it"""
    a, b = (tuple(map(float, s.M.m(q))) for q in s.hung); return dict(bones=[(JOINT, 'chest', a, b)], solids=[('pack', JOINT, b, ('bag_body',))], notes=dict(loose='bag') if s.loose else {})
