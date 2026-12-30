"""Jeans, slacks, cargo trousers, shorts: two legs that share a seat, waistband with loops, fly, pockets, seams, folds.
Numbers: trousers.json. rows = (height on the base man, inner gap, outer gap, front gap, back gap); gaps from the skin in chest widths
on top of the thickness of the cloth. `hem` = landmark where the leg ends; a shorter leg squeezes only what lies below the crotch."""
import json
import numpy as np
from pathlib import Path
from .. import garment as G, tables, wear as W, plump
from ..body import LAND
from ..shape import catmull, smooth_lerp
from . import rimmed
from .sweater import step, follow, flat, field, tucked, FAR, IN, TAU

FILE = Path(__file__).with_suffix('.json')


CORNER = TAU / 10    # a column of both grids (20 and 160 round the leg), else the seam between the halves becomes a channel; where on the leg the front and back wall of the seat end: at its inner edge, else that edge slides across the thigh below the crotch as a crease


class Legs:
    """left leg with its half of the seat. a = 0 front, pi/2 outer side, pi back, 3pi/2 inner side; t = 0 waist, 1 hem"""

    def __init__(self, M, D, over=None):
        self.over = over
        R = np.array(D['rows'], float); c, hem = LAND['crotch'], LAND.get(D.get('hem'), D.get('hem', R[-1, 0])); u = np.where(R[:, 0] < c, c + (R[:, 0] - c) * (c - hem) / (c - R[-1, 0]), R[:, 0]); g = M.wide * D.get('ease', 1.); th = M.thick; out = []; self.M = M
        for v, (_, i, o, f, b) in zip(u, R):
            if v > c - .012: w, ff, bb = M.ring(v); out.append([float(M.z(v)), 0, w + th + o * g, ff + th + f * g, bb - th - b * g])
            else: y, x0, x1, ff, bb = M.leg(v); w = (x1 - x0); out.append([y, max(x0 - th - i * g, .018 * M.wide), x1 + th + o * g, ff + th + f * g, bb - th - b * g])
        T = np.array(out); self.c = float(M.leg(c - .02)[0]) + D.get('drop', .06) * M.wide; self.p, self.q = D.get('round', 2.3), 2.5; self.T = T; self.y0, self.y1 = T[0, 0], T[-1, 0]; self.f = plump.rolls(D.get('folds', ())); self.hem = D.get('break', 0.); self.crease = D.get('crease', 0.); self.rise = D.get('inner_rise', 0.); self.groove = D.get('groove', 1.6); self.blend = D.get('blend', .21) * M.wide; self.back = D.get('back_drop', .24) * M.wide
        P = M.P[(M.b.parts['arm'] < .3) & (M.b.parts['leg'] + M.b.parts['torso'] > .5)]; P = np.abs(P * [1, 0, 0]) + P * [0, 1, 1]          # the round of seat and belly lies inside the cloth
        for r in T:
            if r[0] > self.c: continue
            s = P[np.abs(P[:, 2] - r[0]) < .10 * M.wide]; m, h = (r[3] + r[4]) / 2, (r[3] - r[4]) / 2; k = (np.max((s[:, 0] / (r[2] - th)) ** self.q + (np.abs(s[:, 1] - m) / (h - th)) ** self.q)) ** (1 / self.q) if len(s) else 1; k = max(k, 1); r[2] *= k; r[3:] = m + h * k, m - h * k

        if D.get('fall'):                                # cloth hangs from the thigh in one line; the knee may touch it but never bulges it
            low = np.flatnonzero(T[:, 0] > self.c); need = np.array([float(M.leg(u[i])[2]) + th + .05 * g for i in low]); T[low[0], 2] = max(need[0], (T[low[0] - 1, 2] + T[low[0], 2]) / 2); a, z = T[low[0]], T[low[-1]]; y = T[low, 0] - a[0]; rise = max((need[1:] - a[2]) / y[1:]); end = np.clip(a[2] + rise * y[-1], z[2], z[2] + .18 * g); T[low, 2] = np.maximum(need, a[2] + (end - a[2]) * y / y[-1])
        i, j = 1, int(np.flatnonzero(T[:, 0] > self.c)[0]); T[i:j, 2] = np.maximum(T[i:j, 2], np.interp(T[i:j, 0], T[[i, j], 0], T[[i, j], 2]))          # from the hip to the thigh in one slope, no step at the crotch

    def t(self, y): return (y - self.y0) / (self.y1 - self.y0)

    def at(self, a, t, off=0.):
        a = np.asarray(a, float); y = self.y0 + (self.y1 - self.y0) * t; x0, x1, df, db = smooth_lerp(y, self.T[:, 0], self.T[:, 1:]).T; ca, sa = np.cos(a), np.sin(a); p = self.p + 3.6 * np.where(sa < 0, 1 - step((y - self.c - self.back) / (3.4 * self.blend)), 0) * np.clip(-sa * 4, 0, 1); r = (np.abs(ca) ** p + np.abs(sa) ** p) ** (-1 / p); m = (df + db) / 2      # near the crotch the inner side is square, so both halves make one wall
        leg = np.stack([(x0 + x1) / 2 + sa * r * (x1 - x0) / 2, m + ca * r * (df - db) / 2], -1)
        z = (a + np.pi / 2) % TAU - np.pi / 2; out = (z >= -CORNER) & (z <= np.pi + CORNER); b = np.where(out, (z + CORNER) * np.pi / (np.pi + 2 * CORNER), 0); cb, sb = np.cos(b), np.sin(b); rb = (np.abs(cb) ** self.q + np.abs(sb) ** self.q) ** (-1 / self.q); seat = np.stack([sb * rb * x1, m + cb * rb * (df - db) / 2], -1); s = np.clip((a % TAU - np.pi - CORNER) / (np.pi - 2 * CORNER), 0, 1); inner = np.stack([0 * s, db + (df - db) * s], -1); seat = np.where(out[..., None], seat, inner)
        c = self.c + self.back * step((.35 - ca) / 1.1); k = step((y - c + self.blend) / (2 * self.blend))[..., None]; Q = seat * (1 - k) + leg * k; c = np.stack([(x0 + x1) / 2, m], -1); n = Q - c; n = n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
        h = self.f(a, t) * np.clip((Q[..., 0] - .5) / 12, 0, 1) + (off if self.over is None else 0) + self.crease * step((t - .22) / .2) * np.exp(-(np.minimum(np.abs(plump.ang(a, 0)), np.abs(plump.ang(a, np.pi))) / .09) ** 2)
        Q = Q + n * h[..., None]; Q[..., 1] -= np.sign(Q[..., 1] - m) * self.groove * np.where(ca < 0, .45, 1) * np.exp(-(Q[..., 0] / 2.2) ** 2) * (1 - k[..., 0]) * (np.abs(ca) > .6); Q[..., 0] = np.maximum(Q[..., 0], 0); Q = np.concatenate([Q, (y + self.hem * -ca * step((t - .8) / .2) - self.rise * np.clip(-(sa + ca) / 1.4, 0, 1) * step((t - .6) / .4))[..., None]], -1); return Q if self.over is None else self.under(self.over, Q) + np.concatenate([n * off, 0 * n[..., :1]], -1)

    def under(self, T, P, band=24):
        """pressed below the top that hangs over it, down to the lower edge of its waistband; the further up, the deeper: a top spans a bent belly in straight pieces"""
        k = 1 - step((P[..., 2] - T.y1 - band) / 60); q = P.reshape(-1, 3); y1 = T.y1 - T.torn(q) if hasattr(T, 'torn') else T.y1          # a torn hem ends higher, and what its notches show must not be sunk into the body
        Q = tucked(T, q, (5.6 if T.open else 2.6) + (6 + .05 * self.M.wide) * step((y1 + 4 - q[:, 2]) / 8) + (0 if T.open else np.clip(y1 - q[:, 2] - 3, 0, .34 * self.M.wide))).reshape(P.shape); return P + (Q - P) * k[..., None]

    def rim(self, t, off=0., n=60):
        """closed line round both halves of the seat, with its normals"""
        P, N = follow(self.at, np.linspace(-CORNER, np.pi + CORNER, n), np.full(n, float(t)), off); P[[0, -1], 0] = 0; N[[0, -1], 0] = 0; N[:, 2] = 0; N /= np.linalg.norm(N, axis=1, keepdims=True); return np.vstack([P, P[-2:0:-1] * [-1, 1, 1]]), np.vstack([N, N[-2:0:-1] * [-1, 1, 1]])


