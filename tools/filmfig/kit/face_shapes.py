"""Face shapes: the same head built again from a changed face table, so every shape stays a clean sculpt.
variant(T, name) -> table, brow(W, name, T) -> brow, move(...) -> what each piece does. T['shapes'] = {name: {number: value}} changes the amounts."""
import copy
import numpy as np
from .shape import catmull

NAMES = ['blinkL', 'blinkR', 'lookUp', 'lookDown', 'browUp', 'browDown', 'smile', 'open', 'sneer', 'fear', 'slack', 'wide', 'blinkMidL', 'blinkMidR']
SHUT_MOUTHS = ['closed', 'press', 'bare', 'frown']          # play one of them, or shares that sum up to 1. On a mouth that rests closed, `closed` changes next to nothing
LINE_GAP, LINE_DROOP = .8, .8                               # a mouth that is a line at rest needs less way than one that stands open
# Only the blinks close an eye. Shapes add up when they are played, so a brow or a sneer that lowered the lids much would push them through each other in anger and pain.
# amounts for an eyeball of 20 px: lid up / down in the middle, mouth, cheeks (forward, up), jaw
AMOUNT = dict(blink=dict(seam=1.3), lookUp=dict(up=1.3, low=1.2), lookDown=dict(up=-4.4, low=-.8), browUp=dict(up=.6), browDown=dict(up=-.7, low=.6, inner=3), smile=dict(low=1.7, cheek=(1.3, 2.2), wide=3.4, smile=2.1, lips=(-.3, -.3)), open=dict(jaw=9., wide=-1.2, smile=-2.5),
              sneer=dict(low=1.2, up=-.5, inner=3, cheek=(.6, 1.2), wide=-.4, smile=-4.7, rise=.9, lips=(-.7, -.9)), fear=dict(up=1.5, low=-.5, wide=-2.6, smile=-6.3, rise=-.4, lips=(-.5, -.7)), closed=dict(jaw='shut'), press=dict(jaw='shut', droop=1., lips=(-1., -1.2), wide=1.), bare=dict(jaw='shut', gap=9., droop=1.5, wide=3.5, meet=0., lips=(-.6, -.6), cheek=(1.6, 2.6), low=.8), frown=dict(jaw='shut', droop=7., wide=-1., lips=(-.3, .4)), wide=dict(up=3., low=-1.2), slack=dict(up=-9., low=0, jaw=3., wide=-.6, smile=-1.8, cheek=(-.7, -1.4)))
SHUT = {'blink': 1., 'blinkMid': .5}
is_blink = lambda n: n.startswith('blink')


def lessen(A, k):
    """amounts are counted in sizes of the eye: a mouth that is small for its eyes moves less, or its lips fold over at the corners"""
    f = lambda v: tuple(q * k for q in v) if isinstance(v, (tuple, list)) else v if isinstance(v, str) else v * k
    return A if k == 1 else {q: f(v) if q in ('wide', 'smile', 'rise', 'jaw', 'lips', 'gap', 'droop') else v for q, v in A.items()}


GIVE = dict(fear=(.8, 1., .9), frown=(.65, 1., 0), sneer=(1.9, .4, .4), slack=(1.9, 1., 0), bare=(0, 1., 0), press=(0, 1., 0), browDown=(0, 0, .6))          # share of a friendly mouth, of a sad one and of heavy lids that the mood takes back
def give_way(A, name, T):
    """the settings of a face are its character at rest; a strong mood takes them back and ends where it would on the plain base. So nobody smiles in pain or looks asleep in a fight, and corners that hang already are not pulled down twice, where they would fold over"""
    S = T.get('settled')
    if not S: return A
    A = {q: v * S['room'] if q in ('smile', 'droop') or q == 'jaw' and v != 'shut' else max(v - S['half'] * 20 / T['eye']['r'], min(v, 0)) if q == 'wide' else v for q, v in A.items()}          # small chin and jaw: less skin to pull; a wide mouth widens no further than that of the base
    if name not in GIVE: return A
    glad, sad, lid = GIVE[name]; s = S['smile'] * 20 / T['eye']['r']; more = glad * 4 * np.tanh(s / 4) if s > 0 else sad * s; k, way = ('droop', 1) if name in ('frown', 'bare', 'press') else ('smile', -1); pull = way * A.get(k, 0); A = {**A, k: way * max(pull + more, min(pull, 0))}
    if lid and S['lid'] < 0: A['up'] = A.get('up', 0) - lid * 20 * S['lid']
    return A


