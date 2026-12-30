"""Torn clothes: `torn` 0..1 and `seed` in any line of an outfit. Works on finished pieces, so every garment can be torn:
hems are pulled up in notches (a function of the place, the same for film and game model; names and weights stay), one hole is cut, threads hang from the edges.
The seed picks the side. Skin that a hole or a raised hem shows goes to `tailor.bare` and is never hidden."""
import numpy as np
from .. import wear as W, plump
from .lower import threads
from .sweater import step, TAU


def notches(rng, n, wide=(.26, .50)):
    """depth 0..1 round a ring: a few sharp tears of different size on top of a slightly uneven edge"""
    at = np.arange(n) * TAU / n + rng.uniform(-.35, .35, n) * TAU / n; w = rng.uniform(*wide, n); h = rng.uniform(.35, 1., n); h[rng.integers(n)] = 1.
    return lambda a: np.max([k * np.maximum(1 - np.abs(plump.ang(np.asarray(a, float), c)) / b, 0) ** .85 for c, b, k in zip(at, w, h)], 0) * .88 + .12 * (.5 + .5 * np.sin(5 * np.asarray(a) + at[0]))


def cut(V, F, d, piece=None, outside=False):
    """leaves out what lies where d < 0. The nearest points slide onto the line; the sheet pixels of the faces are kept"""
    V = V.copy(); d = d.copy(); uv = getattr(F, 'uv', None); E = {tuple(sorted((q[k], q[(k + 1) % len(q)]))) for q in F for k in range(len(q))}; snap = {}
    for i, j in E:
        if d[i] * d[j] < 0:
            first = d[i] < 0 if outside else abs(d[i]) < abs(d[j])
            v, o = (i, j) if first else (j, i); t = d[v] / (d[v] - d[o])
            if v not in snap or t < snap[v][0]: snap[v] = (t, V[v] + (V[o] - V[v]) * t)
    for v, (_, p) in snap.items(): V[v] = p; d[v] = 0
    G, U, c = [], [], 0
    for q in F:
        k = [i for i, v in enumerate(q) if d[v] >= -1e-9]; whole = len(k) == len(q)
        if (whole or len(k) == 3) and max(d[v] for v in q) > 1e-9: G.append(tuple(q[i] for i in k)); U += [] if uv is None else [uv[c + i] for i in k]
        c += len(q)
    use = sorted({v for q in G for v in q}); ix = {v: i for i, v in enumerate(use)}; H = W.Faces([tuple(ix[v] for v in q) for q in G]); H.keep = getattr(F, 'keep', False)
    if uv is not None: H.uv = np.array(U)
    if hasattr(piece, 'seam'): piece.seam = piece.seam[use]
    return V[use], H


def hole(s, pieces, p, n, size, rng, away):
    """slit with an uneven edge at p; only cloth that faces the same way is cut. away = direction in which the threads fall"""
    M = s.M; tilt = rng.uniform(-.5, .5); u = np.cross(n, away); u /= np.linalg.norm(u); v = np.cross(n, u); u, v = u * np.cos(tilt) + v * np.sin(tilt), v * np.cos(tilt) - u * np.sin(tilt); w, h = size; f = rng.uniform(0, TAU, 2)
    edge = lambda a: 1 + .16 * np.sin(3 * a + f[0]) + .10 * np.sin(5 * a + f[1])
    def dist(P): q = P - p; x, y, z = q @ u / w, q @ v / h, q @ n; r = np.hypot(x, y); return np.where(np.abs(z) < .9 * max(w, h), (r - edge(np.arctan2(y, x))) * min(w, h), 99.)
    for q in pieces:
        d = dist(q.V)
        if d.min() < 0 and 'fray' not in q.name: q.V, q.F = cut(q.V, q.F, d, q)
    r = np.linalg.norm(M.P - p, axis=1); s.bare |= (r < 2.2 * max(w, h) + 2 * M.thick) & (M.b.normals() * [1, -1, -1] @ n > -.2)
    a = np.linspace(0, TAU, 6, endpoint=False) + rng.uniform(-.4, .4, 6); e = edge(a)[:, None]; P = p + (np.cos(a)[:, None] * u * w + np.sin(a)[:, None] * v * h) * e; into = p - P; into /= np.linalg.norm(into, axis=1, keepdims=True); return P, .7 * into + .5 * away, np.tile(n, (6, 1))


