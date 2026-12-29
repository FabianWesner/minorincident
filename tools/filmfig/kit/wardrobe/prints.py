"""What is printed or woven into a cloth: letters, stripes, flowers, splashes. Letters are thin pieces of their own and keep their colour in every palette; all else is
painted into the picture of the garment and costs the game no triangle. The words are ours: no brand, no sign of a real organisation."""
import numpy as np
from .. import wear as W
from . import tops
from .sweater import TAU, FAR, height

arc = lambda x, y, a, b, r, q, n=9: [(x + a * np.cos(t), y + b * np.sin(t)) for t in np.linspace(np.radians(r), np.radians(q), n)]
O = arc(.32, .5, .32, .5, 90, 450, 21); BOW = lambda y, r, x=.30, w=.28: [(0, y + r), (x, y + r), *arc(x, y, w, r, 90, -90)[1:-1], (x, y - r), (0, y - r)]
# strokes of every letter on a field 1 high, y upwards, and its width
FONT = {'A': (.68, [[(0, 0), (.34, 1), (.68, 0)], [(.13, .34), (.55, .34)]]), 'B': (.60, [[(0, 0), (0, 1)], BOW(.76, .24, .28, .25), BOW(.26, .26)]), 'C': (.62, [arc(.34, .5, .34, .5, 48, 312, 15)]), 'D': (.64, [[(0, 0), (0, 1)], BOW(.5, .5, .24, .40)]),
        'E': (.52, [[(.52, 1), (0, 1), (0, 0), (.52, 0)], [(0, .52), (.44, .52)]]), 'F': (.50, [[(.50, 1), (0, 1), (0, 0)], [(0, .50), (.42, .50)]]), 'G': (.66, [arc(.34, .5, .34, .5, 48, 340, 16) + [(.66, .46), (.40, .46)]]), 'H': (.62, [[(0, 0), (0, 1)], [(.62, 0), (.62, 1)], [(0, .5), (.62, .5)]]),
        'I': (0., [[(0, 0), (0, 1)]]), 'J': (.46, [[(.46, 1), (.46, .26), *arc(.23, .25, .23, .25, 0, -170)[1:]]]), 'K': (.60, [[(0, 0), (0, 1)], [(.58, 1), (.02, .42)], [(.20, .58), (.60, 0)]]), 'L': (.48, [[(0, 1), (0, 0), (.48, 0)]]), 'M': (.80, [[(0, 0), (.06, 1), (.40, .28), (.74, 1), (.80, 0)]]),
        'N': (.62, [[(0, 0), (0, 1), (.62, 0), (.62, 1)]]), 'O': (.64, [O]), 'P': (.58, [[(0, 0), (0, 1)], BOW(.73, .27)]), 'Q': (.66, [O, [(.40, .26), (.66, -.04)]]), 'R': (.60, [[(0, 0), (0, 1)], BOW(.74, .26), [(.28, .48), (.60, 0)]]),
        'S': (.56, [arc(.28, .75, .27, .25, 35, 270, 11) + arc(.28, .25, .28, .25, 90, -145, 11)[1:]]), 'T': (.62, [[(0, 1), (.62, 1)], [(.31, 1), (.31, 0)]]), 'U': (.62, [[(0, 1), (0, .32), *arc(.31, .31, .31, .31, 180, 360)[1:-1], (.62, .32), (.62, 1)]]), 'V': (.66, [[(0, 1), (.33, 0), (.66, 1)]]),
        'W': (.92, [[(0, 1), (.22, 0), (.46, .74), (.70, 0), (.92, 1)]]), 'X': (.62, [[(0, 0), (.62, 1)], [(0, 1), (.62, 0)]]), 'Y': (.62, [[(0, 1), (.31, .48), (.62, 1)], [(.31, .48), (.31, 0)]]), 'Z': (.58, [[(0, 1), (.58, 1), (0, 0), (.58, 0)]]),
        '0': (.60, [arc(.30, .5, .30, .5, 90, 450, 21)]), '1': (.24, [[(0, .80), (.24, 1), (.24, 0)]]), '2': (.56, [arc(.28, .72, .28, .28, 160, -35, 10) + [(0, 0), (.58, 0)]]), '3': (.56, [arc(.27, .75, .27, .25, 150, -90, 11), arc(.27, .26, .29, .26, 90, -150, 11)]), '4': (.62, [[(.46, 0), (.46, 1), (0, .30), (.62, .30)]]),
        '5': (.56, [[(.52, 1), (.06, 1), (.03, .56), *arc(.27, .32, .29, .32, 110, -145, 11)]]), '6': (.58, [arc(.29, .30, .29, .30, 90, 450, 17), [(.02, .36), (.10, .70), (.40, 1)]]), '7': (.56, [[(0, 1), (.56, 1), (.18, 0)]]), '8': (.58, [arc(.29, .76, .25, .24, 90, 450, 15), arc(.29, .26, .29, .26, 90, 450, 15)]), '9': (.58, [arc(.29, .70, .29, .30, 90, 450, 17), [(.56, .64), (.48, .30), (.18, 0)]]),
        '-': (.34, [[(0, .48), (.34, .48)]]), '.': (0., [[(0, 0), (0, .03)]]), '+': (.56, [[(0, .48), (.56, .48)], [(.28, .20), (.28, .76)]]), '&': (.66, [[(.66, 0), (.14, .66), *arc(.30, .80, .18, .20, 200, -20, 8), (.06, .36), *arc(.26, .24, .25, .24, 160, 330, 7), (.62, .44)]]),
        '~': (.62, [[(.31, -.02), *arc(.31, .30, .31, .32, -60, 40, 6), (.40, .74), (.34, 1.02), (.20, .72), *arc(.31, .30, .31, .32, 150, 240, 6), (.31, -.02)], [(.31, .18), (.31, .42)]])}          # ~ a small flame