def variant(T, name):
    D = copy.deepcopy(T); D['shape'] = name; D['mouth_at_rest'] = T['mouth']; E, M = D['eye'], D['mouth']; u = E['r'] / 20; A = AMOUNT['blink' if is_blink(name) else name] | T.get('shapes', {}).get('blink' if is_blink(name) else name, {}); A = give_way(lessen(A, M.get('move', 1.)), name, T); X = [x for x, _ in E['upper']]; cx, hw = (min(X) + max(X)) / 2, (max(X) - min(X)) / 2 * 1.01; mid = lambda x, o=0: max(1 - ((x + o * u - cx) / hw) ** 2, 0)
    E['rim'] = (E['upper'], E['lower']); y0 = M['y']; o0 = M.get('open', 0); mouth_low = lambda y: y > y0 + 1        # the socket is that of the open eye in every shape
    if is_blink(name):
        k = SHUT[name]; lo = [(x, y + A['seam'] * k * u * mid(x)) for x, y in E['lower']]; ends = E['upper'][0], E['upper'][-1]; lo[0], lo[-1] = ends; E['closed'] = (E['upper'], E['upper_off']); s = np.linspace(0, 1, 9); down = np.array([(x, y + .3 * u * mid(x)) for x, y in lo])
        E['upper'] = [tuple(p) for p in catmull(np.array(E['upper'], float), s) * (1 - k) + catmull(down, s) * k] if k < 1 else [tuple(p) for p in down]; E['lower'] = lo; E['upper_off'] = [(q * u, r * u) for q, r in ((0, 1.2), (1, 2.2), (2, 2.4), (3, 2.4), (4, 2.4))]; E['lower_off'] = [(q, r * (.35 if i == 0 else .8)) for i, (q, r) in enumerate(E['lower_off'])] if k < 1 else [(q * u, r * u) for q, r in (((0, 1.1), (.7, 2.2), (1.9, 2.8)) if A.get('even') else ((0, 1.0), (.7, 1.6), (1.9, 1.9)))]
        if k < 1 and A.get('weary'): a_, c_ = X[0], X[-1]; q = lambda x: np.sin(np.pi * (x - a_) / (c_ - a_)) * np.cos(np.pi * (x - a_) / (c_ - a_)); E['upper'] = [(x, y + 2 * A['weary'] * u * q(x)) for x, y in E['upper']]          # half shut, the lid of a slanted eye hangs level or lower at the temple, or tired looks sly
        return D          # half open the lower lid stays on the ball; shut, there is nothing to see. `even`: the lower lid then stands further off the ball, or the ball shows through it when brow and nose push too; and see follow_lids
    for k, key in (('up', 'upper'), ('low', 'lower')):
        if k in A: E[key] = [(x, y + A[k] * u * mid(x, A.get('inner', 0) * (k == 'up'))) for x, y in E[key]]
    if 'tilt' in A: a_, c_ = X[0], X[-1]; q = lambda x: np.sin(np.pi * (x - a_) / (c_ - a_)) * np.cos(np.pi * (x - a_) / (c_ - a_)); E['upper'] = [(x, y - 2 * A['tilt'] * u * q(x)) for x, y in E['upper']]          # an angry lid: low towards the nose, high towards the temple
    if 'temple' in A: a_, c_ = X[0], X[-1]; g = lambda x: A['temple'] * u * max((x - a_) / (c_ - a_), 0) ** 3; E['upper'], E['lower'] = ([(x, y + g(x)) for x, y in E[k]] for k in ('upper', 'lower'))          # and its outer corner rises
    if 'cheek' in A: f, r = A['cheek']; top = E['y'] + 15.5 * u; D['points'] = [(x, d + f * u, y - r * u, w) if y > top else (x, d, y, w) for x, d, y, w in D['points']]
    for k in ('wide', 'smile', 'rise'):
        if k in A: q = {'wide': 'half', 'smile': 'smile' if 'corner' not in M else 'corner', 'rise': 'y'}[k]; M[q] = M[q] + A[k] * u * (-1 if k == 'rise' or q == 'corner' else 1)
    if 'ridge' in A:                                                          # the brow's bone comes forward and down over the eye: (row, half height, forward, down) in px
        r, h, f, g = A['ridge']; w_ = lambda y: np.exp(-((y - r) / h) ** 2); D['line'] = [(d + f * w_(y), y + g * w_(y)) for d, y in D['line']]; D['points'] = [(x, d + f * w_(y), y + g * w_(y), w) for x, d, y, w in D['points']]
    if 'lips' in A: M['up'] += A['lips'][0] * u; M['low'] += A['lips'][1] * u
    if 'jaw' in A and 'corner' in M:
        m = A.get('meet', 0) * o0 * (A['jaw'] == 'shut'); open_jaw(D, (m - o0 + A.get('gap', 0) * u) if A['jaw'] == 'shut' else A['jaw'] * u, y0, o0, A.get('forward', .22))          # meet: share of the way that the upper lip comes down to the lower one
        if A['jaw'] == 'shut': g = max(A.get('gap', 0) * u, .1); M['y'] += m; M['open'] = g; M['corner'] = M['y'] + .5 * g + A.get('droop', 3.) * u; M['power'] = A.get('power', M['power'] if A.get('gap') else [1.5, 1.5])          # shut lips share one gentle line, or a hole stays open beside each corner
    elif name in SHUT_MOUTHS and name != 'closed':                            # a mouth that rests closed or nearly so: only the lips move, the jaw stays
        g = A.get('gap', 0) * LINE_GAP * u; M['y'] -= .45 * (g - (0 if 'hangs' in M else o0)) * (g > 0) - .3 * o0 * (g == 0); M['open'] = max(g, 0.) ; M['smile'] -= A.get('droop', 0) * LINE_DROOP * u; M['up'] = max(M['up'], .4 * u); M['low'] = max(M['low'], .5 * u); D['jaw_stays'] = True; b = M['y']; c = max(y for _, y in D['line'])
        f = lambda y: (M['y'] + M['open'] - y0 - o0) * np.clip((y - b) / 3, 0, 1) * np.clip((c - 4 * u - y) / (9 * u), 0, 1); D['line'] = [(d, y + f(y)) for d, y in D['line']]
        if 'lower_lip' in D: D['lower_lip'] = [(d, y + M['open'] - o0) for d, y in D['lower_lip']]
    elif 'jaw' in A:                                                          # everything below the mouth follows the jaw
        k = -(o0 - .1) if A['jaw'] == 'shut' else A['jaw'] * u; M['open'] = o0 + k; b = y0 + o0 * .5; f = lambda y: k * np.clip((y - b) / 3, 0, 1); D['line'] = [(d - .22 * k * (y > b), y + f(y)) for d, y in D['line']]; D['points'] = [(x, d - .09 * k * (y > y0 - 10 * u), y + .33 * k * (y > y0 - 10 * u), w) for x, d, y, w in D['points']]
        D['skull'] = [(y + k * np.clip((y - y0 + 5.7 * u) / (14 * u), 0, 1), *r) for y, *r in D['skull']]; D['chin'] = [(d - .22 * k, y + k) for d, y in D['chin']]; g = D['jaw_limit']
        if callable(g): D['jaw_limit'] = lambda q: g(q) + k * np.interp(q, [0, 1.3, 1.6], [1, .4, 0])
        else: D['jaw_limit'] = (g[0], [v + k * np.interp(q, [0, 1.3, 1.6], [1, .4, 0]) for q, v in zip(*g)])
        for key, half in (('zmap', 1), ('zmap_side', .7)):
            if key in D: D[key] = [(z, y + half * k * float(np.clip((y - b + 2) / 6, 0, 1))) for z, y in D[key]]
        if 'lower_lip' in D: D['lower_lip'] = [(d - .8 * u, y + k) for d, y in D['lower_lip']]
    dy = M['y'] - y0
    if dy and 'upper_lip' in D: D['upper_lip'] = [(d, y + dy) for d, y in D['upper_lip']]; D['lower_lip'] = [(d, y + dy) for d, y in D['lower_lip']]
    return D