def join(A, B):
    """two cut parts of one piece as one again"""
    (V, F), (P, G) = A, B; H = W.Faces([*F, *(tuple(i + len(V) for i in q) for q in G)]); H.keep = getattr(F, 'keep', False); u, v = getattr(F, 'uv', None), getattr(G, 'uv', None)
    if u is not None: H.uv = np.vstack([u.reshape(-1, 2), v.reshape(-1, 2)])
    return np.vstack([V, P]), H


def jag(rng, n): x = np.arange(2 * n + 1) / (2 * n); y = np.where(np.arange(2 * n + 1) % 2, rng.uniform(.6, 1., 2 * n + 1), rng.uniform(0., .3, 2 * n + 1)); y[-1] = y[0]; return lambda a: np.interp((np.asarray(a, float) / TAU) % 1, x, y)          # few, large teeth: they have to be seen in the outline from far away


def drop(s, Q, d_, lost=(), keep=()):
    """cuts all of them; what is gone altogether leaves the garment. d_(P) > 0 stays"""
    for q in Q:
        if (q.host or q.name) in lost:          # take film stitches off with their host
            s.pieces[:] = [p for p in s.pieces if p is not q]
            continue
        d = d_(q.V)
        if d.min() >= 0: continue
        V, F = cut(q.V, q.F, d, q); lay = cut(q.lay, q.F, d)[0] if hasattr(q, 'lay') else None          # a lining takes its weights from where it lay before it was pressed down (tops.settle_layers): the same points of both, or it is pulled like rubber
        # Snapping the nearest end can consume every inside vertex of a narrow
        # pocket corner. In that case bring only the outside ends to the cut.
        if not len(F) and q.name in keep: V, F = cut(q.V, q.F, d, outside=True)
        if len(F):
            q.V, q.F = V, F
            if lay is not None: q.lay = lay
        else: s.pieces[:] = [p for p in s.pieces if p is not q]


def meant(s, line, a, b, r):
    """tells the checks which skin is shown on purpose: a capsule in the rest pose, no wider than the tear. Skin beside it still counts"""
    if not hasattr(s, 'tears'): s.tears = []
    q = [s.M.m(np.array([p], float))[0] for p in (a, b)]; s.tears.append((line, [[round(float(v), 4) for v in (p[0], p[2], -p[1])] for p in q] + [round(float(r * s.M.k), 4)]))


def shank(M): return M.J['footL'][2] - M.J['legL'][2]          # hip to ankle


def pocket_cut(L, k, edge):
    """Test the attachment on the trouser pattern. A lone tip of the flap or a film stitch cannot hold a pocket up."""
    y, h, d, w = L.side_pocket
    # Across the top of the bag, inset from the rim. The last point is the fastening.
    P = L.at(np.full(6, np.pi / 2), L.t(y - h * np.array([.85] * 5 + [.50])))
    P[:, 0] *= k
    P[:, 1] = d + w * np.array([-.8, -.4, 0, .4, .8, 0])
    support = edge(P)
    if max(support[:-1]) <= 0: return ('bag', 'flap', 'stud'), 0
    return (('stud',) if support[-1] <= 0 else ()), max(0, L.M.thick - support[2])


def seat_corner(s, line, side, k, rise):
    # Only a corner remains. The coarse hem can span the notch that held it.
    # Lift the remnant as a unit until the centre of its seam is above the cut,
    # then seat its innermost point against the leg.
    names = ('bag' + side, 'flap' + side)
    pocket = [q for q in s.pieces if q.line == line and (q.host or q.name) in names]
    if not pocket: return
    V = next(q.V for q in pocket if q.name == names[0])
    S = s.on['leg']
    gap = min(k * x - hit[0][0] for x, d, y in V if (hit := S.cast((abs(x) + 2 * s.M.wide, d, y - rise), (-1, 0, 0))))
    for q in pocket: q.V = q.V - [k * gap, 0, rise]