HEM = [(-12, -1), (-11.4, 1.1), (-6, 1.9), (0, 2.5), (2.8, 1.9), (3.6, 0), (2.4, -2.2), (-9, -3.)]      # turned hem, full and round: it reaches below the end of the leg, so that no raw edge looks out under it


def parted(V, F, P, open_=None):
    """the walls of both halves lie on each other in the middle and nobody sees them: they get corners of their own, else front and back are shaded round towards the seam and look like two halves of a seat"""
    n, m = P.shape[:2]; mid = np.zeros(len(V), bool); mid[:n * m] = P[..., 0].reshape(-1) < .02; new = {}; k = len(V)
    if open_ is not None:                                # between thighs that touch, the walls just below the crotch only come through the front of it in a crouch: above the height open_ they go, both faces of the cloth
        t = np.r_[mid[:n * m], mid[:n * m], np.zeros(max(k - 2 * n * m, 0), bool)][:k]; stay = [not (t[list(f)].all() and V[list(f), 2].max() < open_) for f in F]; loops = np.repeat(stay, [len(f) for f in F]); G = W.Faces([f for f, on in zip(F, stay) if on]); G.uv = F.uv[loops]; G.keep = getattr(F, 'keep', False)
        used = np.unique([v for f in G for v in f]); at = np.full(k, -1); at[used] = np.arange(len(used)); V, mid, k = V[used], mid[used], len(used); G[:] = [tuple(int(at[v]) for v in f) for f in G]; F = G
    for i, f in enumerate(F):
        if mid[list(f)].all():
            for v in f: new.setdefault(v, k + len(new))
            F[i] = tuple(new[v] for v in f)
    if not new: return V, F
    W_ = V[list(new)]; V = V.copy(); V[np.unique([v for f in F for v in f if v < k and mid[v]]), 0] = -1.          # front and back reach a little over the middle: each half is thinned out alone, edge to edge a slit would open
    return np.vstack([V, W_]), F


