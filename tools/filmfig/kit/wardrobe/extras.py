"""Hats, bags, socks. Hats keep the units they were drawn in (head 69 wide, top at 27) and are fitted to the head that was measured."""
import json
from pathlib import Path
import numpy as np
from .. import cap as capkit, tables, wear as W, plump
from ..part import Moving
from ..shape import catmull
from . import pack, sweater as S
from .sweater import step, follow, TAU, FAR, IN
from .bridge import bridge

HERE = Path(__file__).parent; HEAD = dict(w=72.4, f=958.9, b=769.3, top=27.5)        # the head with its face that the hats were drawn on


def on_head(M):
    """drawing units -> this head"""
    v = M.P[M.b.verts('skull')]; w, f, b, top = np.abs(v[:, 0]).max(), v[:, 1].max(), v[:, 1].min(), v[:, 2].min(); k = w / HEAD['w']; kd = (f - b) / (HEAD['f'] - HEAD['b']); return lambda P: np.stack([P[:, 0] * k, (f + b) / 2 + (P[:, 1] - (HEAD['f'] + HEAD['b']) / 2) * kd, top + (P[:, 2] - HEAD['top']) * k], 1)


def dome(s, D, R, put):
    """knitted hat: ribbed dome and a turned-up cuff"""
    K = D['dome']; O = capkit.Dome({**K, 'puff': False}); film = s.film; m = D['ribs'] * 8 if film else 24; a = np.linspace(0, TAU, m, endpoint=False); th = np.linspace(.04, np.pi / 2, 70 if film else 9); rib = lambda t: 1.1 * np.cos(a * D['ribs']) * np.clip(np.sin(t) * 3, 0, 1) if film else 0 * a
    P = np.stack([O.at(a, t, rib(t) + 5 * np.exp(-((t - .9) / .4) ** 2) * (np.cos(a) < 0), False) for t in th]); V, F = plump.skin(P, O.C); V = np.vstack([V, P[0].mean(0)[None]]); uv = F.uv; F = [tuple(f) for f in F] + [(k, (k + 1) % m, len(V) - 1) for k in range(m)]; cap = F[-m:]; F = F if W.normals(V, F)[-1] @ O.U > 0 else F[:-m] + [f[::-1] for f in cap]; put('knit', *W.thicken(V, F, -1.6, 1.6), 'cloth')
    n = 120; b = np.linspace(0, TAU, n, endpoint=False); P = O.at(b, np.full(n, np.pi / 2), 2.4, False); N = O.at(b, np.full(n, np.pi / 2), 4.4, False) - P; c = D['cuff']; put('cuff', *plump.band(P, N / np.linalg.norm(N, axis=1, keepdims=True), -O.U, [(5, -2), (6, 2), (2, 4.6), (-c * .5, 4.8), (-c * .94, 3.6), (-c, 1.), (-c * .96, -1.6)], D['ribs'], 1.2), 'rib')


def reach(D, a):
    """how far the edge of a helmet lies below its dome, at angles round the head"""
    E = np.array(D['edge'], float); t = np.linspace(-np.pi, np.pi, 361)[:-1]; q = np.interp(np.degrees(np.abs(t)), E[:, 0], E[:, 1]); k = np.exp(-(np.arange(-24, 25) / 9.) ** 2); q = np.convolve(np.r_[q[-24:], q, q[:24]], k / k.sum(), 'valid'); return np.interp((a + np.pi) % TAU - np.pi, np.r_[t, np.pi], np.r_[q, q[0]])


def inside(M, D):
    """head under a helmet: what lies well above its edge is gone, ears too; what is left near the edge steps back behind the shell"""
    K = D['dome']; o, e = on_head(M)(np.zeros((1, 3)))[0], on_head(M)(np.ones((1, 3)))[0]; k = e - o; L = capkit.Dome(K).local((M.P - o) / k); up = L[:, 2] + reach(D, np.arctan2(L[:, 0], L[:, 1])); r = np.hypot(L[:, 0] / K['hw'], L[:, 1] / K['hd']); on = M.b.parts['head'] > .5
    return on & (up > 12), np.clip((r - .95) * K['hw'] * k[0], 0, 40) * step((up + 6) / 8) * on


def helmet(s, D, R, put):
    """hard hat of a soldier: smooth dome that goes on below its widest line, deep over ears and nape, short over the brow, with a rolled edge, a band and a chin strap.
    `edge`: how far it reaches below the dome, [angle from the front in degrees, units] over half the head; `flare`: how far the edge stands off"""
    K = D['dome']; O = capkit.Dome(K); film = s.film; m = 120 if film else 52; a = np.linspace(0, TAU, m, endpoint=False); low = reach(D, a); rim = np.pi / 2; n = O.at(a, rim, 1., False) - O.at(a, rim, 0., False)
    side = lambda k: O.at(a, rim, 0., False) - O.U * (low * k)[:, None] + n * (D['flare'] * k ** 2.2)[..., None] if np.ndim(k) else O.at(a, rim, 0., False) - np.outer(low * k, O.U) + n * D['flare'] * k ** 2.2
    P = np.stack([*(O.at(a, t, 0., False) for t in np.linspace(.04, rim, 40 if film else 9)), *(side(k) for k in np.linspace(0, 1, 18 if film else 5)[1:])]); V, F = plump.skin(P, O.C); V = np.vstack([V, P[0].mean(0)[None]]); cap = [(k, (k + 1) % m, len(V) - 1) for k in range(m)]; F = [tuple(f) for f in F]; G_ = F + cap; G_ = G_ if W.normals(V, G_)[-1] @ O.U > 0 else F + [f[::-1] for f in cap]
    t = D['thick']; put('shell', *W.thicken(V, G_, -t, t), 'shell'); put('edge', *W.tube(P[-1] - n * t * .4, t * .85, 8 if film else 5, True, up=n), 'edge')
    put('band', *W.ribbon(O.at(a, rim, t + .4, False), n, D['band'], 2.2, m, closed=True), 'band')
    for x in (1, -1):                                            # a bolt over each ear holds the strap
        e = np.linspace(0, TAU, 16 if film else 8, endpoint=False); i = int(np.argmin(np.abs((a - x * np.radians(96) + np.pi) % TAU - np.pi))); c = side(.45)[i]; o = n[i]; f = np.cross(O.U, o); f /= np.linalg.norm(f); w = lambda r, h: c + o * (t + h) + np.outer(np.cos(e) * r, f) + np.outer(np.sin(e) * r, O.U); L = np.vstack([w(5.4, -.6), w(5.4, 1.), w(3.8, 2.2), (c + o * (t + 2.4))[None]]); j = len(e); B = [(r * j + k, r * j + (k + 1) % j, (r + 1) * j + (k + 1) % j, (r + 1) * j + k) for r in range(2) for k in range(j)] + [(2 * j + k, 2 * j + (k + 1) % j, 3 * j) for k in range(j)]; put('bolt', L, B if (W.normals(L, B) @ o).sum() > 0 else [g[::-1] for g in B], 'metal')
    if D.get('strap'): chin(s, D, R((side(.7) - n * 6)[[int(np.argmin(np.abs((a - x * np.radians(96) + np.pi) % TAU - np.pi))) for x in (1, -1)]]), D['mats']['strap'])


