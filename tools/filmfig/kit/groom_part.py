"""The hair of a figure as one part of the recipe: hair, brows, beard, moustache. Contract: figures/SCHEMA.md and kit/part.py.
load(recipe) -> D (names looked up in kit/hair.json, `set` = changed fields); make(head, D) -> Result, plain arrays. Lengths in the tables are head radii, so every style fits every head."""
import copy, json, os
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from . import groom as G, groom_beard as B, groom_brow as W, groom_wreath as Ring
from .part import Moving, Piece, Result
HERE = os.path.dirname(os.path.abspath(__file__)); SHEET = {'cloth': 'hair_solid', 'color': '#ffffff'}


def known(): J = json.load(open(HERE + '/hair.json')); return {k: sorted(v) for k, v in J.items()}


def load(recipe):
    """recipe = the field `hair` (or the whole recipe)"""
    r = recipe.get('hair', recipe) or {}; J = json.load(open(HERE + '/hair.json'))
    def pick(shelf, name):
        if name not in J[shelf]: raise ValueError(f"hair: {shelf[:-1]} '{name}' is unknown; there are: {', '.join(sorted(J[shelf]))}")
        q = copy.deepcopy(J[shelf][name]); base = q.pop('from', None) if isinstance(q, dict) else None; return {**pick(shelf, base), **q} if base else q
    T = lambda key, else_: (lambda t: pick('tones', t) if isinstance(t, str) else t)(r.get(key, else_)); tones = r.get('tones', 'brown-dark'); D = dict(style=pick('styles', r['style']) if r.get('style') else None, beard=pick('beards', r['beard']) if r.get('beard') else None, brows=pick('brows', r.get('brows', 'plain'))); hair = T('tones', tones)
    dim = lambda t, k: [t[0], t[1], '#' + ''.join(f'{int(int(t[1][i:i + 2], 16) * (1 - k) + int(t[2][i:i + 2], 16) * k):02x}' for i in (1, 3, 5))]
    if D['style'] is not None: D['style'].update(tone=hair, name=r['style'], **r.get('set', {}))
    if D['beard'] is not None: D['beard']['tone'] = T('beard_tones', dim(hair, .86))
    if D['beard'] is not None and D['style'] is None: c = D['beard']['beard']; c['cheek'] = [[a, max(v, -.22 + max(a - 82, 0) * .012)] for a, v in c['cheek']]      # on a bare head the sideburn ends in a point beside the ear: there is no hair it could run into
    D['brows']['tone'] = T('brow_tones', dim(hair, D['brows'].get('dim', .7))); return D


def scale(D, H):
    """table in head radii -> the numbers kit/groom.py works with"""
    D = copy.deepcopy(D); L = [(r * np.sin(np.radians(a)), r * np.cos(np.radians(a))) for a, r in D['hairline']]; D['cap'] = L + [(-x, y) for x, y in L[::-1] if abs(x) > 1e-6]
    for k in ('fit', 'limit'):
        if D.get(k): D[k] = [v * H.hr for v in D[k]]
    for g in D.get('tails', []):                           # seat: the root of a tail stands that far off the skull of this head
        if 'seat' in g: p = np.array(g['p'], float); d = p[0] / np.linalg.norm(p[0]); g['p'] = (p + d * (float(H.r(*G.flat(d))) / H.hr + g['seat'] - np.linalg.norm(p[0]))).tolist()
    return D


def pieces(name, q, weigh, moves=None):
    """finished arrays -> Pieces, one per material (solid, loose rim)"""
    out = []
    for r, role in ((0, 'solid'), (1, 'rim')):
        F = [f for f, k in zip(q['F'], q['rim']) if min(k, 1) == r]
        if not F: continue
        used = np.unique(np.concatenate([np.array(f) for f in F])); new = np.zeros(len(q['V']), int); new[used] = np.arange(len(used)); c = lambda k: q[k][used]; F = Uv([tuple(int(new[i]) for i in f) for f in F]); F.keep = True; uv = c('UV'); F.uv = [uv[i] for f in F for i in f]; flow = c('D'); X, S = c('X'), c('S')
        out.append(Piece(name if not r else name + '_rim', c('V'), F, role, weigh='head' if weigh is None else {j: w[used] for j, w in weigh.items()}, tint=c('C'), strip=True, density=0., far='own', moves=None if moves is None else {k: m[used] for k, m in moves.items()},
                         attrs=dict(normal=c('N'), _FLOW=np.stack([flow[:, 0], flow[:, 2], -flow[:, 1]], 1), _SWAY=np.stack([S, ((X * .618) % 1.) * (X >= 0), np.maximum(X, 0)], 1))))
    return out