def trousers(s, D):
    M, film = s.M, s.film; s.bold = D.get('stitch', 1.); L = s.legs = Legs(M, D, getattr(s, 'T', None)); s.legD = D; mat, th = D['mat'], D['thread']; knee = M.J['shinL'][2]; P, _, _ = plump.grid(L.at, 160 if film else 20, 300 if film else 28, film, joint=(float(L.t(knee)), .11, 1.6) if knee < L.y1 else None); V, F = plump.skin(P)
    # A cropped trouser on thick thighs has the same overlapping inner
    # walls as shorts. Leave the seat open inside, above the crotch.
    thigh = knee - M.J['legL'][2]
    _, inner, outer, _, _ = M.leg(LAND['thigh'])
    L.cropped = L.y1 < knee + .5 * (M.J['footL'][2] - knee) and outer - inner > .8 * thigh
    s.pair('leg', *parted(*plump.inside(V, F, max(M.thick, 2.2)), P, L.c + .16 * M.wide if D.get('thigh') or L.cropped else None), mat, rule='leg'); S = s.on['leg'] = W.Surface(V, F)
    s.hides.append(under(s, L)); p = M.b.parts; short = L.y1 < M.J['footL'][2] - .15 * (M.J['footL'][2] - M.J['legL'][2]); s.back.append(np.maximum(3.2, inward(M, L)) * (p['leg'] + p['torso'] > .5) * (p['arm'] < .3) * step((M.P[:, 2] - L.y0 + 16) / 14) * (1 - step((M.P[:, 2] - L.y1 + 22) / 14) if short else 1)); tuck_shoes(s)          # a bare calf below short trousers keeps its full shape
    P, N = L.rim(0.); tall = D['band']; s.add('band', *plump.band(P, N, (0, 0, 1), [(-1, -3), (-2, .6), (-.6, 2.4), (tall * .5, 2.7), (tall - .8, 2.4), (tall, .8), (tall, -2)]), mat, 'leg')
    hem = D.get('cuff')
    P, N = plump.ring(L.at, 1., n=72 if film else 110); s.pair('hem', *plump.band(P, N, (0, 0, 1), hem or HEM, ribs(P, D['hem_pitch']) if 'hem_pitch' in D else 0, 1.), D.get('rib_mat', mat), rule='leg')
    first = len(s.pieces); _sew(s, D, L, S)
    if getattr(s, 'skirt', None):                        # a robe or skirt hangs over them
        from . import lower
        for q in s.pieces:
            if q.rule == 'leg': q.V = lower.inside(s.skirt, q.V, (.014 + .03 * (1 - step(((q.V[:, 2] - s.skirt.y0) / (s.skirt.y1 - s.skirt.y0) - .3) / .4))) / M.k)          # deeper round the hips: there a skirt spans a bent body in straight pieces
        if any(k == 'skirt' for k, _ in s.outfit): s.pieces = [q for q in s.pieces if q.name != 'band' and q.host != 'band']
    if L.over is not None and not L.over.open:                               # what a pullover hides is left out, what looks out at its hem is pressed below it
        for q in s.pieces[first:]: q.V = q.V + (L.under(L.over, q.V) - q.V) * (1 - step((q.V[:, 2:] - L.over.y1 + 1) / 5))      # what looks out already lies on pressed cloth
        s.pieces[first:] = [q for q in s.pieces[first:] if q.V[:, 2].max() > L.over.y1 + 12]; s.pieces = [q for q in s.pieces if q.name != 'band' or L.y0 + tall > L.over.y1]


