"""A top without sleeves on the bare skin: straps over the shoulders, a round neckline in front and behind, armholes that show the whole arm.
The skin is hidden only where the cloth covers it for good; near the edges it stays, lies a little deeper (further in more, or it comes out behind the armpit when a strong arm swings), and cloth and skin move alike there, so shoulder and arm
are whole: they can be cut and wounded like any other. All edges are rows (share of the way down, half width in chest widths): `vee` in front, `nape` behind, `hole` at the arm, `back` at the arm behind."""
import numpy as np
from .. import garment as G, wear as W, plump
from . import sweater as S, tops
from .sweater import step, height


def lines(s, D, T):
    """fields over points, > 0 where the cloth is cut away: neckline, armholes"""
    M = s.M; g = M.wide; read = lambda rows: ([float(M.z(height(D, q))) for q, _ in rows], [w * g for _, w in rows]); (fy, fx), (by, bx), (hy, hx), (ry, rx) = (read(D[k]) for k in ('vee', 'nape', 'hole', 'back')); mid = float(M.J['armL'][1])
    def neck(P, more=0.):
        k = step((P[:, 1] - mid + .15 * g) / (.3 * g)); one = lambda y, x: np.minimum(np.interp(P[:, 2], y, x) - np.abs(P[:, 0]), (y[-1] - P[:, 2]) * .8); return one(by, bx) * (1 - k) + one(fy, fx) * k + more
    def arm(P): k = step((P[:, 1] - mid + .25 * g) / (.5 * g)); return np.minimum(np.abs(P[:, 0]) - np.interp(P[:, 2], ry, rx) * (1 - k) - np.interp(P[:, 2], hy, hx) * k, (hy[-1] - P[:, 2]) * .8)
    return neck, arm


def tank(s, D):
    M, film = s.M, s.film; g = M.wide; T = s.T = S.broad(M, {'over': .02, **D}, S.trunk_rows(M, D)); T.open = False; s.D = D; mat, trim = D['mat'], D.get('bind_mat', D['mat']); P, _, _ = plump.grid(T.at, 260 if film else 48, 240 if film else 36, film); V, F = plump.skin(P); s.whole = W.Surface(V, F); neck, arm = s.edges_ = lines(s, D, T); s.vee = neck
    V, F = G.trim(np.asarray(V), [tuple(f) for f in F], arm, neck, fair=6 if film else 2); old, V = V, laid(s, V, F); F = W.Faces(F); s.on['trunk'] = W.Surface(V, F); low = V[:, 2].max()
    for L in sorted(G.loops(F), key=len):
        if len(L) >= 8 and V[L][:, 2].min() < low - .5 * g: S.bind(s, V, F, apart(V, L, .012 * g if film else .07 * g), D.get('bind', 2.), trim)
    s.add('trunk', *W.thicken(V, F, -1.2, 1.4), mat); P, N = plump.ring(T.at, 1., n=120); N[:, 2] = 0; N /= np.linalg.norm(N, axis=1, keepdims=True); s.add('waist', *plump.band(P, N, (0, 0, 1), D.get('waist') or S.HEM), mat); s.seam(np.vstack([P, P[:1]]) + np.vstack([N, N[:1]]) * .9 - [0, 0, 7], np.vstack([N, N[:1]]), 'waist', D['thread'])
    d = inner(s, M.P); s.hides.append(S.hides(s, None) & (d > min(.36 * g, .05 / M.k)));          # 5 cm are enough: on a very broad man the skin went on down to the belly and showed below the hem
    s.back.append(np.maximum(np.linalg.norm(S.tucked(T, M.P, 5. + .05 * g) - M.P, axis=1), 3. + .08 * g * step((d - .03 * g) / (.16 * g)) * (1 - step((d - .42 * g) / (.15 * g)))) * step((d + .02 * g) / (.07 * g)) * (M.P[:, 2] < T.y1) * (M.b.parts['head'] < .5) * (M.b.parts['arm'] < .8))
    if D.get('elastic'):
        # The binding touches the shoulder. Inside the strap leave a
        # little compression for the blade when the shoulders roll.
        crown = 1 - step((M.P[:, 2] - M.J['armL'][2] + .23 * g) / (.30 * g))
        s.back[-1] *= 1 - crown * (.52 - .47 * step(d / (.08 * g)))
        # Ease the skin under the folded lip, including the outer half
        # of its width, without pulling the exposed arm in with it.
        # The front armhole rolls inwards as the arm crosses the chest.
        # Taper the pressure farther out here so the lip can roll with it.
        front = step((M.P[:, 1] - M.J['armL'][1]) / (.5 * g))
        reach = (.07 + .10 * front) * g
        edge = step((d + reach) / reach) * (1 - step(d / (.14 * g)))
        shoulder = 1 - step((M.P[:, 2] - M.J['armL'][2] - .35 * g) / (.24 * g))
        s.back[-1] += 2.4 * edge * shoulder * (M.b.parts['head'] < .5) * (M.b.parts['arm'] < .8)
    for q in s.pieces:
        if getattr(q, 'layer', None) is s and q.rule == 'trunk': q.weigh = weigh
    follows(T, old, V)
    s.holes = getattr(s, 'holes', None) or []          # no small hole by chance: it stands off a belly, one looks through it up to the skin at the armhole, and into the dark