def chin(s, D, ends, mat):
    """strap from one side of a helmet under the chin to the other, on the skin; it goes with the jaw"""
    M = s.M; g = max(M.wide / 85, 1.); on = M.b.parts['head'] > .5; S_ = W.Surface(M.P, [f for f in M.b.faces if all(on[list(f)])]); face = M.P[on]; mid = ends.mean(0); low = face[np.abs(face[:, 0]) < .12 * np.ptp(face[:, 0])]; chin_ = low[low[:, 1] > low[:, 1].max() - .45 * np.ptp(low[:, 1])]; bottom = chin_[:, 2].max(); y = np.interp(D['strap'][1], (0, 1), (mid[1], chin_[:, 1].max())); P, N = [], []
    room = lambda d: (1.6 + 2.6 * max(d[2], 0.)) * g             # more of it below: the finished chin is rounder than the coarse one measured here, the strap sank up to 4 mm into it
    for u in np.linspace(-1, 1, 33):                             # rays from outside towards the middle of the head, in a plane that leans forward to the chin
        b = u * np.pi / 2; d = np.array([np.sin(b), 0., np.cos(b)]); d[1] = 0.; o = np.array([0, mid[1] + (y - mid[1]) * np.cos(b), mid[2]]); h = S_.cast(o + d * 6 * np.ptp(face[:, 0]), -d)
        if h is not None and h[0][2] < bottom + .35 * (bottom - mid[2]): P.append(h[0] + h[1] * room(d)); N.append(h[1])
    P = np.vstack([ends[1][None], *[p[None] for p in P if abs(p[0]) < abs(ends[:, 0]).max() and p[2] > mid[2]], ends[0][None]]); N = np.vstack([[-1., 0, 0], *[k[None] for p, k in zip(P[1:-1], N[-len(P) + 1:-1] if len(N) > len(P) - 2 else N)], [1., 0, 0]])
    w = np.ones(3) / 3; [P.__setitem__((slice(1, -1), k), np.convolve(P[:, k], w, 'valid')) for k in range(3)]
    for i in range(1, len(P) - 1):                              # smooth, but never through a full cheek
        c = np.array([0, P[i, 1], mid[2]]); r = np.linalg.norm(P[i] - c); d = (P[i] - c) / r; h = S_.cast(c + d * 6 * np.ptp(face[:, 0]), -d); P[i] = c + d * max(r, 0 if h is None else np.linalg.norm(h[0] - c) + room(d))
    s.add('hat_strap', *W.ribbon(P, N, D['strap'][0] * g, 2. * g, 60 if s.film else 26), mat, '@head'); s.pieces[-1].jaw = True


