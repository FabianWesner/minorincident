"""What the upper body wears besides the hoodie: T-shirt, shirt, cardigan, vests. The trunk and the sleeves are those of sweater.py with other
numbers (top.json, vest.json); here are neckband, collar, button strip, pockets, armholes, tapes, and the rules between layers: the inner
garment lies inside the outer one, sleeves under sleeves are left out, a tucked shirt goes into the waistband."""
from pathlib import Path
from types import SimpleNamespace as NS
import numpy as np
from .. import garment as G, wear as W, plump
from ..body import LAND
from ..shape import catmull, smooth_lerp
from . import rimmed, sweater as S
from .sweater import step, follow, on_trunk, tucked, height, TAU, FAR, IN


def neckband(s, D):
    # Wait until the shirt has been fitted under the other layers.
    s.band_spec = D


def fit_band(g, shirt, D):
    """Measure down each column of the fitted shirt. A radial offset is almost
    tangent to the shoulder, so turn the rib profile with the cloth instead."""
    rows, cols, _ = g.trunk_grid
    grid = shirt.V[:rows * cols].reshape(g.trunk_grid)
    P = grid[0]
    profile = D.get('profile') or [(5, -1), (4.6, .9), (0, 1.5), (-4.6, .8), (-6, -.6), (-4.5, -2.2), (3, -2.4)]
    width = max(z for z, _ in profile)
    length = np.linalg.norm(np.diff(grid, axis=0), axis=2).cumsum(0)
    i = np.minimum((length < width).sum(0), rows - 2)
    j = np.arange(cols)
    edge = grid[i + 1, j]
    delta = edge - grid[i, j]
    down = edge - P - delta * ((length[i, j] - width) / np.maximum(np.linalg.norm(delta, axis=1), 1e-6))[:, None]
    N = np.cross(down, np.roll(P, -1, 0) - np.roll(P, 1, 0))
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-6)
    ribs = S.ribs(P, D['pitch']) if 'pitch' in D else 0
    g.add('neck', *plump.band(P, N, down, profile, ribs, .4, seg=cols), D['mat'], 'collar')


def collar(s, D):
    """turned-down collar: line of the fold and outer edge, from the middle of the back to the front. With `leaf` it is an open one: the fold follows the edge of the
    V (share of the way down, angle, up), the leaf falls outwards from there (left, forward, down; chest widths) onto whatever the shirt is worn under"""
    S_ = s.on['trunk']
    if 'leaf' in D:
        g = s.M.wide; T = s.T; f = np.array(D['fold'], float); P, N = follow(T.at, f[:, 1], f[:, 0], 1.); N = N * [1, 1, 0]; P = P + N * f[:, 3:4] * g - [0, 0, 1.] * f[:, 2:3] * g; E = P + np.array(D['leaf'], float) * g; P[0, 0] = E[0, 0] = 0; soft = lambda A: (lambda C: [C.__setitem__(slice(1, -1), .5 * C[1:-1] + .25 * C[:-2] + .25 * C[2:]) for _ in range(6)] and C)(catmull(A, 22)); P, E = soft(P), soft(E); S_ = next((o.whole for o in (getattr(s, 'tops', None) or [])[::-1] if hasattr(o, 'whole')), S_)
    else: P, E = on_trunk(s.M, s.D, D['fold']), on_trunk(s.M, s.D, D['edge'])
    (V, F), (P, N, _) = G.collar(P, E, S_, D.get('stand', 12.), 65 if s.film else 23, 12 if s.film else 4, D.get('lift', 4.), D.get('off', 3.), D.get('thick', 2.4))
    if 'leaf' in D:                                      # nowhere closer to what lies below than the straps of a vest are thick
        n = len(P); V = np.asarray(V, float).copy(); half = len(V) // 2; H = [S_.near(p) for p in V[:half]]; up = np.array([max(D.get('off', 3.) - 1.5 - (p - h[0]) @ h[1], 0) if (p - h[0]) @ h[1] > -48 else 0 for p, h in zip(V[:half], H)]); up[:3 * n] = 0; N_ = np.array([h[1] for h in H]); up = up.reshape(-1, n)
        for _ in range(3): e = up.copy(); e[:, 1:-1] = .5 * up[:, 1:-1] + .25 * (up[:, :-2] + up[:, 2:]); up = np.maximum(up, e)
        V[:half] += N_ * up.reshape(-1, 1); V[half:] += N_ * up.reshape(-1, 1)
    elif any(hasattr(o, 'edge') for o in getattr(s, 'tops', None) or []): V = over_vest(s, np.asarray(V, float), len(P))
    s.add('collar', V, F, D['mat'], 'collar', sub=1 if s.film else 0); s.on['collar'] = W.Surface(V, F)
    if 'leaf' not in D: s.add('facing', *stand(s, np.asarray(V, float).reshape(-1, len(P), 3), D.get('deep')), D['mat'], 'collar' if any(hasattr(o_, 'edge') for o_ in getattr(s, 'tops', None) or []) else 'facing')          # under a vest its lower edge ends at the collar and stays with it
    if D.get('thread') and s.film: K = s.on['collar']; H = [K.near(p + n * 6) for p, n in zip(V.reshape(-1, 3)[14 * 65:15 * 65] * .3 + P * 0 + V[13 * 65:14 * 65] * .7, N)]; s.seam(np.array([h[0] for h in H]), np.array([h[1] for h in H]), 'collar', D['thread'], rule='collar')