def apart(V, L, least):
    """the points of an edge without those that nearly fall together: a binding would fold there"""
    out = [L[0]]
    for i in L[1:]:
        if np.linalg.norm(V[i] - V[out[-1]]) > least: out.append(i)
    return out[:-1] if len(out) > 8 and np.linalg.norm(V[out[-1]] - V[out[0]]) < least else out


def even(D, F, times):
    """values at the points of a cloth, each the mean of itself and its neighbours"""
    E = np.array(list({tuple(sorted((f[i], f[(i + 1) % len(f)]))) for f in F for i in range(len(f))})); c = np.ones(len(D)); np.add.at(c, E.ravel(), 1)
    for _ in range(times): q = D.copy(); np.add.at(q, E[:, 0], D[E[:, 1]]); np.add.at(q, E[:, 1], D[E[:, 0]]); D = q / c[:, None]
    return D


def laid(s, V, F):
    """skin that stands further out than the smooth trunk (shoulder blades, the root of the arm) lifts the cloth softly, a hand's width round it"""
    M = s.M; g = M.wide; cloth = W.Surface(V, F); N = W.normals(V, F); N = N if (N * (V - V.mean(0)))[:, :2].sum() > 0 else -N; d = inner(s, M.P); up = np.zeros(len(V)); r = .42 * g
    for i in np.flatnonzero((d > -.03 * g) & (d < .5 * g) & (M.b.parts['head'] < .5) & (M.b.parts['arm'] < .97)):
        h, n = cloth.near(M.P[i]); far = np.linalg.norm(V - h, axis=1); n = N[far.argmin()]; a = (M.P[i] - h) @ n + 2.2
        if 0 < a < .25 * g: up = np.maximum(up, a * (1 - step((far - .12 * g) / r)))
    lift = N * up[:, None] * 1.06; lift = even(lift, F, 40) if s.film else lift; V = V + lift; body = W.Surface(M.P, M.b.faces); y = float(M.J['armL'][2]); k = 1 - step((V[:, 2] - y + .10 * g) / (.30 * g))
    gap = 2.2
    if s.D.get('elastic'):
        gap = 1.25
        k = 1 - step((V[:, 2] - y + .04 * g) / (.42 * g))
    down = np.zeros((len(V), 3))
    for i in np.flatnonzero(k > 0):                      # and the straps lie on the shoulder, in front and behind too
        h, n = body.near(V[i]); a = (V[i] - h) @ n
        if a > gap: down[i] = (h - V[i]) * (1 - gap / a) * k[i]
    V = V + even(down, F, 4 if s.film else 1)
    k = (1 - step((V[:, 2] - y - 1.25 * g) / (.7 * g))) * (1 - step((V[:, 1] - float(M.J['armL'][1]) + .25 * g) / (.3 * g))) * step((inner(s, V) - .12 * g) / (.35 * g)); down = np.zeros((len(V), 3))
    for i in np.flatnonzero(k > 0):                      # it lies on the back down to the loins and falls free from there: a tear would show the skin past its edge if the cloth stood off
        h, n = body.near(V[i]); a = (V[i] - h) @ n
        if a > 6: down[i] = (h - V[i]) * (1 - 6 / a) * k[i]
    return V + even(down, F, 40 if s.film else 1)