class Uv(list):
    """faces with uv per corner, as kit.wear.Faces"""
    uv = None; keep = False


def left(head): e = head.eyes; return np.asarray(e['eyeL'] if isinstance(e, dict) else e[0], float)


def marks(head):
    """landmarks for the beard: from the face table if it offers them, else measured"""
    k = getattr(head, 'marks', None); eye = left(head); return k if isinstance(k, B.Marks) else B.Marks(head.V, head.F, None, eye, head.centre[1], given=k)


def make(head, D):
    H = G.Head(np.asarray(head.V, float), [tuple(f) for f in head.F], head.centre); bv = [tuple(v) for v in head.V]; bf = [tuple(f) for f in head.F]; av, af = head.around if getattr(head, 'around', None) else ([], []); n = len(bv); bv = bv + [tuple(v) for v in av]; bf = bf + [tuple(i + n for i in f) for f in af]; n = len(bv); eye = left(head)
    trees = lambda V, F: BVHTree.FromPolygons(bv + [tuple(v) for v in V], bf + [tuple(i + n for i in f) for f in F]); skin = BVHTree.FromPolygons([tuple(v) for v in head.V], [tuple(f) for f in head.F]); out = Result(mats={'solid': SHEET, 'rim': {**SHEET, 'cloth': 'hair_rim'}}, far={1: [], 2: []}); tri = lambda F: sum(len(f) - 2 for f in F); far_ms = None
    ring = D['style'] if D['style'] and D['style'].get('wreath') else None; S = None if ring else D['style'] and scale(D['style'], H)
    if S:
        hat = getattr(head, 'hat', None); S['hat'] = BVHTree.FromPolygons([tuple(v) for v in hat[0]], [tuple(f) for f in hat[1]]) if hat else None; S['rim'] = getattr(head, 'rim', None); held = getattr(head, 'held', None); S['held'] = G.band(H, held) if held else None; S['eye'] = None if hat and not held else eye; M, ms, L = G.build(H, S); hangs = S.get('swing') and (S.get('tails') or any(m.get('hang') for m in ms)); None if S.get('tails') or hangs else G.loose(M, skin, H.hr); q = G.finish(M, trees, .30 * H.hr, S.get('floor', .34), H.c); bones, w, ends = G.swings(ms, H, q['V'], q['S'], q['X']) if hangs else ([], None, []); out.bones = bones; out.pieces += pieces('hair', q, w); out.outline = S.get('outline', S['name']) if not hat or held else ''; out.notes.update(hair=tri(q['F']), size=[round(float(np.ptp(q['V'][:, i])), 3) for i in range(3)], top=round(float(q['V'][:, 2].max()), 3))
        if S.get('tails') and S.get('band', 1): out.pieces += [tie(H, g, i) for i, g in enumerate(S['tails'])]; out.mats['tie'] = {'cloth': 'jersey', 'color': S.get('tie', '#c23b33')}
        if S.get('scarf'): out.pieces.append(scarf(H, S['scarf'], S.get('whorl', (0, -.15)))); out.mats['scarf'] = {'cloth': S['scarf'].get('cloth', 'jersey'), 'color': S['scarf']['color']}
        out.moving = [Moving('locks', S.get('look', 'curls'), 'hair', 'head', tuple(p.name for p in out.pieces if p.name.startswith('hair')), dict(whorl=[float(v) for v in H.at(np.array([[*S.get('whorl', (0, -.15)), .05]]))[0]], groups=S.get('groups', 6), joints=2 if S.get('look') == 'mop' else 1))] if not bones and S.get('look') != 'still' else [Moving('own', 'pony' if tail else 'lock', js[0][:-1], 'head', (), dict(joints=list(js), tip=[float(v) for v in e])) for js, e, tail in ends]
        if S['eye'] is not None: out.notes['seen'] = G.seen(H, S, skin, q['V'], q['F'])
        loose = {m['id'] for m in ms if 'tail' in m}; near = (q['V'], [f for f in q['F'] if int(q['X'][f[0]]) not in loose], q['C'], [l for l in L if l['mass'] not in loose])
        for lv in (1, 2): M, ms, L = G.build(H, S, lv, near); z = G.finish(M, trees, .30 * H.hr, S.get('floor', .34)); out.far[lv] += pieces('hair', z, None); out.notes[f'far{lv}'] = tri(z['F'])
    P = np.asarray(head.b.co if getattr(head, 'b', None) is not None else head.V, float); dark = np.zeros(len(P)); ink = None
    if S: dark, ink = scalp(H, S, P), blend(S['tone'], .30)
    if S and S.get('shaved'): dark, ink = np.maximum(dark, shaved(marks(head), S['shaved'], P, H, S)), blend(S['tone'], S['shaved'].get('ink', .30))
    if ring:
        K = marks(head)
        for lv in (0, 1, 2):
            M, E, s = Ring.build(K, ring, lv); G.ears(H, M, Ring.near(K, E)); None if 'across' not in ring['wreath'] else Ring.across(H, skin, ring, M, lv); q = G.finish(M, trees, .20 * H.hr, ring.get('floor', .6)); p = pieces('hair', q, None); out.notes[f'far{lv}' if lv else 'hair'] = tri(q['F'])
            if lv: out.far[lv] += p
            else: out.pieces += p
        o = ring['wreath'].get('shadow', 0); dark, ink = G.sm((s(P) / K.U + o) / (2 * o)) * .8 if o else np.clip(s(P) / (.05 * K.U), 0, 1), blend(ring['tone'], .30)
    if D['brows'] and getattr(head, 'brow_line', None) is not None:
        M, R = W.brows(head.brow_line, skin, D['brows']); q = G.finish(M, trees, .02, .6); mv = head.brow_moves(R) if getattr(head, 'brow_moves', None) else None; out.pieces += pieces('brows', q, None, mv); out.notes['brows'] = tri(q['F'])
    if D['beard']:
        K = marks(head); M, R, nb = B.beard(K, D['beard']); strapped(M, skin, getattr(head, 'strap', None)); G.ears(H, M, (lambda V: (np.abs(K.az(V)) > K.ear - 2) & (K.v(V) > -.22)) if getattr(K, 'ear', None) else None); q = G.finish(M, trees, .20 * H.hr, D['beard'].get('floor', .66)); out.pieces += pieces('beard', q, None, B.ride_on(K, R, head.V, head.shapes if getattr(head, 'ids', None) is None else {k: np.asarray(m)[head.ids] for k, m in head.shapes.items()})); out.notes['beard'] = tri(q['F']); sb, sl = B.share(K, D['beard']); near_face = np.linalg.norm(P - K.chin, axis=1) < 2.2 * K.U; dark = np.maximum(dark, np.where(near_face, G.sm(np.maximum(sb(P), sl(P)) / (.07 * K.U)), 0.)); ink = ink or blend(D['beard']['tone'], .30)
    out.stain = (dark, ink) if ink else None; return out