def _sew(s, D, L, S):
    M, film, mat, th, tall = s.M, s.film, D['mat'], D['thread'], D['band']
    if not film: return details(s, D, L, S)
    t = np.linspace(L.t(L.y0 + tall), .97, 260)
    for e in D.get('side_seam', ()): s.seam(*follow(L.at, np.pi / 2 + e, t), 'leg', th, True, rule='leg')
    if D.get('side_seam'): s.pair('ridge', *W.tube(follow(L.at, np.full(len(t), np.pi / 2), t, .2)[0], .9, 8, up=(0, 1, 0)), mat, host='leg', rule='leg')
    if 'hem_pitch' not in D: P, N = plump.ring(L.at, 1., n=120); q = CORNER if L.y1 - 13.5 < L.c + .3 * M.wide else np.pi / 2; P, N = follow(L.at, np.linspace(-q, np.pi + q, 150), np.full(150, float(L.t(L.y1 - 13.5)))); s.seam(P, N, 'leg', th, True, rule='leg')          # turned-up shorts: no seam between the legs
    for z in (3.2, tall - 2.6): P, N = L.rim(0., 2.6, 130); s.seam(P + [0, 0, z], N, 'band', th, rule='leg')
    details(s, D, L, S)


def ribs(P, pitch): return int(round(np.linalg.norm(P - np.roll(P, 1, 0), axis=1).sum() / pitch))


def cast(S, x, y, front=True): return S.cast((x, FAR if front else -FAR, y), IN if front else (0, 1, 0))


def side(S, y, d): return S.cast((FAR, d, y), (-1, 0, 0))


def lay(s, S, pts, front=True, both=True, host='leg'):
    c = [h for h in (cast(S, x, y, front) for x, y in pts) if h]
    if len(c) > 3: s.seam(np.array([h[0] for h in c]), np.array([h[1] for h in c]), host if both else host + 'L', s.legD['thread'], both, rule='leg')


def dense(pts, n=16): p = np.array(pts, float); return np.vstack([np.linspace(a, b, n)[:-1] for a, b in zip(p[:-1], p[1:])] + [p[-1:]])