def police(s, D, R, put):
    """peaked cap: band, wide flat crown that rises in front, piping, short visor, badge"""
    x, d, y = D['at']; c, z = np.cos(D['tilt']), np.sin(D['tilt']); X, Fw, U = np.array([1., 0, 0]), np.array([0, c, -z]), np.array([0, -z, -c]); C = np.array([x, d, y], float); (rw, rd), (cw, cd), h = D['rim'], D['crown'], D['tall']; m = 160 if s.film else 64; a = np.linspace(0, TAU, m, endpoint=False); a = a + .2 * np.sin(2 * a); f = .5 + .5 * np.cos(a)
    row = lambda w, q, up: C + np.outer(np.sin(a) * w, X) + np.outer(np.cos(a) * q, Fw) + np.outer(up if np.ndim(up) else np.full(m, up), U); hi = lambda k, flat=0.: h * ((.86 + .34 * f ** 1.5) * (1 - flat) + flat) * k
    rows = [row(rw - 2, rd - 2, -2), row(rw + 1, rd + 1, 0), row(rw + 1, rd + 1, 17), row(rw + 6, rd + 6, 17 + .12 * hi(1)), row((rw + cw) / 2 + 3, (rd + cd) / 2 + 3, 17 + .45 * hi(1)), row(cw, cd, 17 + .86 * hi(1)), row(cw + 1.6, cd + 1.6, 17 + .95 * hi(1)), row(cw - .6, cd - .6, 17 + 1.03 * hi(1)), row(cw * .80, cd * .80, 17 + hi(1, .25)), row(cw * .4, cd * .4, 17 + hi(1, .7)), row(4, 4, 17 + hi(1, 1.))]
    P = np.stack([catmull(np.array(rows)[:, k], np.linspace(0, 1, 90)) for k in range(m)], 1) if s.film else np.array(rows); V, F = plump.skin(P, C + U * 25); F.append(tuple(range(len(V) - m, len(V)))); G = W.Faces(F); put('crown', V, [tuple(q) for q in G], 'cloth'); n = np.stack([np.sin(a), np.cos(a) * c, -np.cos(a) * z], 1); put('band', *W.ribbon(row(rw + 1.6, rd + 1.6, 8.5), n, 17, 2.4, m, closed=True), 'band'); put('piping', *W.tube(row(cw + 1.8, cd + 1.8, 17 + .95 * hi(1)), 2.1, 8 if s.film else 5, True, up=n), 'band')
    q = np.linspace(-1.02, 1.02, 41 if s.film else 15); L = []
    for t in np.linspace(0, 1, 12 if s.film else 5): L.append(C + np.outer(np.sin(q) * (rw + 1 + 7 * t), X) + np.outer(np.cos(q) * (rd + 1) + 40 * t * np.cos(q * 1.5) ** .8, Fw) + np.outer(1 - 24 * t ** 1.2 * np.cos(q * 1.4) ** .7 + 5 * np.cos(q * 1.5) * np.sin(np.pi * t), U))
    L = np.array(L); k = L.shape[1]; F = [(i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j) for i in range(len(L) - 1) for j in range(k - 1)]; V = L.reshape(-1, 3); F = F if (W.normals(V, F) @ U).sum() > 0 else [g[::-1] for g in F]; put('visor', *W.thicken(V, F, -1.6, 1.6), 'visor')
    b = C + Fw * ((rd + cd) / 2 + 5.5) + U * (17 + .50 * h * 1.2); up = U + Fw * .42; up /= np.linalg.norm(up); no = np.cross(X, up); no = no if no @ Fw > 0 else -no; at = lambda a, r, o: b + no * o + np.outer(np.sin(a) * r, X) + np.outer(np.cos(a) * r * 1.12, up)
    def plate(rows, tip): n = len(rows[0]); V = np.vstack([*rows, [tip]]); k = len(rows) - 1; F = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(k) for j in range(n)] + [(k * n + j, k * n + (j + 1) % n, len(V) - 1) for j in range(n)]; return V, F if (W.normals(V, F) @ no).sum() > 0 else [g[::-1] for g in F]
    e = np.linspace(0, TAU, 36 if s.film else 16, endpoint=False); put('badge', *plate([at(e, r, o) for r, o in ((13., -4.), (13., 1.2), (12., 2.2), (10.6, 2.2), (10., 1.2))], b + no * 1.2), 'badge'); e = np.arange(10) * TAU / 10; star = np.where(np.arange(10) % 2, .46, 1.) * 9.4; put('badge', *plate([at(e, star, o) for o in (1., 2.2)], b + no * 4.6), 'badge')


def below(M, K):
    """how far forehead and nape step back so that they stay inside the dome of a hat"""
    k = (on_head(M)(np.array([[1., 0, 0]])) - on_head(M)(np.zeros((1, 3))))[0, 0]; o = on_head(M)(np.zeros((1, 3)))[0]; kd = (on_head(M)(np.array([[0, 1., 0]]))[0] - o)[1]; L = capkit.Dome(K).local((M.P - o) / [k, kd, k]); q = K.get('p', 1.9); r = ((np.hypot(L[:, 0] / K['hw'], L[:, 1] / K['hd'])) ** q + (np.maximum(L[:, 2], 0) / K['up']) ** q) ** (1 / q); return np.clip((r - .93) * K['hw'] * k, 0, 16) * step((L[:, 2] + 12) / 10) * (M.b.parts['head'] > .5)


def lining(D, film):
    """sweatband of a cap in front: from the top of the brim, a little in front of its root, up inside the crown. Seen from above it closes the slit between crown and brim"""
    O = capkit.Dome(D); a = np.linspace(-1.06, 1.06, 61 if film else 17) * D.get('brim_to', 1.12); rim = np.pi / 2; R = np.stack([O.at(a, np.full(len(a), rim - t), off, False) - O.U * low for t, off, low in ((0, 1.5, 6.), (0, -3., 3.), (.12, -5.5, 0), (.30, -5.5, 0))]); n, m = R.shape[:2]; V = R.reshape(-1, 3); F = [(i * m + j, i * m + j + 1, (i + 1) * m + j + 1, (i + 1) * m + j) for i in range(n - 1) for j in range(m - 1)]
    return V, F if (W.normals(V, F) @ O.F).sum() > 0 else [f[::-1] for f in F]


def hat(s, D):
    if 'gear' in D: from . import headgear; return headgear.wear(s, D)          # the newer ones have a file of their own
    R = on_head(s.M); m = D['mats']; z = R(np.array([[0, 850., D['hidden']]]))[0, 2]; s.hides.append((s.M.P[:, 2] < z) & (s.M.b.parts['head'] > .5))      # the crown of the head never comes through
    K = D.get('cap') or D.get('dome')
    if 'edge' in D: h, b = inside(s.M, D); s.hides.append(h); s.back.append(b)
    elif K: s.back.append(below(s.M, K))
    def put(name, V, F, part, sub=0): n, _, h = name.partition('@'); s.add('hat_' + n, R(np.asarray(V, float)), F, m[part], '@head', 'hat_' + h if h else None, sub)
    if 'cap' in D: [put(n, V, F, p, sub) for n, V, F, p, sub in capkit.build(D['cap'], s.film)]; put('inner', *lining(D['cap'], s.film), 'inner')
    elif 'edge' in D: helmet(s, D, R, put)
    elif 'dome' in D: dome(s, D, R, put)
    else: police(s, D, R, put)


# ---------------------------------------------------------------- bags
def outer(s): t = getattr(s, 'tops', None); return t[0].on['trunk'] if t else W.Surface(s.M.P, s.M.b.faces)


def whole(s, head=True, leaf=False):
    """everything that is worn on the trunk, trousers, skirt and belt too, seen from outside: with it a strap finds its way past the neck. `leaf`: the turned-down collar too"""
    V, F = [s.M.P], [tuple(f) for f in s.M.b.faces if max(s.M.b.parts['arm'][list(f)]) < .3 and (head or max(s.M.b.parts['head'][list(f)]) < .05)]; n = len(s.M.P)
    for q in s.pieces:
        if q.rule in ('trunk', 'skin', 'leg', 'skirt') + (('collar',) if leaf else ()) and not q.host and q.name != 'st': V.append(q.V); F += [tuple(i + n for i in f) for f in q.F]; n += len(q.V)
    return W.Surface(np.vstack(V), F)