def strapped(M, skin, strap):
    """the chin strap of a helmet holds the beard down: hair under it lies between skin and strap, next to it it rises again"""
    if strap is None: return
    T = BVHTree.FromPolygons([tuple(v) for v in strap[0]], [tuple(f) for f in strap[1]])
    for V in M.V:
        for i, v in enumerate(V):
            p, n = skin.find_nearest(tuple(v))[:2]; q = T.find_nearest(p, .03)[0] if p is not None else None
            if q is None: continue
            up = (q - p).dot(n); off = (q - p - n * up).length; top = max(up - .0025, .0002) + .8 * max(off - .005, 0); h = (type(p)(tuple(v)) - p).dot(n)
            if off < .014 and h > top: V[i] = np.array(p + n * top)


def blend(t, k): return '#' + ''.join(f'{round(int(t[0][i:i + 2], 16) * (1 - k) + int(t[1][i:i + 2], 16) * k):02x}' for i in (1, 3, 5))


def shaved(K, W, P, H, D):
    """share per point of the body: sides and nape shorn to the skin, painted, no hair. The field `shaved` of a style: its edges as in `wreath` (groom_wreath), share = (at the upper end of the ear and higher, at the lower edge), soft = how wide the edge runs out, in heights eye to chin, ink = blend of the two tones, line = a hairline (as in the style) up to which the front and the temples are painted too, where the solid hair ends further in, fade = as in the style, for that line"""
    E = Ring.Ears(K); up, low = W.get('share', (.9, .4)); t = np.clip((K.v(P) - E.top) / max(E.low + W['low'][-1][1] - E.top, 1e-6), 0, 1); d = G.sm(Ring.share(K, E, W)(P) / (W.get('soft', .08) * K.U)) * (up + (low - up) * t)
    return np.maximum(d, up * scalp(H, dict(cap=scale(dict(hairline=W['line']), H)['cap'], whorl=D.get('whorl', (0, -.15)), fade=W.get('fade', .08)), P)) if W.get('line') else d