def half_leg(s, Q, k, rng):
    """one trouser leg is gone from the middle of the thigh down, k = 1 left. A bent knee pushes out through an edge within .10 shank of it (knee.ts), this one stays .20 away"""
    M, L, g = s.M, s.legs, s.M.wide; m = np.array([k, 1, 1.]); knee = M.J['shinL'][2]; c = L.at(np.array([0, np.pi / 2, np.pi, -np.pi / 2]), np.full(4, float(L.t(knee)))).mean(0); f = jag(rng, 4); line = lambda a: knee - (.20 + .15 * f(a)) * shank(M); turn = lambda P: np.arctan2(P[:, 0] - c[0], P[:, 1] - c[1])
    edge = lambda P: line(turn(P * m)) - P[:, 2]
    side = 'L' if k == 1 else 'R'
    lost, rise = pocket_cut(L, k, edge) if hasattr(L, 'side_pocket') else ((), 0)
    keep = {name + side for name in ('bag', 'flap', 'stud') if name not in lost}
    drop(s, [q for q in Q if q.rule == 'leg' and np.sign(q.V[:, 0].mean()) == k], edge, {name + side for name in lost}, keep)
    if rise: seat_corner(s, Q[0].line, side, k, rise)
    # Keep a little skin under each notch. A whole ring above the highest notch reaches through a close-fitting seat.
    s.bare |= (M.b.parts['leg'] > .5) & (np.sign(M.P[:, 0]) == k) & (edge(M.P) < .10 * g)
    q = np.array(M.J['footL'], float); j = np.array(M.J['shinL'], float); r = float(np.linalg.norm(L.at(np.array([np.pi / 2, -np.pi / 2]), np.full(2, float(L.t(knee - .25 * shank(M))))) - j + [0, 0, .25 * shank(M)], axis=1).max()); meant(s, next(q_ for q_ in Q if q_.rule == 'leg').line, (j - [0, 0, .33 * shank(M)]) * m, q * m, r)
    a = np.linspace(0, TAU, 20, endpoint=False) + rng.uniform(-.06, .06, 20); R = [follow_(L.at, j, float(L.t(line(j)))) for j in a]; return np.array([r[0] for r in R]) * m, np.tile([0, 0, 1.], (20, 1)), np.array([r[1] for r in R]) * m


def half_sleeve(s, Q, k, rng):
    """one sleeve has come off at the shoulder and hangs bunched round the forearm, k = 1 left"""
    M, g = s.M, s.M.wide; m = np.array([k, 1, 1.]); o = np.array(M.J['armL'], float); x = np.array(M.J['handL'], float) - o; x /= np.linalg.norm(x); u = np.cross(x, [0, 1., 0]); u /= np.linalg.norm(u); w = np.cross(x, u); mine = [q for q in Q if q.rule == 'sleeve' and np.sign(q.V[:, 0].mean()) == k]
    end = max(((q.V * m - o) @ x).max() for q in mine); f, h = jag(rng, 4), jag(rng, 3); turn = lambda P: np.arctan2((P - o) @ u, (P - o) @ w); away = lambda P: (P - o) @ x; upper = lambda a: (.10 + .16 * f(a)) * g; lower = lambda a: .20 * g + .20 * g * h(a); top = .52 * end
    def slide(P):
        l = away(P); r = (P - o) - l[:, None] * x; v = np.clip((l - .2 * g) / (end - .2 * g), 0, 1.2); return o + r * (1 + .30 * np.exp(-v / .12))[:, None] + (top + (end + .02 * g - top) * v)[:, None] * x
    for q in list(mine):
        P = q.V * m; A = cut(P, q.F, upper(turn(P)) - away(P)); B = cut(P, q.F, away(P) - lower(turn(P))); parts = [p for p in (A, (slide(B[0]), B[1]) if len(B[1]) else B) if len(p[1])]
        if not parts: s.pieces[:] = [p for p in s.pieces if p is not q]; continue
        V, F = parts[0] if len(parts) == 1 else join(*parts); q.V, q.F = V * m, F
    r = float(np.linalg.norm(M.arm(.35)[2])); meant(s, mine[0].line, (o + x * .06 * g) * m, (o + x * (top + .12 * g)) * m, 1.25 * r)
    drop(s, [q for q in Q if q.rule == 'skin'], lambda P: np.where(P[:, 0] * k > 0, upper(turn(P * m)) - away(P * m), 99.))          # the cloth cut from the skin below the armhole ends where the sleeve does
    s.bare |= (M.b.parts['arm'] > .5) & (np.sign(M.P[:, 0]) == k) & ((M.P * m - o) @ x < top + .35 * g) & (away(M.P * m) > upper(turn(M.P * m)) - .08 * g)          # above the tear it stays hidden: behind the armpit it lay right on the lining and came through