def clear(S_, c, p, up=.8):
    """a point of a strap, seen from the middle c, at least `up` outside everything that is worn: smoothing pulls it into the cloth where a hem flares"""
    r = np.linalg.norm(p - c); d = (p - c) / r; h = S_.cast(c + d * FAR, -d); return p if h is None else c + d * max(r, (h[0] - c) @ d + up)


def span(P, c, n=6):
    """a strap lies across a step, as from a hem down to the skirt, instead of following it: seen from the middle c no point lies further in than between its neighbours"""
    d = P - c; r = np.linalg.norm(d, axis=1, keepdims=True); u = d / r
    for _ in range(n): r = np.maximum(r, .5 * (np.roll(r, 1, 0) + np.roll(r, -1, 0)))
    return c + u * r


def leaves(s):
    """the turned-down collars somebody wears, as one surface; None without one"""
    V, F, n = [], [], 0
    for q in s.pieces:
        if q.rule == 'collar' and not q.host and len(q.F): V.append(q.V); F += [tuple(i + n for i in f) for f in q.F]; n += len(q.V)
    return W.Surface(np.vstack(V), F) if V else None


def over_leaf(S_, K, c, P, N, width):
    """a strap lies on the leaf of a collar with both edges, not only with its middle: raised, seen from the middle c, where one of them would go in"""
    T = np.roll(P, -1, 0) - np.roll(P, 1, 0); B = np.cross(T / np.linalg.norm(T, axis=1, keepdims=True), N); up = np.zeros(len(P))
    for e in (-.5, -.25, .25, .5):
        for i, p in enumerate(P + B * e * width):
            if np.linalg.norm(K.near(p)[0] - p) < 14: up[i] = max(up[i], np.linalg.norm(clear(S_, c, p) - c) - np.linalg.norm(p - c))
    for _ in range(3): up = np.maximum(up, .5 * up + .25 * (np.roll(up, 1) + np.roll(up, -1)))
    d = P - c; return P + d / np.linalg.norm(d, axis=1, keepdims=True) * up[:, None]


def laid(s, piece, near, P):
    """a strap across the hip: on the trunk it goes with the shirt, on trousers with the leg below it, or a lifted thigh comes out through it"""
    from . import trousers; V = S.weights(s, piece, near, P); K = leaves(s)
    if K is not None:                                    # on the leaf of a collar it goes with the leaf, or the leaf comes out over it in motion
        k = 1 - S.step((np.array([np.linalg.norm(K.near(p)[0] - p) for p in P]) - 5) / 12); V = {j: V.get(j, 0) * (1 - k) + S.COLLAR.get(j, 0) * k for j in set(V) | set(S.COLLAR)}
    if not hasattr(s, 'legs') or hasattr(s, 'skirt'): return V
    k = S.step((P[:, 2] - s.legs.y0 + .04 / s.M.k) / (.06 / s.M.k)); T = trousers.leg(s, P, near); return {j: V.get(j, 0) * (1 - k) + T.get(j, 0) * k for j in set(V) | set(T)}