def stroke(P, w, least):
    """a line of the font as a flat band: points (n, 2), faces"""
    P = np.array(P, float); Q = [P[0]]
    for a, b in zip(P[:-1], P[1:]): k = max(1, int(np.ceil(np.linalg.norm(b - a) / least))); Q += [a + (b - a) * i / k for i in range(1, k + 1)]
    Q = np.array(Q); shut = np.linalg.norm(Q[0] - Q[-1]) < 1e-6; d = np.diff(Q, axis=0); d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    T = np.vstack([d[:1] + d[-1:], d[1:] + d[:-1], d[:1] + d[-1:]]) if shut else np.vstack([d[:1], d[1:] + d[:-1], d[-1:]]); T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9); B = np.stack([-T[:, 1], T[:, 0]], 1); D = np.vstack([d, d[-1:]])
    wide = np.minimum(1 / np.maximum(np.abs((T * D).sum(1)), .3), 1.6) * w / 2          # a corner is wider, so both arms keep their thickness
    if not shut: Q[0] -= T[0] * w * .5; Q[-1] += T[-1] * w * .5          # ends as long as they are thick
    V = np.vstack([Q + B * wide[:, None], Q - B * wide[:, None]]); m = len(Q); return V, [(i, m + i, m + i + 1, i + 1) for i in range(m - 1)]


def write(text, size, weight, gap, least):
    """a word, its middle at (0, 0)"""
    x, V, F, o = 0., [], [], 0
    for c in text.upper():
        if c == ' ': x += .42; continue
        if c not in FONT: raise SystemExit(f'print: no letter {c!r}. There are: {"".join(FONT)}')
        w, L = FONT[c]
        for l in L: P, G = stroke([(a + x, b) for a, b in l], weight, least); V.append(P); F += [tuple(i + o for i in f) for f in G]; o += len(P)
        x += w + gap + weight
    V = np.vstack(V); V[:, 0] -= (V[:, 0].min() + V[:, 0].max()) / 2; V[:, 1] -= .5; return V * size, F


def lay(S, p, P, off, up=(0, 0, -1), bend=0.):
    """flat points (right, up) onto the surface S round p"""
    q, n, R, U = S.frame(p, up); out = []
    for x, y in P: o = q + R * x + U * (y - bend * x * x); h = S.cast(o + n * 30, -n); a, b = h if h else (o, n); out.append(a + b * off)
    return np.array(out), n


def put(s, S, p, D, name='print', rule='trunk'):
    """one word on a surface: `text`, `size` = height in chest widths, `weight` of the strokes and `gap` in heights, `bend` > 0: the ends lower than the middle, `room` = half the width there is: a longer word is written smaller"""
    size = D['size'] * s.M.wide; word = lambda size: write(D['text'], size, D.get('weight', .17), D.get('gap', .12), .10 if s.film else .30); V, F = word(size); far = np.abs(V[:, 0]).max(); V, F = word(size * D['room'] / far) if far > D.get('room', far) else (V, F); X, n = lay(S, p, V, .8 if s.film else 1.7, bend=D.get('bend', 0.) / s.M.wide); G = W.Faces(F if W.normals(X, F).sum(0) @ n > 0 else [f[::-1] for f in F]); G.uv = np.array([V[i] for f in G for i in f]); G.keep = True; s.add(name, X, G, D['mat'], rule)