def back(s, own, Q, side, rng):
    """the back of the garment is torn open from the shoulder blade down, a flap hangs out of it"""
    g = s.M.wide; T = own.T; down = np.array([0, 0, 1.]); P, N = follow_(T.at, np.pi + side * .06, .62); N = N * [1, 1, 0]; N /= np.linalg.norm(N); w, h = .37 * g, .60 * g; u = np.cross(down, N); v = down * np.cos(.45) + u * np.sin(.45) * side; u = np.cross(v, N); f = jag(rng, 7); c = rng.uniform(0, TAU, 3); edge = lambda a: .70 + .36 * f(a) + .05 * np.sin(11 * a + c[0]) + .04 * np.sin(17 * a + c[1])
    def d_(V): q = V - P; X, Y = q @ u / w, q @ v / h; return np.where(np.abs(q @ N) < .6 * g, (np.hypot(X, Y) - edge(np.arctan2(Y, X))) * w, 99.)
    drop(s, [q for q in Q if q.rule in ('trunk', 'skin') and not q.name.startswith('fray')], d_); M = s.M; s.bare |= (np.hypot((M.P - P) @ u / w, (M.P - P) @ v / h) < 1.3) & (np.abs((M.P - P) @ N) < .6 * g) & (M.b.parts['arm'] < .3) & (M.b.normals() * [1, -1, -1] @ N > -.3)
    mid = T.at(np.array([0, np.pi]), np.array([.6, .6]))[:, 1].mean(); near = lambda q: follow_(T.at, np.arctan2(q[0], q[1] - mid), float(np.clip(T.t(q[2]), .02, .98)))
    # the flap: narrower and uneven towards its tip; it lies on the garment below the hole, only its tip curls up a little: hanging free it stood off like a small tail. A shirt below another top has none, it would push through that one's
    n, m = (22, 15) if s.film else (9, 7); X, Y = np.linspace(-1, 1, m), np.linspace(0, 1, n); fall = .50 * g * Y; out = .03 * g + .09 * g * Y ** 3; base = P + v * h * .84; q = []
    for y, a, o in zip(Y, fall, out):
        for x in X: r, k = near(base + u * w * .72 * x * (1 - .62 * y) * (1 + .12 * np.sin(9 * y + 2 * np.sign(x))) + down * (a + .05 * g * y * np.sin(5 * x + 1))); q.append(r + k * (o + .03 * g * y * x * x))
    q = np.array(q); F = [(i * m + j, i * m + j + 1, i * m + j + m + 1, i * m + j + m) for i in range(n - 1) for j in range(m - 1)]; main = next(q_ for q_ in Q if q_.rule == 'trunk' and not q_.host); s.now = main.line; F = F if W.normals(q, F).mean(0) @ N > 0 else [t[::-1] for t in F]; below = own in s.tops[1:]
    if not below: s.add(getattr(own, 'tag', '') + 'flap', *W.thicken(q, F, 0, 2.6), main.mat, 'trunk')
    if own is not s and not below: s.pieces[-1].layer = own
    meant(s, main.line, P - v * h * .55, P + v * h * .55, 1.12 * w)
    a = np.linspace(0, TAU, 34, endpoint=False) + rng.uniform(-.06, .06, 34); H = [near(P + (np.cos(k) * u * w + np.sin(k) * v * h) * edge(k)) for k in a]; R = np.array([k[0] for k in H]); into = P - R; into /= np.linalg.norm(into, axis=1, keepdims=True); tip = q.reshape(n, m, 3)[-1]; t = tip[np.linspace(0, m - 1, 6).astype(int)]; d = q.reshape(n, m, 3)[-1, m // 2] - q.reshape(n, m, 3)[-2, m // 2]; d /= np.linalg.norm(d); e = np.cross(u, d)
    if below: return R, .8 * into + .5 * down, np.array([k[1] for k in H])
    return np.vstack([R, t]), np.vstack([.8 * into + .5 * down, np.tile(d, (6, 1))]), np.vstack([np.array([k[1] for k in H]), np.tile(e, (6, 1))])


def tear(s, line, amount, seed, sign=None):
    """all pieces of one line of the outfit. sign = the one large tear that is known from far away: 'left' or 'right' (a sleeve, a trouser leg), 'back', or 'hem left': the trousers above a lost shoe"""
    M = s.M; Q = [q for q in s.pieces if q.line == line]
    if not Q or amount <= 0 and not sign: return
    rng = np.random.default_rng(seed); side = 1 if rng.random() < .5 else -1; g = M.wide; down = np.array([0, 0, 1.]); kinds = {q.rule for q in Q}; own = getattr(next((q for q in Q if hasattr(q, 'layer')), Q[0]), 'layer', s); new = []; marks = getattr(own, 'holes', None)
    def fringe(name, P, D, N, rule, long=.20): new.append((name, *threads(P, D, N, long * g * (.5 + .5 * amount), .10 * g, rng, (2, 4), .017 * g), rule))
    def pull(q, d): q.V = q.V - d
    ripped = {'left': 1, 'right': -1}.get(sign, 0)
    if sign and sign.startswith('hem '): side = 1 if sign == 'hem left' else -1
    if ripped and not {'sleeve', 'leg'} & kinds or sign == 'back' and 'trunk' not in kinds: raise SystemExit(f'ripped: {sign} does not fit this garment')
    if 'trunk' in kinds and hasattr(own, 'T') and hasattr(own, 'D'):
        T = own.T; lift = ragged(s, own, amount, rng); dressed = getattr(s, 'tops', None) or []; vest = any(hasattr(o, 'edge') for o in dressed[:-1])
        # below a vest lies only the lowest quarter of a chest width of the shirt (tops.show_only): the vest frays no higher than that and the shirt keeps its hem, or one looks through the notches at the skin
        if not (own.D.get('tuck') and (hasattr(s, 'legs') or hasattr(s, 'skirt'))) and not own.on.get('skirt'):
            for q in Q:
                if q.rule in ('trunk', 'skin'): pull(q, down * lift(q.V)[:, None])
            a = np.linspace(0, TAU, 34, endpoint=False) + rng.uniform(-.05, .05, 34); a = a[np.abs(plump.ang(a, 0)) > (.25 if T.open else 0)]; P, N = own_ring(T, a); fringe('frayhem', P - down * lift(P)[:, None] + down * .06 * g, np.tile(down, (len(a), 1)) + .1 * N, N, 'trunk')
            # A raised overshirt reveals the tucked shirt, not skin at the waistband.
            tucked = any(o is not own and o.D.get('tuck') for o in dressed) and hasattr(s, 'legs')
            if not tucked and not (vest and (hasattr(own, 'edge') or own is dressed[-1])): s.bare |= (M.b.parts['arm'] < .3) & (M.P[:, 2] > T.y1 - lift(M.P * [1, 1, 0] + down * T.y1) - .30 * g) & (M.P[:, 2] < min(T.y1, s.legs.y0 + .1 * g if hasattr(s, 'legs') else T.y1))          # below the waistband the trousers cover it; between vest and shirt nothing is bare
        if marks is not None: pass          # the garment says itself where its holes are, or that it has none
        elif ripped or sign == 'back': pass                     # one large tear is enough
        elif amount > .35 and (rng.random() < .5 or not own.D.get('sleeve')):
            a0, t0 = side * rng.uniform(.75, 1.05), rng.uniform(.56, .70); P, N = follow_(T.at, a0, t0); q = [q for q in Q if q.rule == 'trunk']; tops = getattr(s, 'tops', None) or []; worn = any(o is own for o in tops[:-1]); unseen = vest and not hasattr(own, 'edge'); over = unseen or worn and own.D.get('sleeve'); kept = s.bare.copy()
            fringe('frayhole', *hole(s, [] if over else q, P, N, (.24 * g * amount, .15 * g * amount), rng, down), 'trunk', .07)
            if over: new.pop()          # what lies below a garment with sleeves is only there where its openings show it (tops.show_only): the hole would look through to the skin. A shirt under a vest is not seen there at all. Drawn all the same, so that the other tears stay where the seed puts them
            if over or worn: s.bare = kept          # and no skin is bared below: a garment lies there, or none was cut (the ball round the hole kept the skin of the armpit, which came out through the shirt when one fell: sam-infected)
        elif amount > .35:
            L = own.L; t0 = rng.uniform(.38, .46); P, N = follow_(L.at, np.pi / 2 if L.at(np.array([np.pi / 2]), np.array([.4]))[0][0] > L.at(np.array([-np.pi / 2]), np.array([.4]))[0][0] else -np.pi / 2, t0); d = L.frame(np.array([t0]))[1][0]; m = np.array([-side, 1, 1.]); q = [q for q in Q if q.rule == 'sleeve' and np.sign(q.V[:, 0].mean()) == -side]
            c, x = (k[0] for k in L.frame(np.array([1.]))[:2]); short = float((c - np.array(M.J['armL'], float)) @ x) < 1.3 * g or float(np.linalg.norm(M.P - P * m, axis=1).min()) * M.k > .02; kept = s.bare.copy()          # on a short sleeve this place is the armhole, not the elbow; and through a hole in a sleeve that hangs 2 cm off the arm one looks past the arm: no hole there (drawn all the same, so that the other tears stay where the seed puts them)
            fringe('frayhole', *hole(s, [] if short else q, P * m, N * m, (.16 * g * amount, .11 * g * amount), rng, d * m), 'sleeve', .07)
            if short: new.pop(); s.bare = kept
            else: meant(s, line, P * m, L.frame(np.array([t0]))[0][0] * m, .19 * g * amount)          # from the cloth straight down into the arm: what one sees through the hole is the skin below it
    if sign == 'back': fringe('frayback', *back(s, own, Q, side, rng), 'trunk', .13); Q = [q for q in s.pieces if q.line == line]
    if 'sleeve' in kinds and ripped: side = ripped
    if 'sleeve' in kinds and hasattr(own, 'L'):
        L = own.L; f = notches(rng, 4, (.4, .8)); c, x = (k[0] for k in L.frame(np.array([1.]))[:2]); m = np.array([side, 1, 1.]); A = .42 * g * amount * float(np.clip((((c - np.array(M.J['armL'], float)) @ x) / g - .6) / 1.1, .3, 1)); u = np.cross(x, [0, 1., 0]); u /= np.linalg.norm(u); w = np.cross(x, u); long = max([q[0] for q in own.D.get('cuff') or [(0, 0)]])          # a short sleeve is pulled up less: else its cloth is pushed into the armpit, which opens when the arm goes forward
        turn = lambda P: np.arctan2((P - c) @ u, (P - c) @ w)
        lift = lambda P: A * f(turn(P)) * step(((P - c) @ x + 2.3 * A) / (2.3 * A))
        # The game sleeve has 16 columns, the cuff 30. A peak between columns can open
        # the seam. Fit a projecting cuff to the chords of the torn sleeve.
        projecting = not s.film and amount > 0 and long > -min(z for z, _ in own.D.get('cuff') or [(0, 0)])
        if projecting:
            ring = L.at(np.arange(16) * TAU / 16, np.ones(16))
            angle, height = turn(ring), lift(ring)
        for q in Q:
            if q.rule != 'sleeve' or np.sign(q.V[:, 0].mean()) != side: continue
            P = q.V * m; h = lift(P)
            if projecting and q.name.endswith(('cuffL', 'cuffR')):
                # Lap the join by one cloth thickness, tapering to zero at the free edge.
                h = np.interp(turn(P), angle, height, period=TAU) + M.thick * amount * (1 - step((P - c) @ x / long))
            pull(q, (x * h[:, None]) * m)
        a = np.linspace(0, TAU, 16, endpoint=False); P = np.array([follow_(L.at, k, 1.)[0] for k in a]); N = np.array([follow_(L.at, k, 1.)[1] for k in a]); P = P - x * lift(P)[:, None] + x * long * .8; fringe('fraycuff' + 'LR'[side < 0], P * m, np.tile(x * m, (16, 1)), N * m, 'sleeve', .15)
        if ripped: half_sleeve(s, Q, side, rng); Q = [q for q in s.pieces if q.line == line]
        arm = M.b.parts['arm']
        ids = np.flatnonzero((arm > .3) & (np.sign(M.P[:, 0]) == side))
        p = M.P[ids] * m
        along = (p - c) @ x
        if amount > 0 and not ripped and own.D.get('sleeve') and own.D['sleeve'][-1][0] <= 1:
            # Marking the whole band above the deepest notch as bare also
            # cancels the yoke's clearance inside the armpit. Follow the
            # actual cuff, keeping a cloth thickness under its edge.
            depth = long - A * f(turn(p)) - along
            s.bare[ids] |= depth < M.thick
            # The inside of a short sleeve folds against the trunk. Taper
            # the arm under that fold, leaving its exposed outline intact.
            radius = float(L.R[-1].mean())
            lower = step(((p - c) @ u / radius + .2) / .55)
            inside = step(depth / (.22 * radius)) * (1 - step((depth / radius - .45) / .45))
            inset = np.zeros(len(arm))
            inset[ids] = .16 * radius * inside * lower * step((arm[ids] - .3) / .4)
            s.lines[line]['back'].append(inset)
        else:
            s.bare[ids] |= along > -A - .3 * g
    if 'leg' in kinds and hasattr(s, 'legs'):
        L = s.legs; knee = M.J['shinL'][2]; top = max(knee + .25 * (L.y1 - knee), L.c + .5 * (L.y1 - L.c))
        for k in (1, -1):
            if k == ripped: fringe('frayleg' + 'LR'[k < 0], *half_leg(s, Q, k, rng), 'leg'); Q = [q for q in s.pieces if q.line == line]; continue
            f = notches(rng, 5, (.35, .65)); cut_ = ((.75 if sign and sign.startswith('hem ') else .42) if k == side else .05) * amount * (L.y1 - top); A = min(.34 * g * amount, .35 * (L.y1 - top)); mid = L.at(np.array([0, np.pi / 2, np.pi, -np.pi / 2]), np.ones(4)); c = mid.mean(0); m = np.array([k, 1, 1.])
            lift = lambda P, f=f, cut_=cut_, A=A, c=c: (cut_ + A * f(np.arctan2(P[:, 0] - c[0], P[:, 1] - c[1]))) * np.clip((P[:, 2] - top) / (L.y1 - top), 0, 1.) ** 1.25
            for q in Q:
                if q.rule == 'leg' and np.sign(q.V[:, 0].mean()) == k: pull(q, down * lift(q.V * m)[:, None])
            a = np.linspace(0, TAU, 22, endpoint=False) + rng.uniform(-.06, .06, 22); R = [follow_(L.at, j, 1.) for j in a]; P = np.array([r[0] for r in R]); N = np.array([r[1] for r in R]); N[:, 2] = 0; P = P - down * lift(P)[:, None]; fringe('frayleg' + 'LR'[k < 0], P * m, np.tile(down, (22, 1)) + .08 * N * m, N * m, 'leg')
            s.bare |= (M.b.parts['leg'] > .5) & (np.sign(M.P[:, 0]) == k) & (M.P[:, 2] > L.y1 - cut_ - A - .3 * g)
        if amount > .35 and L.y1 > knee + .15 * g and ripped != -side:                                # the other knee is worn through
            m = np.array([-side, 1, 1.]); P, N = follow_(L.at, rng.uniform(-.15, .35), float(L.t(knee - .05 * g))); q = [q for q in Q if q.rule == 'leg' and np.sign(q.V[:, 0].mean()) == -side]; fringe('frayknee', *hole(s, q, P * m, N * m, (.24 * g * amount, .13 * g * amount), rng, down), 'leg', .08)
    if 'skirt' in kinds and hasattr(s, 'skirt'):
        R = s.skirt; f = notches(rng, 7, (.24, .46)); A = .26 * amount * (R.y1 - R.y0); mid = R.T[-1, 2:].mean(); lift = lambda P: A * f(np.arctan2(P[:, 0], P[:, 1] - mid)) * step((P[:, 2] - R.y1 + 2.3 * A) / (2.3 * A))
        for q in Q:
            if q.rule == 'skirt' and not q.name.endswith('band') and 'sash' not in q.name: pull(q, down * lift(q.V)[:, None])
        if not any('fray' in q.name for q in Q): a = np.linspace(0, TAU, 36, endpoint=False) + rng.uniform(-.05, .05, 36); P, N = own_ring(R, a); fringe('frayskirt', P - down * lift(P)[:, None], np.tile(down, (36, 1)), N, 'skirt')
    for where, a0, t0, w, h in marks or []:                    # light tears at places the cut names: angle, share of the way down, half width and height in chest widths
        on = own.T if where == 'trunk' else s.skirt; P, N = follow_(on.at, a0, t0); q = [q for q in Q if q.rule == where and not q.host and 'sash' not in q.name]; kept = s.bare.copy(); rim = hole(s, q, P, N, (w * g, h * g), rng, down)
        if hasattr(own, 'edge') and any(o is not own for o in getattr(s, 'tops', None) or []): s.bare = kept          # behind the rips of a vest lies the shirt, not the skin
        if h > .1: fringe('frayhole', *rim, where, .05)     # threads would fill a mere slit
    s.now = line
    for name, V, F, rule in new:
        s.add(getattr(own, 'tag', '') + name, V, F, 'rag', rule)
        if own is not s: s.pieces[-1].layer = own


def ragged(s, own, amount, rng):
    """Lift of the torn trunk after the draw for the side."""
    T = own.T; f = notches(rng, 6); dressed = getattr(s, 'tops', None) or []
    vest = any(hasattr(o, 'edge') for o in dressed[:-1])
    scale = .16 if vest and hasattr(own, 'edge') else .02 if vest and own is dressed[-1] else .50
    # Both hems have to overlap the waistband even when the jacket lifts.
    if any(o.tag == 'jacket_' and not o.long for o in dressed):
        scale = min(scale, .20 if own is dressed[0] else .12)
    A = scale * s.M.wide * amount
    mid = T.at(np.array([0, np.pi]), np.ones(2))[:, 1].mean()
    turn = lambda P: np.arctan2(P[:, 0], P[:, 1] - mid)
    return lambda P: A * f(turn(P)) * step((P[:, 2] - T.y1 + 2.3 * A) / (2.3 * A))


def edge(s, own, amount, seed):
    """Allow room under the notches without folding the trousers into each sharp corner."""
    rng = np.random.default_rng(seed); rng.random()  # side, as in tear
    lift = ragged(s, own, amount, rng)
    mid = own.T.at(np.array([0, np.pi]), np.ones(2))[:, 1].mean()
    a = np.linspace(-np.pi, np.pi, 72, endpoint=False)
    h = lift(np.stack([np.sin(a), mid + np.cos(a), np.full(len(a), own.T.y1)], 1))
    # Spread each peak before averaging so the deepest notch still clears the seat.
    h = np.max([np.roll(h, k) for k in range(-5, 6)], 0)
    h = np.mean([np.roll(h, k) for k in range(-5, 6)], 0) + 6
    return lambda P: np.interp(np.arctan2(P[:, 0], P[:, 1] - mid), a, h, period=TAU)


def follow_(at, a, t):
    """point and outward normal of a surface at one place"""
    e = 1e-3; p, q, r = (np.asarray(at(np.array([x]), np.array([y])))[0] for x, y in ((a, t), (a + e, t), (a, t - e if t > .5 else t + e))); n = np.cross(q - p, (r - p) * (1 if t <= .5 else -1)); n /= np.linalg.norm(n); c = np.mean([np.asarray(at(np.array([x]), np.array([t])))[0] for x in np.linspace(0, TAU, 12, endpoint=False)], 0); return p, n if n @ (p - c) > 0 else -n


def own_ring(T, a): R = [follow_(T.at, k, 1.) for k in a]; N = np.array([r[1] for r in R]) * [1, 1, 0]; return np.array([r[0] for r in R]), N / np.linalg.norm(N, axis=1, keepdims=True)