def bag(s, D):
    M = s.M; T = outer(s); g = M.wide; w, d, h = np.array(D['size']) * g; mat, trim, metal = D['mat'], D['trim'], D['metal']
    if 'at' in D:                                        # on the back
        y = float(M.z(S.height({'hem': 'hip'}, D['at']))); top = min(q[0][1] for q in (T.cast((x * g, -FAR, y + z * h), (0, 1, 0)) for x in (0, .35, -.35) for z in (-.7, 0, .7)) if q); c = np.array([0, top - d * .86, y])
        if 'panel' in D: return pack.carton(s, D, T, whole(s, False), c)          # stiff box
        if 'web' in D: return pack.backpack(s, D, T, whole(s, False), c)          # the one with pockets, buckles and a patch
        def belly(u, V): V = V.copy(); V[:, 0] *= 1 - .09 * np.clip(-u[:, 2], 0, 1) ** 2; V[:, 1] -= np.where(u[:, 1] < 0, .10 * d * (1 - u[:, 2] ** 2) * (1 - u[:, 0] ** 2), 0); V[:, 1] += .2 * d * np.clip(-u[:, 2], 0, 1) * (u[:, 1] < 0); return V
        V, F = W.rbox(c, (w, d, h), .42 * min(w, d), 5, belly); s.add('bag_body', V, F, mat, '@chest', sub=1); B = W.Surface(V, F); q = c + [0, -d * .92, h * .46]; V, F = W.rbox(q, (w * .78, d * .42, h * .34), .16 * w, 4); s.add('bag_pocket', V, F, mat, '@chest', sub=1); V, F = W.rbox(q - [0, .06 * d, h * .27], (w * .83, d * .46, h * .12), .09 * w, 3); s.add('bag_flap', V, F, trim, '@chest', sub=1); s.add('bag_buckle', *W.rbox(q + [0, -.52 * d, -h * .14], (.10 * w, .05 * w, .10 * w), .03 * w, 3), metal, '@chest', sub=1)
        for e in (-.30, .45):
            P, N = [], []
            for a in np.linspace(0, TAU, 72, endpoint=False):
                v = np.array([np.sin(a), 0, -np.cos(a)]); z = B.cast(np.array([0, c[1] + e * d, c[2]]) + v * 3 * h, -v); P.append(z[0] + z[1] * .3); N.append(z[1])
            s.add('bag_piping', *W.tube(np.array(P), .022 * g, 6, True, up=np.array(N)), trim, '@chest')
        s.add('bag_handle', *W.tube(catmull(np.array([(-.24 * w, c[1] + .4 * d, c[2] - h * .95), (-.22 * w, c[1] + .4 * d, c[2] - h * 1.12), (.22 * w, c[1] + .4 * d, c[2] - h * 1.12), (.24 * w, c[1] + .4 * d, c[2] - h * .95)]), 20), .045 * g, 8), trim, '@chest')
        x = .56 * g; Q = [];                             # straps lie on the clothes, over the shoulder and back under the arm
        y0 = c[2] - .72 * h; back = c[1] + .8 * d; front = [T.cast((x, FAR, y0 + z), IN) for z in np.linspace(.10, .95, 7) * g]; up = [T.cast((x, z, -9999. + 0), (0, 0, 1)) for z in np.linspace(back + .25 * g, front[0][0][1] - .2 * g, 6)]; side = [T.cast((FAR, z, y0 + 1.22 * g), (-1, 0, 0)) for z in (.42 * g, .12 * g)]
        Q = [(np.array([x * .9, back, y0 + .06 * g]), np.array([0, -.2, -1.]))] + [k for k in up if k] + [k for k in front if k] + [k for k in side if k] + [(np.array([.72 * w, back, c[2] + .74 * h]), np.array([1., .2, 0]))]; P = np.array([k[0] + k[1] * 2.4 for k in Q]); N = np.array([k[1] for k in Q])
        for m in (1, -1):
            V, F = W.ribbon(P * [m, 1, 1], N * [m, 1, 1], .25 * g, .055 * g, 60, width_prof=[(0, 1), (.6, 1), (.72, .6), (1, .5)]); s.add('bag_strap' + 'LR'[m < 0], V, F, mat, 'trunk'); C = catmull(P * [m, 1, 1], np.linspace(0, 1, 101)); i = 68; t = C[i + 2] - C[i - 2]; t /= np.linalg.norm(t); no = N[int(.68 * (len(N) - 1))] * [m, 1, 1]; no = no - (no @ t) * t; no /= np.linalg.norm(no); bb = np.cross(t, no); a = np.linspace(0, TAU, 28, endpoint=False); sq = lambda v: np.sign(v) * np.abs(v) ** .4; s.add('bag_slider', *W.tube(C[i] + no * .06 * g + bb * (sq(np.cos(a)) * .12 * g)[:, None] + t * (sq(np.sin(a)) * .09 * g)[:, None], .022 * g, 8, True, up=no), metal, 'trunk')
    else:                                                # over the shoulder, at his left hip, behind the hand that hangs there
        hip = float(M.z(.93)); top = float(M.z(1.42)); a = np.array([1.12 * g, 0, hip]) - np.array([-.80 * g, 0, top]); ax = np.array([a[2], 0, -a[0]]); mid = np.array([.28 * g, float(M.ring(1.2)[1] + M.ring(1.2)[2]) / 2, (hip + top) / 2 - .1 * g]); S_ = whole(s, False, leaf=True); K = leaves(s); P, N = bridge(*W.girdle(S_, mid, ax, (0, 1, 0), seg=72, inside=False), mid, ax); P = span(np.array([clear(S_, mid, p) for p in P]), mid); P = P if K is None else span(over_leaf(S_, K, mid, P, N, D['strap']), mid); i = int(np.argmax(P[:, 0] + P[:, 2] * .35)); s.add('bag_strap', *W.ribbon(P + N * 1.2, N, D['strap'], 2.6, 110, closed=True), trim, 'trunk'); s.pieces[-1].weigh = laid; c = P[i] + [d * .75, -.07 / M.k, h * .55]; B = W.rbox(c, (d, w, h), .30 * d, 4); s.add('bag_body', *B, mat, '@hip', sub=1); s.add('bag_flap', *W.rbox(c + [.12 * d, 0, -.38 * h], (d * 1.02, w * 1.05, h * .66), .30 * d, 4), mat, '@hip', sub=1); s.add('bag_tongue', *W.rbox(c + [1.12 * d, 0, .22 * h], (.10 * d, .16 * w, .30 * h), .08 * d, 3), trim, '@hip', sub=1); s.add('bag_buckle', *W.rbox(c + [1.24 * d, 0, .34 * h], (.07 * d, .11 * w, .10 * h), .05 * d, 3), metal, '@hip', sub=1)


# ---------------------------------------------------------------- socks
def stripes(s, D, y):
    """rings knitted in another colour: shares of the way from the top of the sock down to the ankle"""
    if not D.get('stripes') or not s.film: return        # the game model gets them painted
    for q in [q for q in s.pieces if q.rule == 'sock' and q.name.endswith(('sockL', 'sockR')) and q.mat == D['mat']]:
        t = np.array([(q.V[list(f), 2].mean() - y[0]) / (y[-1] - y[0]) for f in q.F]); on = np.any([(t > a) & (t < b) for a, b in D['stripes']], 0); split(s, q, on, q.name.replace('sock', 'stripe'), D['stripe_mat'])


def split(s, q, on, name, mat):
    """the faces `on` of a piece become a piece of their own, in place, so that they can have their own colour"""
    c = np.cumsum([0] + [len(f) for f in q.F]); uv = getattr(q.F, 'uv', None); out = []
    for hit in (~on, on):
        ids = np.flatnonzero(hit); use = sorted({v for i in ids for v in q.F[i]}); ix = {v: j for j, v in enumerate(use)}; H = W.Faces([tuple(ix[v] for v in q.F[i]) for i in ids]); H.keep = True
        if uv is not None and len(ids): H.uv = np.vstack([uv[c[i]:c[i + 1]] for i in ids])
        out.append((q.V[use], H))
    if len(out[0][1]) and len(out[1][1]): (q.V, q.F), (V, F) = out; s.add(name, V, F, mat, q.rule, host=q.name)