def open_jaw(D, k, y0, o0, forward):
    """a mouth that already stands open: the opening is stretched or closed as a whole, the cheeks follow over a longer way"""
    M = D['mouth']; inner = lambda y: np.clip((y - y0) / o0, 0, 1); outer = lambda y: (lambda t: t * t * (3 - 2 * t))(np.clip((y - y0 + .5 * o0) / (1.7 * o0), 0, 1)); M['open'] = o0 + k; M['corner'] += k * M.get('hinge', .5); wide = max(r[1] for r in D['skull'])
    D['line'] = [(d - forward * k * inner(y), y + k * inner(y)) for d, y in D['line']]; D['points'] = [(x, d - .6 * forward * k * outer(y), y + k * outer(y) * (1 - .5 * min(x / wide, 1)), w) for x, d, y, w in D['points']]
    D['skull'] = [(y + k * outer(y), *r) for y, *r in D['skull']]; D['chin'] = [(d - forward * k, y + k) for d, y in D['chin']]; g = D['jaw_limit']; low = lambda q: k * np.interp(q, [0, 1.3, 1.6], [1, .4, 0])
    D['jaw_limit'] = (lambda q: g(q) + low(q)) if callable(g) else (g[0], [v + low(q) for q, v in zip(*g)])
    for key, half in (('zmap', 1), ('zmap_side', .7)):
        if key in D: D[key] = [(z, y + half * k * float(inner(y) if half == 1 else outer(y))) for z, y in D[key]]