def follows(T, old, new):
    """the plan of the trunk goes where the cloth went, so that tears sit on the cloth that is there"""
    k = np.linspace(0, len(old) - 1, min(len(old), 2500)).astype(int); A, D = old[k], (new - old)[k]; at = T.at
    def moved(*q):
        P = np.asarray(at(*q)); X = P.reshape(-1, 3); d = np.maximum(((X[:, None] - A[None]) ** 2).sum(2), 1.); j = np.argpartition(d, 24, axis=1)[:, :24]; w = 1 / np.take_along_axis(d, j, 1); return (X + np.einsum('ij,ijk->ik', w / w.sum(1, keepdims=True), D[j])).reshape(P.shape)
    T.at = moved


def inner(s, P):
    """how far inside the edges of neck and arm a point lies"""
    neck, arm = s.edges_; return -np.maximum(neck(P), arm(P))


def strap_weights(s, P, near):
    """Interpolate the bones of the skin triangle directly under each strap point."""
    M = s.M
    if not hasattr(s, 'strap_skin'):
        faces = W.tri(M.b.faces)
        s.strap_skin = W.Surface(M.P, faces[(M.b.parts['head'][faces] < .5).all(axis=1)])
    skin = s.strap_skin
    hits = [skin.t.find_nearest(tuple(p)) for p in P]
    ids = skin.F[[h[2] for h in hits]]
    a, b, c = M.P[ids].transpose(1, 0, 2)
    u, v, q = b - a, c - a, np.array([h[0] for h in hits]) - a
    normal = np.cross(u, v)
    normal /= np.maximum((normal * normal).sum(1, keepdims=True), 1e-16)
    x = (normal * np.cross(q, v)).sum(1)
    y = (normal * np.cross(u, q)).sum(1)
    return np.einsum('ij,ijk->ik', np.c_[1 - x - y, x, y], near.M[ids])


def weigh(s, piece, near, P):
    """in the middle like the trunk of any top; at the edges like the skin below, the shoulder included, so no gap opens there when an arm goes up"""
    V = S.weights(s, piece, near, P); s = piece.layer; M = s.M; g = M.wide
    if not hasattr(s, 'skin_tree'): s.on_skin = np.flatnonzero((M.b.parts['head'] < .5) & (M.P[:, 2] < M.J['handL'][2])); s.skin_tree = S.tree(M.P, s.on_skin)
    k = 1 - step((inner(s, P) - .06 * g) / (.34 * g)); out = np.zeros((len(P), len(near.names)))
    for i in np.flatnonzero(k > 0): H = s.skin_tree.find_n(P[i], 12); w = np.array([1 / (d + .04 * g) ** 2 for _, _, d in H]); out[i] = (w / w.sum()) @ near.M[[j for _, j, _ in H]]
    if s.D.get('elastic'):
        strap = 1 - step((P[:, 2] - M.J['armL'][2] - .12 * g) / (.38 * g))
        on = strap > 0
        if on.any():
            blend = strap[on, None]
            out[on] += blend * (strap_weights(s, P[on], near) - out[on])
            k = np.maximum(k, strap)
    return {j: V.get(j, 0) * (1 - k) + (out[:, near.names.index(j)] if j in near.names else 0) * k for j in set(V) | set(near.names)}


tops.PIECES['tank'] = tank