def socks(s, D):
    M = s.M; film = s.film; u = np.linspace(D['top'], .075, (90 if D.get('stripes') else 30) if film else 8 if D['top'] < .5 else 15); y, x0, x1, f, b = M.leg(u); th = M.thick * .8; m = 160 if film else 18; a = np.linspace(0, TAU, m, endpoint=False); r = (np.abs(np.sin(a)) ** 2.2 + np.abs(np.cos(a)) ** 2.2) ** (-1 / 2.2); rib = .45 * np.cos(a * 40) if film else 0 * a; k = np.linspace(0, 1, len(u)); e = 1. * np.exp(-(k / .09) ** 2) + .8 * np.exp(-((k - .62) / .05) ** 2) + .8 * np.exp(-((k - .78) / .05) ** 2)
    P = np.stack([np.stack([(p + q) / 2 + np.sin(a) * r * ((q - p) / 2 + th + g + rib), (v + w) / 2 + np.cos(a) * r * ((v - w) / 2 + th + g + rib), np.full(m, z)], 1) for z, p, q, v, w, g in zip(y, x0, x1, f, b, e)]); V, F = plump.skin(P); s.pair('sock', *plump.inside(V, F, th * .8), D['mat'], rule='sock'); stripes(s, D, y); k = M.J['shinL'][2]; s.hides.append((M.b.parts['leg'] > .5) & (M.P[:, 2] > y[0] + 8) & (M.P[:, 2] < y[-1]) & ((D['top'] < .5) | (np.abs(M.P[:, 2] - k) > .055 * (M.J['footL'][2] - M.J['legL'][2]))))          # a ring of skin stays at the knee, where the game takes the shin off
    side = lost(s)
    if side:
        sock_foot(s, D, side); slip = float(D.get('slip', 0))
        if slip:                                         # this shaft has slid down to the ankle
            for q in s.pieces:
                if q.name.endswith('sock' + 'LR'[side < 0]): z = q.V[:, 2]; j = np.clip((y[-1] - z) / (y[-1] - y[0]), 0, 1); c = np.array([side * (np.interp(z, y, x0) + np.interp(z, y, x1)) / 2, (np.interp(z, y, f) + np.interp(z, y, b)) / 2]).T; new = y[-1] - j * (y[-1] - y[0]) * (1 - .55 * slip); aim = np.array([side * (np.interp(new, y, x0) + np.interp(new, y, x1)) / 2, (np.interp(new, y, f) + np.interp(new, y, b)) / 2]).T; o = q.V[:, :2] - c; r = np.linalg.norm(o, axis=1, keepdims=True); roll = 3.4 * slip * np.clip(np.sin(j * 17 + .5 * np.sin(np.arctan2(o[:, 0], o[:, 1]) + 1)), -.3, 1) * np.sin(np.pi * np.clip(j * 1.05, 0, 1)) ** .5; q.V = np.column_stack([aim + o * (1 + (roll + 1.2 * slip)[:, None] / r), new])
            s.bare |= (M.b.parts['leg'] > .5) & (np.sign(M.P[:, 0]) == side) & (M.P[:, 2] < y[-1] - (1 - .55 * slip) * (y[-1] - y[0]) + 10) & (M.P[:, 2] > (s.legs.y1 - .3 * M.wide if hasattr(s, 'legs') else y[0]))          # and no further up than one can look into the trouser leg


def sock_foot(s, D, side):
    """the sock on a foot that lost its shoe. slip 0..1: a little empty cloth in front of the toes, which press through it, the shaft has slid down in folds. Heel and ball stay on the sole of the foot"""
    M = s.M; film = s.film; slip = float(D.get('slip', 0)); th = M.thick * .8; ank = float(M.leg(.10)[0]); q = M.P[(M.b.parts['leg'] > .5) & (M.P[:, 0] > 0) & (M.P[:, 2] > ank - 2)]; lo, hi = q[:, 1].min(), q[:, 1].max(); w = np.ptp(q[:, 0]); d = np.linspace(lo, hi, 26); near = [q[np.abs(q[:, 1] - t) < .055 * (hi - lo)] for t in d]
    x0, x1, top, sole = (np.convolve(np.pad([f(g) for g in near], 2, 'edge'), [.1, .22, .36, .22, .1], 'valid') for f in (lambda g: g[:, 0].min(), lambda g: g[:, 0].max(), lambda g: g[:, 2].min(), lambda g: g[:, 2].max())); sole = np.full(26, np.quantile(sole, .7)); drop = .008 / M.k; far = slip * .13 * w
    n, m = (120, 144) if film else (17, 26); t = np.linspace(0, 1, n) if film or not slip else np.r_[np.linspace(0, .80, 11), .86, .90, .935, .965, .988, 1]; a = np.linspace(0, TAU, m, endpoint=False); y = lo - th - 1.5 + t * (hi - lo + 2 * th + 3 + far); g = lambda v: np.interp(y, d, v); past = np.clip((y - (hi - .10 * (hi - lo))) / (far + .10 * (hi - lo)), 0, 1) if slip else 0 * y
    end = np.sqrt(np.clip(1 - (1 - np.clip((y - y[0]) / (.16 * (hi - lo)), 0, 1)) ** 2, 0, 1)); nose = np.clip(1 - (1 - np.clip((y[-1] - y) / (.30 * w), 0, 1)) ** 2.6, 0, 1) ** (1 / 2.6); wide = g(x1 - x0); full = (x1 - x0)[8:20].mean(); wide = np.where(y > d[14], np.maximum(wide, full * (.98 - .06 * past)), wide) / 2 + th + .6; mid = np.interp(y, d, (x0 + x1) / 2) - .03 * w * past ** 2
    tall = g(top); tall = np.where(y < d[12], np.minimum(tall, ank - 1), tall) - th - .6; low = g(sole) + th + drop * step((past - .3) / .7); tall = np.minimum(tall, low - (.40 - .08 * past) * w * step((y - d[11]) / (.75 * (hi - d[11]))))          # as high as toes to the very end
    k = np.maximum(end * nose, .03); h, c = (low - tall) / 2, (low + tall) / 2; sag = np.exp(-((y - hi) / (.10 * w)) ** 2) * slip; R = (np.abs(np.sin(a)) ** 2.3 + np.abs(np.cos(a)) ** 2.3) ** (-1 / 2.3); up = np.clip(np.cos(a), 0, 1); wr = plump.rolls([[.62, .05, 1.5, .012, 1., 2.], [.72, -.04, 1.8, .012, 2., 2.], [.80, .03, 1.6, .012, .4, 2.], [.875, -.05, 1.7, .014, 2.6, 2.]] if slip else [])
    P = np.stack([np.stack([mid[i] + np.sin(a) * R * wide[i] * k[i], np.full(m, y[i]), c[i] - np.cos(a) * R * h[i] * k[i] - up * (wr(a, np.full(m, t[i])) if slip else 0) * k[i] + up * 2.2 * sag[i]], 1) for i in range(n)]); across = np.sin(a) * R; toe = np.abs(np.cos(2.5 * np.pi * np.clip(across, -.999, .999))) ** .7; fore = np.clip((y - (hi - .30 * (hi - lo))) / (y[-1] - hi + .30 * (hi - lo)), 0, 1); P[:, :, 2] -= up * .055 * w * (toe - .5) * np.sin(np.pi * np.clip(fore, 0, 1) ** 1.3)[:, None]; P[:, :, 1] += w * (.07 * (toe - .5) * (4 * fore * (1 - fore))[:, None] - .13 * step((across + .5) / 1.5) * (fore ** 2)[:, None]); C = np.repeat(np.stack([mid, y, c], 1), m, 0); V, F = plump.skin(P, C); keep = getattr(F, 'keep', True); uv = F.uv; V = np.vstack([V, P[0].mean(0), P[-1].mean(0)]); o = n * m; cap = []
    for row, i in ((0, o), (n - 1, o + 1)):
        G = [(row * m + j, row * m + (j + 1) % m, i) for j in range(m)]; out = np.array([0, -1. if row == 0 else 1., 0]); G = G if (W.normals(V, G)[i] @ out) > 0 else [f[::-1] for f in G]; cap += G
    H = W.Faces([tuple(f) for f in F] + cap); H.uv = np.vstack([uv, np.zeros((3 * len(cap), 2))]); H.keep = keep; V = V * [side, 1, 1]
    if side < 0: H = turned(H)
    s.add('sockfoot' + 'LR'[side < 0], V, H, D['mat'], 'sock'); s.clad |= (M.b.parts['leg'] > .5) & (np.sign(M.P[:, 0]) == side) & (M.P[:, 2] > ank - 3); s.hides.append(s.clad.copy())