def letters(s, D):
    """a word on the chest or the back: `at` = (chest widths from the middle, share of the way down), `back`: true"""
    for L in D['lines'] if 'lines' in D else [D]:
        L = {**D, **L}; x, q = L['at']; z = float(s.M.z(height(s.D, q))); k = -1 if L.get('back') else 1; hit = s.on['trunk'].cast((x * s.M.wide, k * FAR, z), (0, -k, 0))
        if hit: put(s, s.on['trunk'], hit[0], L)


def among(s, names):
    """the pieces of this layer by their short names, sleeves on both sides"""
    tag = getattr(s, 'tag', ''); return [(q, q.name[len(tag):]) for q in s.pieces if getattr(q, 'layer', None) is s and not q.host and q.name[len(tag):].rstrip('LR') in names]


def stripes(s, D):
    """woven stripes round trunk and sleeves: `every` units of the cloth, `share` of it in the second colour. Painted: the game model has them in its picture"""
    if not s.film: return
    for q, name in among(s, D.get('on', ('trunk', 'sleeve'))):
        V = q.V; far = s.T.flat(V)[:, 2] - s.T.y0; way = np.array([0, 0, 1.])
        if q.rule == 'sleeve': m = np.array([np.sign(V[:, 0].mean()), 1, 1]); C = s.L.frame(np.array([0.]))[0][0]; E = s.L.frame(np.array([1.]))[0][0]; X = (E - C) / np.linalg.norm(E - C); far = (V * m - C) @ X; way = X * m
        cut = far + D.get('from', 0.); at = cut % D['every']; w = D.get('share', .5) * D['every']; to = np.array([0., w, D['every']])[np.abs(at[:, None] - [0., w, D['every']]).argmin(1)] - at; N = W.normals(V, q.F); go = way - N * (N @ way)[:, None]; size = np.linalg.norm(go, axis=1); near = (np.abs(to) < D.get('snap', 1.3)) & (size > .6)          # the points nearest to an edge of a stripe go onto it, along the cloth: a straight line instead of steps
        q.V = V = V + np.where(near[:, None], go / np.maximum(size, .1)[:, None] ** 2 * to[:, None], 0); far = far + np.where(near, to, 0)
        on = np.array([((far[list(f)].mean() + D.get('from', 0.)) / D['every']) % 1 < D.get('share', .5) for f in q.F]); parted(s, q, on, name, D['mat'])


def parted(s, q, on, name, mat):
    """the faces `on` get another cloth and are painted onto the piece they were cut from"""
    c = np.cumsum([0] + [len(f) for f in q.F]); uv = getattr(q.F, 'uv', None); out = []
    for hit in (~on, on):
        ids = np.flatnonzero(hit); use = sorted({v for i in ids for v in q.F[i]}); ix = {v: j for j, v in enumerate(use)}; H = W.Faces([tuple(ix[v] for v in q.F[i]) for i in ids]); H.keep = True
        if uv is not None and len(ids): H.uv = np.vstack([uv[c[i]:c[i + 1]] for i in ids])
        out.append((q.V[use], H))
    if len(out[0][1]) and len(out[1][1]): (q.V, q.F), (V, F) = out; s.add('stripe', V, F, mat, q.rule, host=name)


def spots(S, every, rng, rim=0.):
    """places on a surface no nearer to each other than `every` and to its border than `rim`"""
    E = np.array([S.V[i] for e in W.border_edges(S.F) for i in e] or [[1e9] * 3])
    T = W.tri(S.F); A = np.linalg.norm(np.cross(S.V[T[:, 1]] - S.V[T[:, 0]], S.V[T[:, 2]] - S.V[T[:, 0]]), axis=1); out = np.zeros((0, 3))
    for t in rng.choice(len(T), 6000, p=A / A.sum()):
        u, v = rng.random(2); u, v = (1 - u, 1 - v) if u + v > 1 else (u, v); p = S.V[T[t, 0]] * (1 - u - v) + S.V[T[t, 1]] * u + S.V[T[t, 2]] * v
        if (not len(out) or np.linalg.norm(out - p, axis=1).min() > every) and np.linalg.norm(E - p, axis=1).min() > rim: out = np.vstack([out, p])
    return out