def brow(W, name, T):
    if 'pts_r' in W: R = brow({k: v for k, v in dict(W, pts=W['pts_r']).items() if k != 'pts_r'}, name, T)['pts']; return dict(brow({k: v for k, v in W.items() if k != 'pts_r'}, name, T), pts_r=R)
    W = copy.deepcopy(W); u = T['eye']['r'] / 20; X = [p[0] for p in W['pts']]; a, c = min(X), max(X); t = lambda x: (x - a) / (c - a); q = T.get('shapes', {}).get(name, {}).get('brow', 1.) * u
    f = dict(browUp=lambda s: (0, -4.6), lookUp=lambda s: (0, -1.2), browDown=lambda s: (np.interp(s, [0, .7], [-1.6, 0]), np.interp(s, [0, .5, 1], [3.4, 1.8, -.8])), smile=lambda s: (0, -.9), wide=lambda s: (0, -1.4), open=lambda s: (0, 0), slack=lambda s: (0, np.interp(s, [0, .5, 1], [2.6, 1.2, .8])), sneer=lambda s: (-1.6 * (s < .5), np.interp(s, [0, .5, 1], [3.8, 2.4, 0])), fear=lambda s: (-.8 * (s < .3), np.interp(s, [0, .5, 1], [-5.6, -3.6, -.6]))).get(name)
    v = T.get('shapes', {}).get(name, {}).get('v')                            # where each part of the brow goes, inner to outer end, px: a brow that slopes sadly at rest needs more than a push to make a V
    if v: W['pts'] = [(x - 2.4 * u * max(0, 1 - 1.6 * t(x)), y + np.interp(t(x), np.linspace(0, 1, len(v)), v)) for x, y in W['pts']]; return W
    if f: W['pts'] = [(x + f(t(x))[0] * q, y + f(t(x))[1] * q) for x, y in W['pts']]
    return W