def sew(s, S, V, F, n, name, mat, inset=(2.6,), outline=None, front=True):
    """a patch with its seams; turned so that it looks outward"""
    F = F if (W.normals(V, F)[:len(V) // 2] @ np.asarray(n)).sum() > 0 else [f[::-1] for f in F]; s.pair(name, V, F, mat, rule='leg'); return W.Surface(V, F)


def details(s, D, L, S):
    """what tells jeans from slacks: loops, button, fly, pocket openings, back pockets, side pockets with flap. In shares of the seat"""
    M = s.M; film = s.film; mat, th = D['mat'], D['thread']; tall = D['band']; y0 = L.y0; half = float(L.T[0, 2]); drop = L.c - y0; wide = lambda y: float(np.interp(y, L.T[:, 0], L.T[:, 2])); put = lambda V, F, m, n, **k: s.add(n, V, F, m, 'leg', **k)
    lift = 3.2 if any(q[0] == 'belt' for q in s.outfit) else 0.           # the loops go over the belt
    if D.get('loops'):
        for a in D['loops']:
            for m in ((1, -1) if 0 < a < 3.1 else (1,)):
                p, n = follow(L.at, np.array([a * (1 + 2 * CORNER / np.pi) - CORNER]), np.array([0.]), 2.6); p, n = p[0] * [m, 1, 1], n[0] * [m, 1, 1]; n[2] = 0; n /= np.linalg.norm(n); path = [p + n * o + [0, 0, z] for z, o in ((-2.6, -1), (-3.4, 1.2 + lift * .5), (-1, 2.8 + lift), (tall * .5, 3.4 + lift), (tall + 1, 2.8 + lift), (tall + 3.6, 1.2 + lift * .5), (tall + 3, -1.4))]; put(*W.ribbon(path, [n] * 7, 6.4, 2., 18), mat, 'loop')
    low = max(L.over.y1 - y0 - .28 * drop, 0) if L.over is not None and not L.over.open else 0.      # below a closed pullover the pockets start at its hem, so that one sees them
    c = cast(S, 0.6, y0 + 2)
    if D.get('fly') and c:
        w = D['fly'] * half; e = y0 + drop * D.get('fly_end', .74); lay(s, S, [(w, y) for y in np.linspace(y0 + tall + 1, e - w, 22)] + [(w * np.cos(q), e - w + w * np.sin(q)) for q in np.linspace(0, 1.45, 14)], both=False) if film else None
        if film:
            Q = [h for h in (cast(S, 2.2, y) for y in np.linspace(y0 + 2, e + 4, 40)) if h]          # wholly on one side: each half is painted alone, on the seam only a splinter of it would show
            put(*W.tube(np.array([h[0] - h[1] * .1 for h in Q]), 1.1, 8, up=(1, 0, 0)), mat, 'fly', host='legL')
    if D.get('button'):
        p, n = L.rim(0., 3.2)[0][0], np.array([0, 1., 0]); a = np.linspace(0, TAU, 28 if film else 10, endpoint=False); r = 4.4; prof = [(1, -.6), (1, 1.2), (.82, 1.9), (.6, 1.4)]; V = np.array([p + [0, h, tall * .5] + r * k * np.stack([np.cos(q), 0, np.sin(q)]) for k, h in prof for q in a] + [p + [0, 1.4, tall * .5]]); m = len(a); F = [(i * m + j, (i + 1) * m + j, (i + 1) * m + (j + 1) % m, i * m + (j + 1) % m) for i in range(3) for j in range(m)] + [(3 * m + j, 4 * m, 3 * m + (j + 1) % m) for j in range(m)]
        F = F if (W.normals(V, F)[:, 1]).sum() > 0 else [f[::-1] for f in F]; put(V, F, D['button'], 'button_waist')
    if D.get('front_pocket') == 'curved' and film:          # from the waistband outwards down to the side seam
        z, out = D.get('pocket_deep', .62), D.get('pocket_out', .08)
        hang = low; low = low and low + .22 * drop                          # deep enough to look out at the hem of the pullover
        for ins in (0, 3.4)[:D.get('pocket_rows', 2)]: lay(s, S, catmull(np.array([(half * (.52 + out - ins * .004), low + y0 + tall + 1), (half * (.56 + out), low + y0 + drop * .30 * z + ins), (half * (.70 + out), low + y0 + drop * .47 * z + ins), (.93 * wide(low + y0 + drop * .55 * z), low + y0 + drop * .55 * z + ins)]), 46))
        Q = [h for h in (cast(S, *q) for q in catmull(np.array([(half * (.54 + out), low + y0 + tall + 1), (half * (.58 + out), low + y0 + drop * .28 * z), (half * (.72 + out), low + y0 + drop * .44 * z), (.95 * wide(low + y0 + drop * .51 * z), low + y0 + drop * .51 * z)]), 40)) if h]; s.pair('welt', *W.tube(np.array([h[0] for h in Q]), D.get('pocket_edge', 1.2), 8, up=(0, 1, 0)), mat, host='leg', rule='leg')
        low = hang
    if D.get('front_pocket') == 'slant' and film:          # wholly below a long shirt the trousers are pressed in so far that nothing of it is left
        Q = [h for h in (cast(S, *q) for q in dense([(half * .62, y0 + tall + 1), (.95 * wide(y0 + drop * .62), y0 + drop * .62)], 40)) if h]; s.pair('welt', *W.tube(np.array([h[0] for h in Q]), 1.3, 8, up=(0, 1, 0)), mat, host='leg', rule='leg') if len(Q) > 3 else None; lay(s, S, dense([(half * .58, y0 + tall + 1), (.95 * wide(y0 + drop * .62) - .05 * half, y0 + drop * .62)], 40))
    if D.get('back_pocket') in ('patch', 'flap'):
        w, h = (half * .27, drop * .30) if low else (half * .33, min(drop * .30, half * .38)); x, y = half * .54, max(y0 + drop * .56, y0 + low + .28 * drop + 1.30 * h if low else -np.inf); p = cast(S, x, y, False); p = p if p and p[1][1] < 0 else None; shape = lambda u, v: (u * w * (1 - .10 * max(-v, 0)), v * h - .20 * h * (1 - abs(u)) * max(-v, 0))
        if p is None: p = cast(S, x, L.c + .10 * drop, False)          # a long shirt over a short seat: as low as the cloth allows
        if p and film:                                   # flat on the seat: the game model has it only as relief and seams of the leg
            V, F = W.patch(S, p[0], (w, h), 2, .8, n=(26, 26), outline=shape, dome=.4); F = F if (W.normals(V, F)[:len(V) // 2] @ np.asarray(p[1])).sum() > 0 else [f[::-1] for f in F]; s.pair('patch', V, F, mat, host='leg', rule='leg')
            G_ = np.asarray(V)[:27 * 27].reshape(27, 27, 3); n_ = W.normals(V, F)[:27 * 27].reshape(27, 27, 3); r = [(-.86, 1), (-.86, .3), (-.86, -.4), (-.84, -.80), (-.4, -.86), (0, -.86), (.4, -.86), (.84, -.80), (.86, -.4), (.86, .3), (.86, 1)]
            for path in (r, [(-.80, .80), (.80, .80)]):     # one fine even row a little inside the edge, by the place on the patch
                q = (dense(path, 8) + 1) * 13; j, i = np.minimum(q[:, 1].astype(int), 25), np.minimum(q[:, 0].astype(int), 25); f, g = q[:, 1:] - j[:, None], q[:, :1] - i[:, None]; C, N = ((A[j, i] * (1 - g) + A[j, i + 1] * g) * (1 - f) + (A[j + 1, i] * (1 - g) + A[j + 1, i + 1] * g) * f for A in (G_, n_))
                for _ in range(4): C[1:-1] = .5 * C[1:-1] + .25 * (C[:-2] + C[2:]); N[1:-1] = .5 * N[1:-1] + .25 * (N[:-2] + N[2:])
                s.pair('st', *W.stitches(C + N * .3, N, 4.6, 2.3, .46, .3), th, host='leg', rule='leg')
        if p and D['back_pocket'] == 'flap':             # a flap over its upper edge, sewn down, with a button
            c = np.array(p[0]) - [0, 0, .80 * h]; Vf, Ff = W.patch(S, c, (w * 1.06, h * .34), 3, 3.4, .6, n=(14, 6) if film else (4, 2), dome=.8); Ff = Ff if (W.normals(Vf, Ff)[:len(Vf) // 2] @ np.asarray(p[1])).sum() > 0 else [f[::-1] for f in Ff]; s.pair('flapback', Vf, Ff, mat, rule='leg'); K = W.Surface(Vf, Ff); lay(s, K, [(c[0] + u * w * .94, c[2] + h * .24) for u in np.linspace(-1, 1, 20)], False, host='flapback' if film else 'leg'); q = K.cast((c[0], -FAR, c[2] + h * .02), (0, 1, 0)); q and s.pair('button', *G.button(q[0], q[1], 3.2), D['button'], rule='leg')
        if film: lay(s, S, [(q * half * .9, y0 + drop * (.30 - .10 * q)) for q in np.linspace(.02, 1, 50)], False)
    if D.get('back_pocket') == 'welt' and film:
        x, y = half * .50, y0 + drop * .46; Q = [h for h in (cast(S, q, y, False) for q in np.linspace(x - half * .24, x + half * .24, 24)) if h]; [s.pair('welt', *W.tube(np.array([h[0] for h in Q]) + [0, 0, z], 1.1, 8, up=(0, 1, 0)), mat, host='leg', rule='leg') for z in (-1.3, 1.3)]
    if D.get('side_pocket'):                             # its flap clear of the hem of a long shirt: there the leg is pressed in, and the edge of the flap came out ragged
        u0, tw, th_ = D['side_pocket']; y = float(M.leg(u0)[0]) if u0 < LAND['crotch'] else float(M.z(u0)); knee = float(M.leg(LAND['knee'])[0]); h = tw * (knee - L.c); w = th_ * M.wide; y = min(max(y, L.over.y1 + 1.08 * h + 9), y + .6 * h) if L.over is not None and not L.over.open else y; d = float(follow(L.at, np.array([np.pi / 2]), np.array([L.t(y)]))[0][0][1]); p = side(S, y, d + w * .12)
        L.side_pocket = (y, h, d + w * .12, w)          # pattern before either mesh is sampled
        V, F = W.patch(S, p[0], (w, h), 3, 5.6, n=(26, 26) if film else (6, 6), dome=2.4, outline=None if film else rimmed(lambda u, v: (u * w, v * h), film)); K = sew(s, S, V, F, p[1], 'bag', mat); q = side(K, y - h * .72, d + w * .12); V, F = W.patch(K, q[0], (w * 1.07, h * .36), 2, 3., n=(26, 12) if film else (6, 3), dome=.8, outline=rimmed(lambda u, v: (u * w * 1.07, v * h * .36 + .12 * h * (1 - abs(u)) * max(v, 0)), film)); J = sew(s, K, V, F, q[1], 'flap', mat)
        if film:
            for KK, pts in ((K, [(-.90, -.4), (-.90, .92), (.90, .92), (.90, -.4)]), (J, [(-.98, -1.0), (-.98, -.44), (0, -.33), (.98, -.44), (.98, -1.0)])):
                c = [g for g in (side(KK, y + b * h, d + w * .12 + a * w) for a, b in dense(pts, 30)) if g]; s.seam(np.array([g[0] for g in c]), np.array([g[1] for g in c]), 'bag' if KK is K else 'flap', th, True, rule='leg')
        g = side(J, y - h * .50, d + w * .12)
        if g: a = np.linspace(0, TAU, 20 if film else 8, endpoint=False); m = len(a); V = np.array([g[0] + np.array([o, 3.6 * k * np.cos(z), 3.6 * k * np.sin(z)]) for k, o in ((1, -.5), (1, 1.4), (.7, 2.)) for z in a] + [g[0] + [1.7, 0, 0]]); F = [(i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j) for i in range(2) for j in range(m)] + [(2 * m + j, 2 * m + (j + 1) % m, 3 * m) for j in range(m)]; F = F if W.normals(V, F)[:, 0].sum() > 0 else [f[::-1] for f in F]; s.pair('stud', V, F, D.get('button') or 'metal', rule='leg')


def under(s, L):
    """skin inside the trousers, except a ring at the knee, where the game takes the shin off"""
    M = s.M; P, p = M.P, M.b.parts; k = M.J['shinL'][2]; ring = np.abs(P[:, 2] - k) < .055 * (M.J['footL'][2] - M.J['legL'][2]); return (p['leg'] + p['torso'] > .5) & (p['arm'] < .3) & (P[:, 2] > L.y0 + 1) & (P[:, 2] < L.y1 - 12) & ~ring


def inward(M, L, room=.78):
    """how far the skin round the knee, the only skin kept inside, goes in: to `room` of the way from the middle of the trouser leg to its cloth, so that a bent knee stays inside narrow legs too"""
    k, f = M.J['shinL'][2], M.J['footL'][2]; P = np.abs(M.P * [1, 0, 0]) + M.P * [0, 1, 1]; m = (np.abs(P[:, 2] - k) < .14 * (f - k)) & (P[:, 2] < L.y1) & (M.b.parts['leg'] > .5); out = np.zeros(len(P))
    if not m.any(): return out
    a = np.linspace(0, TAU, 72, endpoint=False); Q = L.at(np.tile(a, m.sum()), np.repeat(L.t(P[m, 2]), 72))[:, :2].reshape(-1, 72, 2); c = Q.mean(1, keepdims=True); q = Q - c; v = P[m, None, :2] - c; r = np.linalg.norm(q, axis=-1); near = np.abs(plump.ang(np.arctan2(q[..., 0], q[..., 1]), np.arctan2(v[..., 0], v[..., 1]))) < .22
    out[m] = np.maximum(np.linalg.norm(v[:, 0], axis=-1) - room * np.where(near, r, np.inf).min(1), 0); return np.where(np.isfinite(out), out, 0)


def tuck_shoes(s):
    """the shaft of a shoe stays inside the trouser leg, whichever of the two is made first; a pull tab nobody sees is left out"""
    if not hasattr(s, 'legs') or not hasattr(s, 'shoe_top'): return
    L = s.legs; t = np.linspace(.6, 1, 60); y = L.y0 + (L.y1 - L.y0) * t; x0, x1, df, db = smooth_lerp(y, L.T[:, 0], L.T[:, 1:]).T
    for q in s.pieces:
        if q.rule != 'foot': continue
        V = q.V; m = np.where(V[:, 0] < 0, -1, 1); z = V[:, 2]; g = lambda a: np.interp(z, y, a); a, b, f, r = g(x0), g(x1), g(df), g(db); cx, cy = (a + b) / 2, (f + r) / 2; u, v = (V[:, 0] * m - cx) / ((b - a) / 2 - 5.), (V[:, 1] - cy) / ((f - r) / 2 - 5.); k = (np.abs(u) ** L.p + np.abs(v) ** L.p) ** (1 / L.p); k = 1 + (1 / np.maximum(k, 1) - 1) * (1 - step((z - L.y1 + 10) / 10)) * ((V[:, 1] < cy) | (not s.shoe['D'].get('over_hem')))
        z = np.where(V[:, 1] > cy, L.y1 - 8 + (z - L.y1 + 8) * np.where(z < L.y1 - 8, .45, 1), z); q.V = np.stack([((V[:, 0] * m - cx) * k + cx) * m, (V[:, 1] - cy) * k + cy, z], 1)
    s.pieces = [q for q in s.pieces if not (q.name.startswith('shoe_tab') and q.V[:, 2].min() < L.y1 + 4)]


# ---------------------------------------------------------------- weights
def along(s, P):
    """(share of the thigh against the pelvis, share of the shin). In front it bends over a long way, from the waistband to below the crotch, else a tilted pelvis folds it into a hard crease (not below a pullover, whose hem it has to follow); behind the seat stays round"""
    M = s.M; A = [M.J[k] for k in ('legL', 'shinL', 'footL')]; l = A[1][2] - A[0][2]; y = P[:, 2]; b = step((A[0][1] - P[:, 1]) / (.5 * M.wide) + .5); T = getattr(s, 'T', None); u, v = (.52, .42) if T is None else (.34, .26); y0 = A[0][2] - l * (u + (.22 - u) * b); y1 = A[0][2] + l * (v + (.56 - v) * b)
    if T is not None: y0 = np.maximum(y0, np.minimum(T.y1 + 16, A[0][2] + .12 * l * (1 - b))); y1 = np.maximum(y1, y0 + (.62 - .22 * b) * l)      # what sits below a pullover stays with the pelvis like its hem, but never further down than the thigh needs its own trouser leg
    k = A[2][2] - A[1][2]; return step((y - y0) / (y1 - y0)), step((y - A[1][2]) / (.42 * k) + .5)


def heel(s, P):
    """the hem behind the ankle lies on the heel of the shoe and stays there when the shin leans forward"""
    if not hasattr(s, 'legs'): return np.zeros(len(P))
    M = s.M; a, k = M.J['footL'], M.J['shinL']; l = a[2] - k[2]; return .8 * step((P[:, 2] - a[2] + .38 * l) / (.38 * l)) * step((a[1] + .10 * M.wide - P[:, 1]) / (.5 * M.wide))


def leg(s, P, near=None):
    """one rule for cloth and skin of both legs; at the middle seam both legs pull alike"""
    M = s.M; r, f = along(s, P); c = s.legs.c + s.legs.back * step((M.J['legL'][1] - P[:, 1]) / (.5 * M.wide) + .5) if hasattr(s, 'legs') else float(M.leg(.78)[0]); b = s.legs.blend if hasattr(s, 'legs') else .21 * M.wide; long = getattr(s, 'legD', {}).get('thigh') and max(.5 * M.wide, s.legs.y1 - s.legs.c)
    if near is not None and not long and getattr(getattr(s, 'legs', None), 'cropped', False) and len(P) and abs(P[:, 0].mean()) > .1 * M.wide:
        long = .7 * (M.J['shinL'][2] - M.J['legL'][2])
    low = step((P[:, 2] - c - b - .04 * M.wide) / (.36 * M.wide - b)); d = .75 * M.wide if long else np.maximum(.75 * M.wide * (1 - step((P[:, 2] - c + .1 * M.wide) / (.5 * M.wide))), 1.); own = np.clip(.5 + .5 * step(np.abs(P[:, 0]) / d), 0, 1); own = np.where(P[:, 0] >= 0, own, 1 - own); V = {}; h = heel(s, P)
    # The skin comes as both legs together. On thick thighs under shorts
    # the inner skin would otherwise keep half the opposite leg's weight
    # even below the hem. Spreading the legs for the light mesh then pulls
    # it through the seat. Part at the same rate as the two cloth panels.
    panel = len(P) and abs(P[:, 0].mean()) > .1 * M.wide
    if panel or (near is None and long and s.legs.cropped):
        # A hem crossing the middle still belongs to its own panel.
        left = P[:, 0].mean() > 0 if panel else P[:, 0] >= 0
        if long:
            t = np.clip((P[:, 2] - c) / (long + s.legs.c - c), 0, 1)
            low = .5 * t + .5 * step(t)
            own = np.where(left, low + (1 - low) * own, (1 - low) * own)
        else: own = np.maximum(own, low) if left else np.minimum(own, 1 - low)
    r = np.minimum(r * (1 + .35 * np.exp(-(P[:, 0] / (.40 * M.wide)) ** 2) * (1 - step((P[:, 2] - c - .02 * M.wide) / (.45 * M.wide))) * step((M.J['legL'][1] - P[:, 1]) / (.3 * M.wide) + .5)), 1)      # behind, the middle follows the thighs a little earlier, so the cloth spans from one half of the seat to the other
    if near is not None and getattr(s, 'legD', {}).get('thigh'): f = 0 * f          # trouser legs that end above the knee go with the thigh alone
    seam = np.exp(-(P[:, 0] / (.08 * M.wide)) ** 2) * step((P[:, 1] - M.J['legL'][1]) / (.3 * M.wide)) * (1 - step((r - .06) / .08))          # where the pull of the thighs begins, the middle seam in front is left to the pelvis: only four joints fit on a point, the fifth was one of two equal shares of the legs, and the halves of the seam parted by 7 mm (alpha-suit, running)
    for k, w in (('L', own), ('R', 1 - own)): V['leg' + k] = r * w * (1 - f); V['shin' + k] = r * w * f * (1 - h); V['foot' + k] = r * w * f * h
    if near is None: V['hip'] = 1 - r
    else:
        for j, w in field(s, near)(P).items():
            if j.startswith('leg'): V['hip'] = V.get('hip', 0) + w * (1 - r) * seam; w = w * (1 - seam)
            V[j] = V.get(j, 0) + w * (1 - r)
    return V


def skin(s, W_):
    """the legs of the body move exactly like the cloth"""
    p = s.M.b.parts; P = s.M.P; A = s.M.J['footL'][2]; y = np.clip((A - .25 * (A - s.M.J['shinL'][2]) - P[:, 2]) / (.2 * (A - s.M.J['shinL'][2])), 0, 1); V = leg(s, P); r = sum(V[j + k] for j in ('leg', 'shin', 'foot') for k in 'LR'); k = p['leg'] * step(y) * (p['arm'] < .3) * r
    if hasattr(s, 'legs'):                               # the waist under the band has the weights of the band
        on = p['leg'] + p['torso'] > .5; w = on * (p['arm'] < .3) * step((P[:, 2] - s.legs.y0 + 90) / 40) * (1 - r)
        for j in ('legL', 'legR', 'shinL', 'shinR'): W_['hip'] = W_['hip'] + W_[j] * w; W_[j] = W_[j] * (1 - w)
    for j in W_: W_[j] = W_[j] * (1 - k) + (V[j] / np.maximum(r, 1e-6) * k if j in V and j[:4] != 'foot' and j != 'hip' else 0)
    return W_


def wear(s, name='jeans', **over): trousers(s, {**tables.load(FILE)[name], **over}); return s