def over_vest(s, V, n, air=3., most=16.):
    """the leaf of a collar lies on the neck of the vest and on its roll: with only the shirt below it, their corners look out of the white as dark flecks. V = the points of the collar, in rows of n, first its lower side"""
    half = len(V) // 2; U = V[:half]; m = half // n; F = [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(2, m - 1) for i in range(n - 1)]; N = W.normals(U, F); N = N * (1 if N[2 * n:, 2].sum() < 0 else -1); Z = [W.Surface(q.V, q.F) for q in s.pieces if q.name in ('vest_trunk', 'vest_binding')]; up = np.zeros((m, n))
    for i in range(3 * n, half):
        H = [h for h in (z.cast(U[i] + 30 * N[i], -N[i]) for z in Z) if h]; up[i // n, i % n] = max([air - (U[i] - h[0]) @ N[i] for h in H if abs((U[i] - h[0]) @ N[i]) < 30] + [0])
    up = np.minimum(up, most); e = max(1, round(n / 23)); low = np.min([np.roll(up, j, 1) for j in range(-e, e + 1)], 0); up = np.minimum(up, np.max([np.roll(low, j, 1) for j in range(-e, e + 1)], 0))          # where only the edge of the leaf crosses the roll it stays as it is, a lone point would stand up as a tongue
    for _ in range(4): e = up.copy(); e[3:, 1:-1] = .5 * up[3:, 1:-1] + .25 * (up[3:, :-2] + up[3:, 2:]); e[3:-1] = .5 * e[3:-1] + .25 * (e[2:-2] + e[4:]); up = np.maximum(up, e)
    L = N * up.reshape(-1, 1); return V + np.vstack([L, L])


def stand(s, C, deep=None):
    """strip from inside the edge of the shirt up to the highest line of its collar (C = rows of the collar's points): whoever looks up under the leaf sees cloth, not the neck.
    Edge and collar are paired by the way along them from front to front: the edge swings out to the shoulders, so the nearest point would jump there.
    deep = its lower edge lies that far below the shirt, measured where it lies: on a round back the shirt bends away from its own edge and the strip came out through it"""
    m = 72 if s.film else 32; q = np.linspace(0, 1, m); way = lambda A: (lambda l: l / l[-1])(np.r_[0, np.cumsum(np.linalg.norm(np.diff(A, axis=0), axis=1))]); run = lambda A: np.stack([np.interp(q, way(A), A[:, k]) for k in range(3)], 1)
    P = run(C[C[:, :, 2].argmin(0), np.arange(C.shape[1])]); ring, out = plump.ring(s.T.at, 0., n=240); low, lie = plump.ring(s.T.at, .06, n=240); low = low if deep is None else low - (deep - 3) * lie / np.linalg.norm(lie, axis=1, keepdims=True); o = np.roll(np.arange(240), -int(np.argmax(ring[:, 1] - np.abs(ring[:, 0])))); o = np.r_[o, o[0]]; o = o if ring[o[60], 0] * P[m // 4, 0] > 0 else o[::-1]
    E, U, L = (run(A[o]) for A in (ring, out, low)); U = U / np.linalg.norm(U, axis=1, keepdims=True); c = P.mean(0); N = (P - c) * [1, 1, 0]; N = N / np.linalg.norm(N, axis=1, keepdims=True); T = P - .8 * N + [0, 0, 1.5]; body = W.Surface(s.M.P, s.M.b.faces)
    if any(hasattr(o_, 'edge') for o_ in getattr(s, 'tops', None) or []): w = S.step((np.arctan2(np.abs(E[:, 0]), E[:, 1] - c[1]) - .65) / .45)[:, None]; E = E + (T - E) * .6 * w; L = L + (E - L) * .8 * w          # under a vest it ends below the collar at the sides and behind, or it comes out when the shoulders slump
    R = [L - 3 * U, E - 1.5 * U, .67 * E + .33 * T, .33 * E + .67 * T, T]

    def clear(p):
        h, n = body.near(p)[:2]; d = (p - h) @ n; return p + n * max(2 - d, 0) if abs(d) < 30 else p
    return S.facing([R[0], R[1], *(np.array([clear(p) for p in r]) for r in R[2:4]), T], N)


def front(s, x, y, on='trunk'): return s.on[on].cast((x, FAR, y), IN)


def placket(s, D):
    """button strip down the front with its buttons; on a shirt open at the neck it begins at the edge, never above it"""
    T = s.T; top = D.get('from', .03)
    if getattr(s, 'vee', None): d = np.linspace(0, .6, 241); P, _ = follow(T.at, 0 * d, d, 0.); top = max(top, float(d[max(np.flatnonzero(s.vee(P) > .4 * D['width']), default=0)]))
    t = np.linspace(top, D.get('to', 1.), 60); P, N = follow(T.at, 0 * t, t, .2); w = D['width']
    if not T.open: s.add('strip', *W.ribbon(P, N, w, D.get('thick', 1.6), 60), D['mat']); [s.seam(P[2:-2] + N[2:-2] * 1.7 + [k * w * .36, 0, 0], N[2:-2], 'strip', D['thread']) for k in (1, -1)]
    x = 0. if not T.open else None; g = S.gap(s.D) if T.open else None
    for q in np.linspace(*D['buttons'][:2], int(D['buttons'][2])):
        p, n = follow(T.at, np.array([0. if x == 0. else -g(q)]), np.array([q]), 1.8 if not T.open else s.D['edge'][1] - .4); s.add('button', *G.button(p[0], n[0], D.get('r', 3.6)), D['button'])


def badge(s, D):
    """a metal shield on the chest with a raised rim and a star; `at` as for a pocket, `half` in chest widths"""
    x, q = D['at']; w, h = np.array(D['half']) * s.M.wide; hit = front(s, x * s.M.wide, float(s.M.z(height(s.D, q))))
    if not hit: return
    shield = lambda k: lambda u, v: (u * w * k * (1 - .10 * max(v, 0) * (1 - abs(u))) * (1 - .55 * max(-v - .1, 0) ** 1.4), h * k * (v * .80 + .16 * (1 - abs(u)) * max(v, 0) - .24 * (1 - u * u) ** .5 * max(-v, 0)))
    for k, th, off, n in ((1., 2.4, 1.6, 16), (.78, 1.5, 3.4, 12)): V, F = W.patch(s.on['trunk'], hit[0], (w, h), 2, th, off, n=(n, n) if s.film else (5, 5), outline=shield(k), dome=1.2); F = F if (W.normals(V, F)[:len(V) // 2] @ hit[1]).sum() > 0 else [f[::-1] for f in F]; s.add('badge', V, F, D['mat'])
    q, n, r, u = s.on['trunk'].frame(hit[0]); e = np.arange(10) * TAU / 10; c = q + n * 6.4; k = .60 * w; P = np.array([c + (r * np.sin(a) + u * np.cos(a)) * (k if i % 2 == 0 else .45 * k) for i, a in enumerate(e)]); V = np.vstack([P - n * 1.5, P, [c + n * 1.8]]); F = [(i, (i + 1) % 10, 10 + (i + 1) % 10, 10 + i) for i in range(10)] + [(10 + i, 10 + (i + 1) % 10, 20) for i in range(10)]; F = F if W.normals(V, F)[20] @ n > 0 else [f[::-1] for f in F]; s.add('badge', V, F, D['mat'])


def stamp(s, D):
    """print on the chest: a soft blot of overlapping circles (angle, distance, radius), sized `half` in chest widths; `at` as for a pocket"""
    x, q = D['at']; hit = front(s, x * s.M.wide, float(s.M.z(height(s.D, q))))
    if not hit: return
    a = np.linspace(0, TAU, 72, endpoint=False); r = np.max([d * np.cos(a - g) + np.sqrt(np.maximum(k * k - (d * np.sin(a - g)) ** 2, 0)) * (np.abs(d * np.sin(a - g)) < k) for g, d, k in np.array(D['blot'])], 0); r = np.maximum(r, .5 * r.max()); r = r / r.max() * D['half'] * s.M.wide; s.add('print', *W.decal(s.on['trunk'], hit[0], np.stack([r * np.cos(a), r * np.sin(a)], 1), .4, 1.25, 5, n=90), D['mat'])


def flaps(s, D):
    """shoulder flaps: a buttoned strap on each shoulder. `from`, `to` = from the neck to the edge of the shoulder (chest widths from the middle), `width`, `thick`"""
    from .extras import whole
    S_ = whole(s); g = s.M.wide; d = float(s.M.J['armL'][1]) + D.get('forward', 0.) * g; H = [S_.cast((x * g, d, float(s.M.z(LAND['neck'] + .03))), (0, 0, 1)) for x in np.linspace(D['from'], D['to'], 12)]; H = [h for h in H if h]; P = np.array([h[0] + h[1] * .6 for h in H]); N = np.array([h[1] for h in H]); N[:, 1] *= .5; N /= np.linalg.norm(N, axis=1, keepdims=True); w = D['width'] * g
    s.pair('flap', *W.ribbon(P, N, w, D.get('thick', 3.), 40 if s.film else 14, width_prof=[(0, .45), (.10, .80), (.2, .92), (1, 1.)]), D['mat']); C, K = catmull(P, 60), catmull(N, 60); t = np.gradient(C, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True); b = np.cross(t, K)
    for m in (-1, 1): s.seam((C + b * m * w * .38 + K * D.get('thick', 3.))[14:-2], K[14:-2], 'flap', D['thread'], both=True)
    s.pair('flapbutton', *G.button(C[7] + K[7] * (D.get('thick', 3.) + .4), K[7], D.get('r', 3.4)), D['button'])


def pocket(s, D):
    """patch pocket: place (chest widths from the middle, share of the way down), half width and half height in chest widths"""
    x, q = D['at']; y = float(s.M.z(height(s.D, q))); w, h = np.array(D['half']) * s.M.wide
    for m in ((1, -1) if D.get('both') else (1,)):
        hit = front(s, m * x * s.M.wide, y)
        if not hit: continue
        out = (lambda u, v: (u * w, v * h + .22 * h * (1 - abs(u)) * max(v, 0))) if D.get('point') else None if s.film else (lambda u, v: (u * w, v * h)); out = out and rimmed(out, s.film); V, F = W.patch(s.on['trunk'], hit[0], (w, h), 4, D.get('thick', 2.), n=(20, 20) if s.film else (5, 5), outline=out, dome=1.); F = F if (W.normals(V, F)[:len(V) // 2] @ hit[1]).sum() > 0 else [f[::-1] for f in F]; s.add('pocket', V, F, D['mat']); K = W.Surface(V, F); c = hit[0]
        c = [K.cast((c[0] + u * w * .97, FAR, c[2] - h * .86), IN) for u in np.linspace(-1, 1, 14)]; c = [k for k in c if k]
        if D.get('flap'):                                  # a lid over the upper part, a little wider than the pouch, with a press stud
            f = D['flap']; F_ = W.patch(s.on['trunk'], front(s, m * x * s.M.wide, y - .52 * h)[0], (1.1 * w, .56 * h), 4, D.get('thick', 2.) + 3., n=(20, 12) if s.film else (5, 4), dome=1.); V, F = F_; F = F if (W.normals(V, F)[:len(V) // 2] @ hit[1]).sum() > 0 else [q[::-1] for q in F]; s.add('pocket', V, F, f['mat']); k = W.Surface(V, F).cast((hit[0][0], FAR, y - .14 * h), IN)
            if k: s.add('pocket_stud', *G.button(k[0], k[1], f.get('button', 3.)), f['button_mat'])
        elif D.get('rib_mat') and len(c) > 4: s.add('pocket', *W.ribbon(np.array([k[0] for k in c]), np.array([k[1] for k in c]), D.get('rib', 8.), 2.2, 14), D['rib_mat'])
        elif s.film and len(c) > 4:
            s.seam(np.array([k[0] for k in c]), np.array([k[1] for k in c]), 'pocket', D['thread']); L = [(-.9, -.95), (-.9, .72), (0, .72 + (.22 if D.get('point') else 0)), (.9, .72), (.9, -.95)]; L = np.vstack([np.linspace(a, b, 14)[:-1] for a, b in zip(np.array(L[:-1]), np.array(L[1:]))]); c = [K.cast((hit[0][0] + a * w, FAR, hit[0][2] + b * h), IN) for a, b in L]; c = [k for k in c if k]; s.seam(np.array([k[0] for k in c]), np.array([k[1] for k in c]), 'pocket', D['thread'])


def vest(s, D):
    """trunk without sleeves: armholes where the sleeve of any shirt comes out, V in front, bound edges"""
    M, film = s.M, s.film; g = M.wide; T = s.T = S.broad(M, {'over': .11, **D}, S.trunk_rows(M, D)); s.D = D; T.open = False; mat = D['mat']; neck = S.vee(D, M, T); A = M.J['armL']; top = S.shoulder(M)[:, 1].min(); low = A[2] + (M.arm(.0)[2][0] + D['armhole'][1] * g); xo = S.armhole(M, D)
    def arm(P): return np.minimum(np.abs(P[:, 0]) - np.minimum(s.edge(P[:, 2]), 2 * xo), (low - P[:, 2]) * .8)
    s.edge = lambda y: np.interp(y, [top, A[2] - .35 * g, A[2], low, low + 1], np.r_[np.array([1.06, .97, .88, .84]) * xo + D['armhole'][0] * g, 0])
    if 'hole' in D: y, x = (np.array(q, float) for q in zip(*D['hole'])); y = np.array([float(M.z(height(D, q))) for q in y]); low = y[-1]; s.edge = lambda q: np.interp(q, np.r_[y, low + 1], np.r_[x * g, 0])          # an armhole of its own shape: (share of the way down, half width in chest widths), it ends at the last row
    s.edge.low, s.edge.way = min(A[2], low - .1 * g), .8 * (low - min(A[2], low - .1 * g)); s.neck = neck; slit = (lambda P: np.full(len(P), -1.)) if 'slit' not in D else S.vee({**D, 'vee': [(D['slit'][0][0] - .001, -.05), *D['slit']]}, M, T)          # the front runs apart towards the hem
    mid = float(T.H.row(np.array([A[2]]))[0][2]); S.over_blade(M, T, lambda P: (1 - step((np.abs(P[:, 0]) - s.edge(P[:, 2]) - .05 * g) / (.15 * g))) * (1 - step((P[:, 1] - mid) / (.15 * g))), low); V, F = plump.skin(plump.grid(T.at, 260 if film else 48, 240 if film else 40, film)[0]); s.whole = W.Surface(V, F)
    cut = lambda V, F, fair: (lambda A, B: (A, W.Faces(B)))(*G.trim(np.asarray(V), [tuple(f) for f in F], arm, neck, *((slit,) if 'slit' in D else ()), fair=fair)); V, F = cut(V, F, D.get('fair', 6) if film else 2)
    holes = [L for L in G.loops(F) if len(L) >= 8 and np.abs(V[L][:, 0].mean()) > .3 * g]; fine = None if film else cut(*plump.skin(plump.grid(T.at, 144, 120, False)[0]), 2); V, F, lines = (V, F, [None] * len(holes)) if film else S.clean(V, F, holes, fine, s.whole); s.on['trunk'] = W.Surface(V, F)
    rolls = []
    for L in G.loops(F):
        if len(L) < 8: continue
        if np.abs(V[L][:, 0].mean()) > .3 * g:
            line = lines[min(range(len(holes)), key=lambda i: np.linalg.norm(V[holes[i]].mean(0) - V[L].mean(0)))]
            S.bind(s, V, F, L, D.get('bind', 2.4), D['bind_mat'], 24, line, D.get('one', False))
            rolls.append((s.pieces[-2], s.pieces[-1]))
        else:
            p = V[L]; n = W.normals(V, F)[L]; k = np.linspace(0, len(L), max(24, len(L) // (3 if film else 1)), endpoint=False).astype(int)
            s.add('binding', *S.vest_roll(s, p[k], n[k], D.get('bind', 2.4)), D['bind_mat'])
            rolls.append((s.pieces[-1], None))
    if not film:
        # All rolls are joined before weighing. Sample the trunk once per ring,
        # looking up the original vertices so a tight bend cannot swap rings.
        points = np.vstack([q.V for q, facing in rolls])
        kd = S.tree(points)
        centers = points.reshape(-1, 4, 3).mean(1)
        def bound(t, piece, near, P):
            return S.weights(t, piece, near, centers[[kd.find(x)[1] // 4 for x in P]])

        # _SEAM: two ring numbers and the share to take from them after the life rig.
        # The facing has twice as many steps. Sew its lip to the roll under the arm,
        # fading to the facing's own shoulder weights where the sleeve lifts it.
        for q, facing in rolls:
            ids = np.arange(len(q.V) // 4) + getattr(s.tailor, 'last_ring', 0) + 1
            s.tailor.last_ring = ids[-1]
            q.weigh = bound
            q.seam = np.zeros_like(q.V)
            q.seam[:, 0] = np.repeat(ids, 4)
            if facing:
                facing.seam = np.zeros_like(facing.V)
                lip = facing.seam[:2 * len(ids)]
                lip[:, 0] = np.repeat(ids, 2)
                lip[:, 1] = np.roll(lip[:, 0], -1)
                lip[:, 2] = step((facing.V[:len(lip), 2] - s.edge.low) / s.edge.way)
    s.add('trunk', *W.thicken(V, F, -1.2, 1.4), mat); s.hides.append(S.hides(s, None) & (neck(M.P, .12 * g) <= 0))


def as_trunk(s):
    """weights for what lies on the cloth of the trunk: those of the trunk at the nearest place. With weights of their own the tapes of a stiff vest and the vest itself went through each other on a giant whose arms reach forward"""
    trunk = next(q for q in s.pieces if q.name.split('_')[-1] == 'trunk' and getattr(q, 'layer', s) is s); on = s.on['trunk']
    return lambda t, piece, near, P: S.weights(t, trunk, near, np.array([on.near(p)[0] for p in P]))


def tapes(s, D):
    """reflecting tapes: rings at shares of the way down, and one up each side in front and behind, `up` units off the vest"""
    for q in D['rings']: a = np.linspace(0, TAU, 90, endpoint=False); P, N = follow(s.T.at, a, np.full(90, q), 1.6); P = P + N * (1.4 if D.get('braces') else 0); s.add('tape', *G.tape(s.on['trunk'], P, N, D['width'], 1.1, 6, D.get('up', 1.7) + 1.1 if D.get('braces') else .9, True), D['mat'])
    for front_, top, back in D.get('braces', ()):         # from the ring in front over the shoulder to the ring behind, x in chest widths
        S_, g = s.on['trunk'], s.M.wide; y = float(follow(s.T.at, np.zeros(1), np.array([D['rings'][0]]))[0][0, 2]); d = float(s.M.J['armL'][1]); up = s.T.y0 + .3 * g; Q = [S_.cast((x * g, k * FAR, z), (0, -k, 0)) for k, a, b, r in ((1, front_, top, 1), (-1, top, back, 0)) for q in np.linspace(0, 1, 6) for x, z in [(a + (b - a) * q, (y + (up - y) * q) if r else up + (y - up) * q)]]; Q = Q[:6] + [S_.cast((top * g, d + k * .3 * g, -3 * FAR), (0, 0, 1)) for k in (1, 0, -1)] + Q[6:]; P, N = G.on(S_, [q[0] for q in Q if q], 1.6, 60); P, N = P[1:-1], N[1:-1]
        for m in (1, -1): s.add('tape', *G.tape(S_, P * [m, 1, 1], N * [m, 1, 1], D['width'], 1.1, 6, D.get('up', 1.7) + (-1.4 if back < 0 and m > 0 else 0)), D['mat'])          # `back` below 0: they cross behind, one over the other
    if s.D.get('one'):
        for q in s.pieces:
            if q.name.split('_')[-1] == 'tape': q.weigh = as_trunk(s)


def seams(s, D):
    """yoke in front and behind and the middle of the back: a raised seam with a row of stitches on both sides (film model only, relief in the game)"""
    if not s.film: return
    S_, g, M = s.on['trunk'], s.M.wide, s.M; z = lambda q: float(M.z(height(s.D, q))); top = min(z(D['yoke']), s.edge.low + s.edge.way); e = .97 * float(s.edge(top))
    lines = [([(q * e, -FAR, top) for q in np.linspace(-1, 1, 15)], 1), ([(0, -FAR, q) for q in np.linspace(top + 2, z(.97), 24)], 1)] + [([(k * q * e, FAR, z(D['front'])) for q in np.linspace(.60, 1., 8)], -1) for k in (1, -1)]
    for L, d in lines:
        H = [h for h in (S_.cast(p, (0, d, 0)) for p in L) if h]
        if len(H) < 4 or np.linalg.norm(np.diff([h[0] for h in H], axis=0), axis=1).sum() < 12: continue      # no room for it on this body
        P, N = G.on(S_, [h[0] for h in H], 1.4, 60); T = np.gradient(P, axis=0); B = np.cross(T, N); B /= np.linalg.norm(B, axis=1, keepdims=True); s.add('seam', *W.tube(P, 1.2, 8, up=N, flat=.7), D['mat'], host='trunk')
        for k in (1, -1): s.seam(P + B * 4.2 * k + N * .3, N, 'trunk', D['thread'])
    for L in G.loops(S_.F):                              # and one along every bound edge
        if len(L) < 40: continue
        P, N = G.edge(S_.V, S_.F, [len(q) for q in sorted(G.loops(S_.F), key=len)[::-1]].index(len(L)), 7.); H = [S_.near(p) for p in P]; s.seam(np.array([h[0] + h[1] * 1.7 for h in H]), np.array([h[1] for h in H]), 'trunk', D['thread'])


def zipper(s, D):
    if 'tape' in D: return coarse_zip(s, D)
    t = np.linspace(D['from'], 1., 80); P, N = follow(s.T.at, 0 * t, t, 1.4); d = np.pad(P[:, 1], 8, 'edge'); d = np.convolve(d, np.ones(17) / 17, 'valid'); P[:, 1] = d + (P[:, 1] - d).max() * .6; N = np.gradient(P, axis=0); N = np.stack([0 * t, N[:, 2], -N[:, 1]], 1); N /= np.linalg.norm(N, axis=1, keepdims=True); s.add('zip', *W.ribbon(P, N, 5.5, 1.6, 80), D['mat']); s.add('zip', *W.rbox(P[2] + N[2] * 2.4 + [0, 0, 6], (2.4, 1.2, 6.), 1.1, 4), D['mat'])


def coarse_zip(s, D):
    """a heavy zip that is closed `from` .. `to`: cloth band on both sides, teeth, slider with a ring to pull it. Above and below, the rows of teeth run on along the edges of the opening"""
    f, e = s.M.wide / 85, D.get('tape'); z = lambda q: float(s.M.z(height(s.D, q))); a, b = z(D['from']), z(D['to']); mid = lambda y, x=0.: s.whole.cast((x, FAR, y), IN)          # the uncut vest: in the opening there is no cloth to lie on
    for x in (-2.1 * f, 2.1 * f): H = [mid(y, x) for y in np.linspace(a, b, 12)]; s.add('zipband', *G.tape(s.whole, np.array([h[0] for h in H]), np.array([h[1] for h in H]), 4.3 * f, 1.1 * f, 2, 1.6 * f), e)
    H = [mid(y) for y in np.linspace(a - 2 * f, b + 3 * f, 26 if s.film else 9)]; P = np.array([h[0] + h[1] * 3.2 * f for h in H]); N = np.array([h[1] for h in H]); s.add('zip', *W.tube(P, 1.35 * f, 6, up=N, flat=.6), D['mat'])
    for k in (1, -1):
        rows = [(q, w) for q, w in s.D.get('slit', ()) if q < 1.]; y = np.linspace(b, z(.985), 14)
        if rows: H = [mid(q, k * (float(np.interp(q, [z(c) for c, _ in s.D['slit']], [w * s.M.wide for _, w in s.D['slit']])) + 1.2 * f)) for q in y]; s.add('zip', *W.tube(np.array([h[0] + h[1] * 2.4 * f for h in H]), 1.2 * f, 6), D['mat'])
        v = np.array(s.D['vee'], float); y = np.linspace(a - .42 * s.M.wide, a, 16); H = [mid(q, k * (float(np.interp(q, [z(c) for c in v[:, 0]], v[:, 1] * s.M.wide)) + 1.2 * f)) for q in y]; s.add('zip', *W.tube(np.array([h[0] + h[1] * 2.4 * f for h in H]), 1.3 * f, 6), D['mat'])
    if s.film: [s.add('teeth', *W.rbox(p + [1.25 * f * (1 if i % 2 else -1), .3 * f, 0], (2. * f, 1. * f, .56 * f), .4 * f, 2), D['mat'], host='zip') for i, p in enumerate(P)]
    p, n = mid(a); n = np.array([0, .97, -.24]); s.add('slider', *W.rbox(p + n * 4.7 * f, (4.4 * f, 2.4 * f, 5.9 * f), 1.6 * f, 3), D['mat']); s.add('slider', *W.rbox(p + n * 8.2 * f + [0, 0, 4 * f], (1.4 * f, 1.1 * f, 3.9 * f), .8 * f, 3), D['mat'])
    c = np.linspace(0, TAU, 20 if s.film else 10, endpoint=False); s.add('slider', *W.tube(p + n * 8.2 * f + np.stack([np.cos(c) * 3.2, 0 * c, 14 + np.sign(np.sin(c)) * np.abs(np.sin(c)) ** .6 * 7.8], 1) * f, 1.35 * f, 8 if s.film else 5, True, up=(0, 1, 0)), D['mat'])


PIECES = dict(neckband=neckband, collar=collar, placket=placket, pocket=pocket, pockets=pocket, badge=badge, stamp=stamp, flaps=flaps, vest=vest, tapes=tapes, seams=seams, zipper=zipper)


# ---------------------------------------------------------------- layers
def belted(s, P, fill=None, band=15.):
    """a tucked shirt goes into the waistband: above it the cloth bags out to the waistband, or that stands round the waist like the rim of a bowl; below it lies inside the trousers. fill = the shirt itself, so that all its layers move by the same amount"""
    from . import lower
    L = lower.waist(s); a = np.linspace(-np.pi, np.pi, 181); R, _ = L.rim(0.); m = (R[:, 1].max() + R[:, 1].min()) / 2; f = np.arctan2(R[:, 0], R[:, 1] - m); o = np.argsort(f); r = np.interp(a, f[o], np.hypot(R[:, 0], R[:, 1] - m)[o], period=TAU); q = np.arctan2(P[:, 0], P[:, 1] - m); lim = np.interp(q, a, r) - 2.4 - 6 * step((P[:, 2] - L.y0 + 2) / 8); h = np.hypot(P[:, 0], P[:, 1] - m); k = step((P[:, 2] - (L.y0 - band)) / (band - 4)); h0 = h
    g = s.M.wide; F = fill[np.abs(fill[:, 2] - L.y0 + .2 * g) < .07 * g] if fill is not None else ()
    if len(F):          # a shirt that ends above the waistband has nothing to bag out
        b = np.arange(-np.pi, np.pi, TAU / 36); u = np.angle(np.exp(1j * (np.arctan2(F[:, 0], F[:, 1] - m)[:, None] - b))); e = np.where(np.abs(u) < TAU / 36, np.hypot(F[:, 0], F[:, 1] - m)[:, None], 0).max(0); d = np.where(e > 0, np.maximum(np.interp(b, a, r) - e, 0), 0); d = np.minimum(d, .14 * g); h = h + np.interp(q, b, d, period=TAU) * step((P[:, 2] - L.y0 + .85 * g) / (.65 * g))
    w = np.where(h > lim, (lim / np.maximum(h, 1e-6) - 1) * k + 1, 1) * h / np.maximum(h0, 1e-6); return np.stack([P[:, 0] * w, m + (P[:, 1] - m) * w, np.minimum(P[:, 2], L.y0 + 9 + .05 * (P[:, 2] - L.y0))], 1)


def show_only(q, o):
    """of a trunk below a garment with sleeves or a whole vest stays what its openings can show: the rest would only come through at the shoulders"""
    g = o.M.wide; neck = float(o.T.H.row(np.array([o.T.y0]))[0, 0]) + (.2 if len(q.F) > 4000 else .32) * g * (.5 if hasattr(o, 'edge') else 1); deep = 11 if hasattr(o, 'edge') else 22          # at the top only beside the neck: a slumped shoulder else shows the shirt
    P = q.V; t = np.clip(o.T.t(P[:, 2]), 0, 1); a = np.abs(np.arctan2(P[:, 0], P[:, 1] - o.T.H.row(np.clip(P[:, 2], o.T.y0, o.T.y1))[..., 2])); on = (a < (S.gap(o.D)(t) + o.D.get('show', .40 if len(q.F) > 4000 else .75) if o.T.open else 0)) | (P[:, 2] < o.T.y0 + deep) & (np.abs(P[:, 0]) < neck)
    if hasattr(o, 'edge'):
        g = o.M.wide; far = 1.6 * (o.D.get('inner', 4.5) - 4.5) + (.14 * g if len(q.F) < 4000 and 'inner' in o.D else 0); rim = .22 * g + far          # rim of the shirt that stays beside the armhole
        if 'rim' in o.D: k = S.step((P[:, 2] - o.edge.low - .6 * o.edge.way) / (.4 * o.edge.way)); rim = o.D['rim'] * g * (1 - k) + rim * k          # narrower at the upper half of the armhole: a shoulder that slumps pushed it out in front. Its lower half keeps its rim, or a gap opens there
        on |= (o.neck(P, .30 * g + far) > 0) | (np.abs(P[:, 0]) > o.edge(P[:, 2]) - rim) & (P[:, 2] < o.edge.low + o.edge.way + .30 * g) & (P[:, 2] > o.edge.low - .15 * g) | (P[:, 2] > np.min(o.T.y1) - .25 * g)      # also round its armholes and at its hem
    for where, a0, t0, w, h in getattr(o, 'holes', None) or []:          # and behind the holes the garment names
        if where == 'trunk': on |= np.linalg.norm(P - follow(o.T.at, np.array([a0]), np.array([t0]), 1.)[0][0], axis=1) < (2. * max(w, h) + .25) * g
    keep = [i for i, f in enumerate(q.F) if on[list(f)].all()]; uv = getattr(q.F, 'uv', None); G = W.Faces([tuple(q.F[i]) for i in keep])
    if uv is not None: c = np.cumsum([0] + [len(f) for f in q.F]); G.uv = np.vstack([uv[c[i]:c[i + 1]] for i in keep]) if keep else uv[:0]
    G.keep = getattr(q.F, 'keep', False); use = sorted({v for f in G for v in f}); ix = {v: i for i, v in enumerate(use)}
    for i, f in enumerate(G): G[i] = tuple(ix[v] for v in f)
    q.V = q.V[use]; q.F = G


def below(q, o, more=0.):
    """the sleeve lies under the vest up to its edge and rises only behind it, whatever its folds do: so the edge of the armhole is one clean line all round"""
    g = o.M.wide; low = o.edge.low + o.edge.way / .8; on = np.flatnonzero(q.V[:, 2] < low - .05 * g)
    if not len(on): return
    P = q.V[on]; H = [o.whole.near(p) for p in P]; p, n = (np.array([h[k] for h in H]).reshape(-1, 3) for k in (0, 1)); d = ((P - p) * n).sum(1); past = np.array([np.linalg.norm(o.on['trunk'].near(v)[0] - v) for v in p]); w = S.step((np.hypot(past, .5 * np.maximum(d, 0)) - .09 * g) / (.2 * g))
    most = -(1.6 * o.D.get('inner', 4.5) + more) * (1 - w) + np.maximum(d, 0) * w; fade = 1 - S.step((P[:, 2] - low + .3 * g) / (.25 * g)); q.V[on] = P + n * (np.minimum(most - d, 0) * fade)[:, None]


def sink(q, o):
    """below the middle of a vest the shirt lies deeper than along its edges: a vest spans a bent chest in straight pieces, and the shirt would come out between them"""
    S_, g = o.on['trunk'], o.M.wide; kd = S.tree(np.vstack([S_.V[L] for L in G.loops(S_.F)])); p = [o.whole.near(v)[0] for v in q.V]; on = np.array([np.linalg.norm(S_.near(v)[0] - v) < .02 * g for v in p]); d = np.array([kd.find(v)[2] for v in p]); w = step(d / (.12 * g)) * step((o.edge(q.V[:, 2]) - np.abs(q.V[:, 0]) - .05 * g) / (.2 * g)) * on; q.V = q.V + (S.tucked(o.T, q.V, o.D.get('inner', 4.5) + .05 * g) - q.V) * w[:, None]          # not beside or below the armhole: there the cloth goes with the arm, and a step in it is pulled out like rubber


def within(q, o, deep):
    """on top of the shoulder, where a cardigan lies almost flat, "nearer to the middle" is not below it: there the points of the shirt go straight in through its cloth, beside the opening not at all"""
    t = np.clip(o.T.t(q.V[:, 2]), 0, 1); c = np.abs(np.arctan2(q.V[:, 0], q.V[:, 1] - o.T.H.row(np.clip(q.V[:, 2], o.T.y0, o.T.y1))[..., 2])); w = step((c - S.gap(o.D)(t) + .25) / .25); on = np.flatnonzero((w > 0) & (q.V[:, 2] < o.T.y0 + .5 * o.M.wide))
    if not len(on): return
    p, n = (np.array(x) for x in zip(*(o.whole.near(v)[:2] for v in q.V[on]))); d = ((q.V[on] - p) * n).sum(1); near = np.linalg.norm(q.V[on] - p, axis=1) < .5 * o.M.wide; q.V[on] += n * (np.minimum(-deep - d, 0) * w[on] * near)[:, None]


def settle_layers(s, g, n):
    """g was sewn last and lies under everything sewn before it"""
    mine = s.pieces[n:]; outer = getattr(s, 'tops', None) or []; tuck = g.D.get('tuck') and (hasattr(s, 'legs') or hasattr(s, 'skirt'))
    fill = max((q for q in mine if q.name.endswith('trunk') and not q.host), key=lambda q: len(q.V), default=None) if tuck and not any(hasattr(o, 'edge') for o in outer) else None; fill = None if fill is None else fill.V.copy()          # under a vest it stays flat
    for q in mine:
        if q.rule in ('trunk', 'skin'):
            for o in outer: q.V = S.nest(o.T, g.T, q.V, o.D.get('inner', 4.5))
            for o in outer:
                if q.rule == 'trunk' and o.D.get('sleeve') and o.T.open and 'show' not in o.D: within(q, o, o.D.get('inner', 4.5))
            if q.rule == 'skin': q.lay = q.V.copy()          # its weights come from the skin it was cut from, however deep it is pressed
            for o in outer:
                if hasattr(o, 'edge'): sink(q, o); below(q, o, 1.) if q.rule == 'skin' else None          # the lining goes down with the sleeve over it
            if q.rule == 'skin' and hasattr(q, 'ids'): B = np.zeros(len(s.M.P)); B[q.ids] = np.linalg.norm(q.V - q.lay, axis=1); s.back.append(np.minimum(B, .12 * s.M.wide))          # and the skin steps back with its lining
            if tuck: q.V = belted(s, q.V, fill)
        if q.rule == 'sleeve':                           # the root of the sleeve comes out from under a vest, steeply: two surfaces that part at a flat angle cross in steps in the game model
            for o in outer:
                if hasattr(o, 'edge'): x = np.abs(q.V[:, 0]) - o.edge(q.V[:, 2]); q.V = q.V + (S.tucked(o.T, q.V, 1.15 * o.D.get('inner', 4.5)) - q.V) * ((1 - S.step((x + .02 * s.M.wide) / (.17 * s.M.wide)) ** .5) * (1 - S.step((q.V[:, 2] - o.edge.low) / o.edge.way)))[:, None]; below(q, o)
    if 'neckband' in g.details:
        fit_band(g, next(q for q in mine if q.name == g.tag + 'trunk'), g.band_spec)
        mine = s.pieces[n:]
    for o in outer:
        if not o.D.get('sleeve') and (not hasattr(o, 'edge') or getattr(o, 'rag', 0)): continue       # through a torn vest one sees the shirt
        for q in mine:
            if q.name.endswith('trunk') and not q.host: show_only(q, o)
            elif o.D.get('sleeve') and 'waist' in (q.name.split('_')[-1], (q.host or '').split('_')[-1]) and q.V[:, 2].max() < o.T.y1 + 24: show_only(q, o)          # and the hem of a shorter shirt
    if outer: s.pieces[n:] = mine = [q for q in mine if len(q.F) and 'flap' not in (q.name.split('_')[-1][:4], (q.host or '').split('_')[-1][:4])]          # no shoulder straps through what lies over them
    if any(o.D.get('sleeve') for o in outer): s.pieces[n:] = [q for q in mine if q.rule not in ('sleeve', 'skin')]
    s.tops = outer + [g]; g.outer = outer
    if not tuck and (not hasattr(s, 'T') or g.T.y1 > s.T.y1): s.T = g.T


def family(file, tag):
    f = Path(__file__).with_name(file); return NS(FILE=f, wear=lambda s, cut, **k: S.wear(s, cut, f, tag, **k), skin=S.skin, moving=S.moving)


top = family('top.json', 'top_'); vest_ = family('vest.json', 'vest_')