def turned(F):
    """faces the other way round, sheet pixels included"""
    c = np.cumsum([0] + [len(f) for f in F]); G = W.Faces([tuple(f)[::-1] for f in F]); G.uv = np.vstack([F.uv[c[i]:c[i + 1]][::-1] for i in range(len(F))]); G.keep = F.keep; return G


def lost(s): return next(({'left': 1, 'right': -1}[k[1]['lost']] for k in s.outfit if k[0] == 'shoes' and k[1].get('lost')), 0)


def glasses(s, D):
    """frame before the measured eyes, temples to the measured ears; half = share of half the distance between the eyes"""
    M = s.M; b = M.b; v = M.P[b.verts('socket')]; v = v[v[:, 0] > 0]; e = (v.min(0) + v.max(0)) / 2; x = e[0]; w, h = np.array(D['half']) * x * .86; q = M.P[b.verts('ear')]; q = q[q[:, 0] > 0]; ear = np.array([np.quantile(q[:, 0], .3), q[:, 1].mean(), q[:, 2].min() + .22 * np.ptp(q[:, 2])]); T = W.Surface(M.P, b.faces); r = D['r'] * x / 29.5; a = np.linspace(0, TAU, 48, endpoint=False); f = lambda t: np.sign(t) * np.abs(t) ** D['square']; X = x + w * f(np.cos(a)); Z = e[2] + h * f(np.sin(a))
    g = [T.cast((u, FAR, z), IN) for u, z in zip(X, Z)]; bow = .010 * 29.5 / x; d = max(k[0][1] + bow * u * u for k, u in zip(g, X) if k) + 1.2 * r; d = min(d, v[:, 1].max() + .75 * x); n = T.cast((0, FAR, e[2] - .1 * h), IN)[0]
    for k in (1, -1): s.add('glass', *W.tube(np.stack([k * X, d - bow * X ** 2, Z], 1), r, 8, True, up=(0, 1, 0)), D['mat'], '@head'); o = x + w; way = np.array([(k * o, d - bow * o * o, e[2] - .25 * h), (k * max(o + .2 * x, ear[0] * 1.0), d - bow * o * o - .6 * x, e[2] - .27 * h), (k * ear[0], ear[1] + .3 * x, ear[2]), (k * ear[0] * .985, ear[1] - .1 * x, ear[2] + .3 * x)]); s.add('glass', *W.tube(catmull(way, 20), r * .9, 8), D['mat'], '@head')
    s.add('glass', *W.tube(catmull(np.array([(-(x - w), d, e[2] - .1 * h), (0, max(d + .06 * x, n[1] + 1.6 * r), e[2] - .26 * h), (x - w, d, e[2] - .1 * h)]), 10), r, 8), D['mat'], '@head')


def past_cuff(s, D, q, a, h, ax):
    """a watch below a long sleeve moves on towards the hand until it lies free"""
    V = [p.V[p.V[:, 0] > 0] for p in s.pieces if p.rule == 'sleeve']; end = max(((v - a) @ ax).max() for v in V if len(v)) + .5 * D['width'] + 1. if V else 0.
    if end > np.linalg.norm(h - a) + 4.: raise SystemExit('watch: the sleeve covers the wrist. Leave the watch out, or give the sleeve a shorter cut')
    return a + ax * max((q - a) @ ax, end)