def outward(S, p, V, F):
    """a decal with its face to the outside"""
    if W.normals(V, F).sum(0) @ S.frame(p)[1] > 0: return V, F
    G = W.Faces([f[::-1] for f in F]); G.__dict__.update({k: v for k, v in vars(F).items() if k != 'uv'}) if hasattr(F, '__dict__') else None; uv = getattr(F, 'uv', None)
    if uv is not None: c = np.cumsum([0] + [len(f) for f in F]); G.uv = np.vstack([uv[c[i]:c[i + 1]][::-1] for i in range(len(F))])
    return V, G


def flower(s, S, p, r, turn, D, host, rule):
    a = np.linspace(0, TAU, 60, endpoint=False); k = r * (.50 + .50 * np.abs(np.cos(D.get('petals', 5) / 2 * (a - turn))) ** .7); s.add('flower', *outward(S, p, *W.decal(S, p, np.stack([k * np.cos(a), k * np.sin(a)], 1), .25, 1.0, 5, n=80)), D['mat'], rule, host=host); a = a[::5]; s.add('flower', *outward(S, p, *W.decal(S, p, .27 * r * np.stack([np.cos(a), np.sin(a)], 1), .5, 1.3, 2, n=20)), D['heart'], rule, host=host)


def flowers(s, D):
    """printed flowers all over: `size` = radius, `every` = distance, in chest widths"""
    if not s.film: return
    rng = np.random.default_rng(D.get('seed', 4)); g = s.M.wide
    for q, name in among(s, D.get('on', ('trunk', 'skirt', 'sleeve'))):
        S = s.on.get(name.rstrip('LR')) if q.rule != 'sleeve' else None; S = S or W.Surface(q.V, list(q.F)[:len(q.F) // 2])
        for p in spots(S, D['every'] * g, rng, 1.1 * D['size'] * g): flower(s, S, p, D['size'] * g * rng.uniform(.85, 1.1), rng.uniform(0, TAU), D, name, q.rule)


def emblem(s, D):
    """a small stitched sign on the chest, a sun by default: `at` as for a pocket, `size` = radius in chest widths"""
    x, q = D['at']; h = s.on['trunk'].cast((x * s.M.wide, FAR, float(s.M.z(height(s.D, q)))), (0, -1, 0))
    if h and s.film: flower(s, s.on['trunk'], h[0], D['size'] * s.M.wide, 0., {'petals': 8, 'heart': D['mat'], **D}, 'trunk', 'trunk')


def splash(s, S, p, r, rng, mat, host, rule):
    """a splash with drops round it, some of them run down"""
    a = np.linspace(0, TAU, 90, endpoint=False); k = .52 + .10 * np.sin(3 * a + rng.uniform(0, 7)) + .07 * np.sin(5 * a + rng.uniform(0, 7))
    for t in rng.uniform(0, TAU, 7): k += rng.uniform(.10, .50) * np.exp(-(np.angle(np.exp(1j * (a - t))) / rng.uniform(.08, .17)) ** 2)
    for t, l in ((-np.pi / 2 + .25, .9), (-np.pi / 2 - .30, .55)): k += l * rng.uniform(.5, 1.) * np.exp(-(np.angle(np.exp(1j * (a - t))) / .11) ** 2)
    s.add('stain', *W.decal(S, p, r * np.stack([k * np.cos(a), -k * np.sin(a)], 1), .2, .9, 6, n=110), mat, rule, host=host); q, n, R, U = S.frame(p)
    for t in rng.uniform(0, TAU, 6):
        c = q + (R * np.cos(t) + U * np.sin(t)) * r * rng.uniform(.95, 1.7); h = S.cast(c + n * 25, -n); e = np.linspace(0, TAU, 14, endpoint=False); w = r * rng.uniform(.05, .13)
        if h: s.add('stain', *W.decal(S, h[0], w * np.stack([np.cos(e), np.sin(e) * rng.uniform(1, 1.8)], 1), .2, .9, 2, n=18), mat, rule, host=host)


tops.PIECES.update(letters=letters, stripes=stripes, flowers=flowers, emblem=emblem)