def scalp(H, D, P):
    """share per point of the body: 1 where hair grows, so no bare skin shines through between two locks. fade = share of the way from the whorl to the hairline over which it ends"""
    d = P - H.c; r = np.linalg.norm(d, axis=1); A = np.asarray(D['cap'], float); c = np.array(D.get('whorl', (0, -.15)), float); out = np.zeros(len(P))
    for i in np.flatnonzero((r < np.where(d[:, 2] > .45 * r, 1.7, 1.25) * H.hr) & (d[:, 2] > -.9 * H.hr)):
        q = np.array(G.flat(d[i] / r[i])) - c; n = np.hypot(*q)
        if n < 1e-6 or (np.hypot(*(q + c)) > .7 and r[i] > 1.12 * float(H.r(*(q + c)))): out[i] = n < 1e-6; continue                 # the ear stays skin; higher up it is the skull itself
        k = n / G.reach(A, c, q / n); out[i] = G.sm((1. - k) / D.get('fade', .20)); b = D.get('bald')
        if b: out[i] *= G.sm((k - b[0] - .03) / .08) * (abs(np.degrees(np.arctan2(*q))) > b[1])
    return out


def scarf(H, g, c):
    """a cloth over the hair, tied at the nape: edge = [(degrees, distance from the crown), ..], h = height over the skin (middle, edge), folds = how far they stand up towards the knot, tails = length of the two ends, all in head radii"""
    n, k = 60, 9; a = np.linspace(0, G.TAU, n, endpoint=False); q = np.degrees(np.minimum(a, G.TAU - a)); far = np.interp(q, *np.array(g['edge'], float).T); d = np.stack([np.sin(a), np.cos(a)], 1); back = G.sm((q - 60) / 110); P = [np.array([[*c, g['h'][0]]])]
    for j in range(1, k + 1):
        t = j / k; r = np.stack([G.reach(np.array(g_), np.array(c, float), e) for g_ in [d * far[:, None]] for e in d]) * t; z = g['h'][0] + (g['h'][1] - g['h'][0]) * t ** 2 + g['folds'] * t * back * (np.sin(9 * a + 1.3 * np.sin(3 * a)) * .6 + .4 * np.sin(17 * a + 1)); P.append(np.c_[np.array(c) + d * r[:, None], z])
    P += [P[-1] * [1, 1, 0] + [0, 0, g['h'][1] * .72], np.c_[np.array(c) + (P[-1][:, :2] - c) * .93, np.full(n, .02)]]; V = H.at(np.vstack(P)); N = G.unit(V - H.c); s = np.vstack(P)[:, 2] * H.hr
    for i, e in enumerate(N):                              # over the real skin, not only over the smooth head
        h = H.tree.ray_cast(Vector(H.c), Vector(e), .6)
        if h[0] is not None and h[3] < 1.09 * np.linalg.norm(V[i] - H.c): V[i] = H.c + e * max(np.linalg.norm(V[i] - H.c), h[3] + s[i])
    m = len(P) - 1; at = lambda j, i: 0 if j < 0 else 1 + j * n + i % n; F = [(0, at(0, i), at(0, i + 1)) for i in range(n)] + [(at(j, i), at(j + 1, i), at(j + 1, i + 1), at(j, i + 1)) for j in range(m - 1) for i in range(n)]; flat = np.vstack(P)[:, :2]; W = [V]; U = [flat * 1.6]; T = list(F); size = len(V)
    e = far[n // 2]; root = H.at(np.array([[0, -e, g['h'][1] + .06]]))[0]; down = np.array([0, .25, -1.]); L = g['tails'] * H.hr
    for s_, bend, long in ((1, .55, 1.), (-1, .35, .82), (0, 0, 0)):      # two ends and the knot
        x = np.linspace(0, 1, 9); S = root + (np.outer(x * L * long, down) + np.outer(L * bend * s_ * (x - .35 * x ** 2), [1., 0, 0]) + np.outer(L * .10 * np.sin(5 * x + s_), [0, 1., 0]) if s_ else np.outer((x - .5) * .26 * H.hr, [1., 0, 0])); w = H.hr * ((.05 + .17 * np.sin(np.pi * np.clip(x * .82 + .06, 0, 1)) ** .8) if s_ else .115 * np.sin(np.pi * np.clip(x, .04, .96)) ** .5); t = w * (.16 if s_ else .8); X = G.unit(np.cross(np.gradient(S, axis=0), [0, 1., 0])); Y = G.unit(np.cross(X, np.gradient(S, axis=0))); b = np.linspace(0, G.TAU, 8, endpoint=False); R = (S[:, None] + X[:, None] * (np.cos(b)[None, :, None] * w[:, None, None]) + Y[:, None] * (np.sin(b)[None, :, None] * t[:, None, None])).reshape(-1, 3); T += [(size + i * 8 + j, size + i * 8 + (j + 1) % 8, size + (i + 1) * 8 + (j + 1) % 8, size + (i + 1) * 8 + j) for i in range(8) for j in range(8)] + [tuple(size + j for j in range(8))[::-1], tuple(size + 64 + j for j in range(8))]; W.append(R); U.append(np.c_[np.tile(np.cos(b), 9) * .2, np.repeat(x, 8) * g['tails']]); size += len(R)
    U = np.vstack(U); F = Uv(T); F.uv = [U[i] for f in T for i in f]; return Piece('scarf', np.vstack(W), F, 'scarf', weigh='head', strip=True, attrs={})


def tie(H, g, i):
    """soft gathered band where a tail starts"""
    P = G.even(G.catmull(np.array(g['p'], float) * H.hr, 40), 40) + H.c; k0 = int(g.get('band_at', 3)); c, t = P[k0], G.unit((P[k0 + 2] - P[k0 - 2])[None])[0]; a = G.unit(np.cross(t, [1., 0, 0])[None])[0]; b = np.cross(t, a); r = (np.interp(k0 / 40, np.linspace(0, 1, len(g['r'])), g['r']) + g.get('ring', .17 * g.get('w', .5))) * H.hr; m, k = 20, 6; u, v = np.meshgrid(np.linspace(0, G.TAU, m, endpoint=False), np.linspace(0, G.TAU, k, endpoint=False), indexing='ij'); d = np.cos(u)[..., None] * a + np.sin(u)[..., None] * b; f = g.get('band', .075) * H.hr * (1 + g.get('ruffle', .22) * np.sin(u * 7 + 1.5 * np.sin(v))); V = (c + d * (r + f * np.cos(v))[..., None] + t * (f * 1.15 * np.sin(v))[..., None]).reshape(-1, 3); F = Uv([(p * k + q, p * k + (q + 1) % k, (p + 1) % m * k + (q + 1) % k, (p + 1) % m * k + q) for p in range(m) for q in range(k)]); F.uv = [np.array([p / m * 3 + (.15 if s in (2, 3) else 0), q / k + (.17 if s in (1, 2) else 0)]) for p in range(m) for q in range(k) for s in range(4)]; return Piece(f'tie{i}', V, F, 'tie', weigh='head', strip=True, attrs={})