def watch(s, D):
    """strap round the wrist, case on the back of the hand's side"""
    M = s.M; a, h = M.J['armL'], M.J['handL']; q = a + (h - a) * (.5 + .5 * D['at']); ax = (h - a) / np.linalg.norm(h - a); q = past_cuff(s, D, q, a, h, ax); T = W.Surface(M.P, M.b.faces); P, N = W.girdle(T, q, ax, (0, 0, -1), seg=48); k = [D['side'], 1, 1]; put = lambda n, V, F, m, sub=0: s.add(n, *((V, F) if D['side'] > 0 else (V * k, W.Faces([tuple(f[::-1]) for f in F]))), D[m], 'wrist', sub=sub)
    put('watch_strap', *W.ribbon(P + N * .9, N, D['width'], 2., 60, closed=True), 'mat'); up = N[0]; c = P[0] + up * 1.6; u = np.cross(up, ax); e = np.linspace(0, TAU, 32, endpoint=False); f = lambda t: np.sign(t) * np.abs(t) ** .7; ring = lambda r, o: c + up * o + np.outer(f(np.cos(e)) * r, ax) + np.outer(f(np.sin(e)) * r, u)
    for n, rows, m in (('watch_case', [(6.6, -1.5), (7., 1.), (6.8, 2.6), (6., 3.2), (5.4, 2.7), (.2, 2.7)], 'metal'), ('watch_face', [(5.3, 2.2), (5.2, 2.95), (3., 3.15), (.2, 3.2)], 'face')): V, F = plump.skin(np.stack([ring(*r) for r in rows]), c); put(n, V, F, m)


def band(s, D):
    """soft band of cloth round one wrist, with or without a small watch on it"""
    M = s.M; m = D['side']; a, h = M.J['armL'], M.J['handL']; q = a + (h - a) * (.5 + .5 * D['at']); ax = (h - a) / np.linalg.norm(h - a); P, N = W.girdle(W.Surface(M.P, M.b.faces), q, ax, (0, 1, 0), seg=48); w, t = D['width'] / 2, D['thick']; k = [m, 1, 1]; name = 'band' + 'LR'[m < 0]
    put = lambda n, V, F, mat, sub=1: s.add(n, *((V, F) if m > 0 else (np.asarray(V) * k, W.Faces([tuple(f[::-1]) for f in F]))), mat, 'wrist', sub=sub)
    prof = [(-w * .97, .1 * t), (-w, .55 * t), (-w * .86, .92 * t), (-w * .43, t), (0, .92 * t), (w * .43, t), (w * .86, .92 * t), (w, .55 * t), (w * .97, .1 * t), (0, -.1 * t)]; put(name, *W.ribbon(P + N * .2, N, 2 * w, t, 60, closed=True, prof=prof), D['mat'])
    if D.get('metal'): S_ = W.Surface(*W.ribbon(P + N * .2, N, 2 * w, t, 60, closed=True, prof=prof)); i = int(np.argmax(N[:, 0] * .95 - N[:, 2] * .2)); o = P[i] + N[i] * t; put(name + '_case', *W.patch(S_, o, (.36 * D['width'], .41 * D['width']), 3, .7 * t, up=-ax, n=(8, 8)), D['metal']); put(name + '_face', *W.patch(S_, o, (.24 * D['width'], .29 * D['width']), 2, .82 * t, up=-ax, n=(6, 6)), D['face'])


def plaster(s, D):
    """sticking plaster on the skin of one leg: `side`, `at` = share of the way from hip to foot, `turn` = angle round the leg (0 front, + outwards), `half` in chest widths"""
    M = s.M; g = M.wide; m = D['side']; T = W.Surface(M.P, M.b.faces); a, k, f = M.J['legL'], M.J['shinL'], M.J['footL']; z = a[2] + (f[2] - a[2]) * D['at']; c = np.array([np.interp(z, [a[2], k[2], f[2]], [q[i] for q in (a, k, f)]) for i in (0, 1)] + [z]) * [m, 1, 1]; v = np.array([m * np.sin(D['turn']), np.cos(D['turn']), 0]); hit = T.cast(c + v * .9 * g, -v)
    if not hit: return
    w, h = np.array(D['half']) * g; q = W.patch(T, hit[0], (w, h), .30 * w, .13 * w, n=(10, 8), rot=D.get('rot', 0.)); s.add('plaster', *q, D['mat'], 'sock', sub=1); s.add('pad', *W.patch(W.Surface(*q), hit[0], (.53 * w, .54 * h), .1 * w, .055 * w, n=(6, 6), rot=D.get('rot', 0.)), D['pad'], 'sock', sub=1)


def nearest(s, P, near, part='leg', n=4):
    """weights of the nearest skin of one part of the body"""
    from mathutils.kdtree import KDTree
    on = np.flatnonzero(s.M.b.parts[part] > .5); kd = KDTree(len(on)); [kd.insert(s.M.P[i], int(i)) for i in on]; kd.balance(); out = np.zeros((len(P), len(near.names)))
    for i, p in enumerate(P): h = kd.find_n(p, n); w = np.array([1 / (d + .5) for _, _, d in h]); out[i] = (w / w.sum()) @ near.M[[v for _, v, _ in h]]
    return {k: out[:, i] for i, k in enumerate(near.names)}


def family(name, make, moving=lambda s: [], more=lambda s: {}):
    from types import SimpleNamespace as NS
    f = HERE / name
    def wear(s, cut, **over): from . import Layer; g = Layer(s); g.details = [cut]; make(g, {**tables.load(f)[cut], **over}); return g
    return NS(FILE=f, wear=wear, skin=lambda s, W_: W_, moving=moving, more=more)


from .lower import belt as _belt, tagged as _tag        # noqa: E402
specs, watches = family('glasses.json', glasses), family('watch.json', lambda s, D: band(s, D) if 'thick' in D else watch(s, D))
hats, bags, belts, sock = family('hat.json', hat), family('bag.json', bag, moving=lambda s: pack.moving(s) if hasattr(s, 'hung') else [], more=lambda s: pack.more(s) if hasattr(s, 'hung') else {}), family('belt.json', _belt, moving=_tag), family('socks.json', socks); plasters = family('plaster.json', plaster)