def move(T, W, solve, parts, names=NAMES):
    """solve(T) -> body, parts(body, T, W) -> {piece: points of the left side in sheet pixels}. Yields name, body move in metres, {piece: move in pixels}, table; blinks of one side come as their own names"""
    b0 = solve(T); rest = parts(b0, T, W); st = {}
    for n in names:
        k = n[:-1] if is_blink(n) else n
        if k not in st:
            D = variant(T, k); b = solve(D); p = parts(b, D, brow(W, k, T)); full = b.co - b0.co; even = is_blink(k) and T.get('shapes', {}).get('blink', {}).get('even'); full = (follow_lids if even else calm)(b0, full / T['px'], T) * T['px'] if 'px' in T and (even or not is_blink(k)) else full; full = lining(b0, full) if k in ('smile', 'fear', 'sneer') and not T['mouth'].get('open') else full; st[k] = full, {q: p[q] - rest[q] for q in p}, D
            if k == 'blinkMid': st[k] = st[k][0] - .5 * st['blink'][0], {q: v - .5 * st['blink'][1][q] for q, v in st[k][1].items()}, D       # added on the way: weight 4 w (1 - w) beside the blink's w
        yield (n, *st[k])


def follow_lids(b, d, T, reach=9., rounds=200):
    """a blink moves the lids and nothing else: the skin round them follows evenly and rests `reach` further out (sizes of the eye). Laid out anew, the skin between eye and nose crumpled"""
    from kit import face
    k = T['eye']['r'] / 20; m = max(len(n) for n in b.nb); L = np.array([[*n, *[-1] * (m - len(n))] for n in b.nb]); ok = (L >= 0)[..., None]; num = np.maximum(ok.sum(1), 1); own = {v for g in face.lid_columns(b) for c in g for v in c[:4]}; own = np.array(sorted(own | {b.mir[v] for v in own} | set(b.verts('eyebag', only=True).tolist())))
    P = b.co / T['px']; near = np.full(len(d), 1e9)
    for i in range(0, len(own), 64): near = np.minimum(near, np.linalg.norm(P[:, None] - P[own[i:i + 64]][None], axis=2).min(1))
    free = (near > 0) & (near < reach * k); out = np.where((near < reach * k)[:, None], d, 0.)
    for i in range(rounds): out[free] = ((out[L] * ok).sum(1) / num)[free]
    return out


def lining(b, d, rounds=80):
    """the inside of the mouth follows the edge of the lips evenly. Laid out anew it went its own way, and came out through the lips when a smile was played backwards (sorrow, pain) or on top of another shape"""
    edge = {int(v) for q in ('skull', 'jaw') for v in b.border(q, 'mouthbag', left=False)}; pts = np.array([v for v in b.verts('mouthbag', only=True) if v not in edge]); L = [b.nb[v] for v in pts]; d = d.copy(); d[pts] = 0
    for i in range(rounds): d[pts] = [d[q].mean(0) for q in L]
    return d


def calm(b, d, T, rounds=60):
    """a point that moves very differently from its neighbours is pulled back towards their mean: each pose is laid out anew, and single points then settle elsewhere. The lids' edges stay exact, lips may differ a little more"""
    from kit import face
    k = T['eye']['r'] / 20; m = max(len(n) for n in b.nb); L = np.array([[*n, *[-1] * (m - len(n))] for n in b.nb]); ok = (L >= 0)[..., None]; num = np.maximum(ok.sum(1), 1); most = np.full(len(d), .45 * k); lips = np.array(sorted({*getattr(b, 'lips', ()), *getattr(b, 'lip_at', ())}), int); most[lips] = 1.1 * k
    for c in sum(map(list, face.lid_columns(b)), []): most[c[0]] = most[b.mir[c[0]]] = 1e9
    d = d.copy()
    for i in range(rounds): a = (d[L] * ok).sum(1) / num; e = d - a; j = np.linalg.norm(e, axis=1); f = np.minimum(1, most / np.maximum(j, 1e-9))[:, None]; d = np.where(f < 1, a + e * (.5 * f + .5 * np.maximum(f, .5)), d)
    return d


def carry(co, faces, o, near):
    """moves of the base body's points -> moves of the points of the game mesh o, blended inside the closest base face that looks the same way. The two skins of a lip or a lid lie closer together than the game mesh is exact, so distance alone mixes them up"""
    from mathutils.bvhtree import BVHTree
    from mathutils.interpolate import poly_3d_calc
    from mathutils import Vector
    faces = [tuple(f) for f in faces]; tree = BVHTree.FromPolygons([tuple(p) for p in co], faces); V = o.data.vertices; I, W = np.zeros((len(V), 4), int), np.zeros((len(V), 4)); sign = np.sign(np.median([tree.find_nearest(v.co)[1].dot(v.normal) for v in V])); lost = 0
    for k, v in enumerate(V):
        L = [h for h in tree.find_nearest_range(v.co, near) if h[1].dot(v.normal) * sign > .25]; q, _, f, _ = min(L, key=lambda h: h[3]) if L else tree.find_nearest(v.co); lost += not L
        c = faces[f][:4]; I[k, :len(c)] = c; W[k, :len(c)] = poly_3d_calc([Vector(co[i]) for i in c], q)
    own = np.zeros(len(V), int); o.data.attributes['bid'].data.foreach_get('value', own); own = np.clip(own, 0, len(co) - 1); P = np.zeros(len(V) * 3); V.foreach_get('co', P); same = np.flatnonzero(np.linalg.norm(co[own] - P.reshape(-1, 3), axis=1) < .07 * near)
    I[same] = own[same][:, None]; W[same] = [1, 0, 0, 0]                                       # points that are still points of the base body move exactly as those do
    print('T shapes carried, own points:', len(same), 'points without a face of the same side:', lost, 'of', len(V)); return lambda m: (m[I] * W[..., None]).sum(1)


def hold_cut(P, faces, reach):
    """0 at the open edge where the head was cut from the body (the largest border of the mesh, and every other that runs round the back of the neck: under a hat the opened scalp is the larger one) to 1 at the distance `reach`: a shape must not tear it from the neck"""
    from collections import Counter
    E = Counter(tuple(sorted((f[i], f[i - 1]))) for f in faces for i in range(len(f))); nb = {}
    for (a, c), k in E.items():
        if k == 1: nb.setdefault(a, []).append(c); nb.setdefault(c, []).append(a)
    seen, rings = set(), []
    for v in nb:
        if v in seen: continue
        ring = [v]; seen.add(v)
        for q in ring: new = [j for j in nb[q] if j not in seen]; seen.update(new); ring += new
        rings.append(ring)
    if not rings: return np.ones(len(P))
    size = lambda r: np.ptp(P[r], axis=0).sum(); most = max(rings, key=size); lo, hi = P.min(0), P.max(0); neck = lambda r: size(r) > .15 * size(most) and P[r][:, 2].min() < lo[2] + .2 * (hi[2] - lo[2]) and P[r][:, 1].max() > lo[1] + .5 * (hi[1] - lo[1]); best = [v for r in rings if r is most or neck(r) for v in r]
    t = np.clip(np.min(np.linalg.norm(P[:, None] - P[np.array(best)][None], axis=2), axis=1) / reach, 0, 1); return t * t * (3 - 2 * t)


def one_side(n, x, soft):
    """share of a blink per point: left, right or all"""
    return np.clip((x if n[-1] == 'L' else -x) / soft + .5, 0, 1) if is_blink(n) else np.ones(len(x))
