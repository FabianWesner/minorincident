"""The coat: colour, way and length of the fur at every place, from the table; tufts and blades that stand on it.
Colours are layers of soft spots over a ground colour. Way and length belong to the rows of the body. All in cm."""
import numpy as np
from . import field as Q
from .field import sm, unit
from .body import take


def lin(h): c = np.array([int(h.lstrip('#')[i:i + 2], 16) for i in (0, 2, 4)]) / 255; return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def noise(P, size, seed=0):
    """soft noise, -1..1"""
    q = P / size + seed * 17.3; i = np.floor(q).astype(np.int64); f = q - i; f = f * f * (3 - 2 * f); out = 0.
    for a in range(8):
        o = np.array([a & 1, a >> 1 & 1, a >> 2]); h = (i + o) @ np.array([73856093, 19349663, 83492791]) + seed * 7919; h = (h ^ (h >> 13)) * 1274126177 & 0x7fffffff; out = out + (h / 0x3fffffff - 1) * np.prod(np.where(o, f, 1 - f), 1)
    return out


class Coat:
    def __init__(self, B, name, state=None):
        self.B = B; self.S = take('states', state) if state else None; self.T = {**take('coats', name), **(self.S or {}).get('face', {})}; self.rows = B.rows + B.jaws

    def spot(self, s, P):
        """0..1: how much a place belongs to a spot"""
        q = P - (self.B.o if s.get('head') else 0); q = np.c_[np.abs(q[:, 0]), q[:, 1:]] if s.get('m') else q; wob = noise(P, s.get('grain', 2.2), 5) * s.get('rag', .5); return sm(.5 - (Q.one(s, q) + wob) / s.get('soft', 1.2))

    def color(self, P, ears=True):
        T = self.T; C = np.tile(lin(T['ground']), (len(P), 1))
        for s in T['spots']: w = self.spot(s, P)[:, None] * s.get('much', 1.); C = C * (1 - w) + lin(s['color']) * w
        plain = C.copy()
        if 'lock' in T:                                    # locks of a mane: dark at the root, light at the tip, one a little other than the next
            D = np.stack([Q.one(r, P) for r in self.rows], 1); I = D.argmin(1); first = D.min(1); D[np.arange(len(P)), I] = 9e9; w = sm((D.min(1) - first) / 1.2 + .25)[:, None]; seen = {}
            for i, r in enumerate(self.rows):
                z = next((v for k, v in T['lock'].items() if r['n'].startswith(k)), None); on = I == i
                if z is None or not on.any(): continue
                key = r['n'].rstrip('LRab'); seen.setdefault(key, len(seen)); z = z[seen[key] // 2 % len(z)] if isinstance(z[0], list) else z; u = Q.along(P[on], np.array(r['c'][:3]), np.array(r['c'][4:7])) if 'c' in r else np.zeros(on.sum())
                if r['n'].rstrip('LR')[-1] in 'ab': u = u * .5 + .5 * (r['n'].rstrip('LR')[-1] == 'b')
                c = (lin(z[0]) * (1 - u[:, None]) + lin(z[1]) * u[:, None]) * (1 + .1 * np.sin(seen[key] * 7.3)); k = w[on] * .06 + .94; C[on] = C[on] * (1 - k) + c * k
            m = np.array([any(r['n'].startswith(k) for k in T['lock']) for r in self.rows]); w = (sm((Q.shares(self.rows, P, 1.6)[:, m].sum(1) - .12) / .3) * ~m[I])[:, None]; C = C * (1 - w) + np.mean([lin(h) for v in T['lock'].values() for h in np.ravel(v)], 0) * w      # what has a mane's length has its colour
            e = np.max([sm((.5 - self.B.ear(P * [S, 1, 1])) / .5) * (P[:, 0] * S > 0) for S in (1, -1)], 0)[:, None]; C = C * (1 - e) + plain * e      # the ears are no mane
        for S in (1, -1):
            q = P * [S, 1, 1]; w = (self.B.ear.inner(q) * (q[:, 0] > 0) * sm((1.6 - self.B.ear(q)) / 1.))[:, None]; C = C * (1 - w) + lin(T['ear']) * w
        if 'stripes' in T:                                 # they run across the way each row lies (`along`), so they bend from the back into the legs by themselves
            Z = T['stripes']; S = Q.shares(self.rows, P, 3.5); c = np.array([r.get('along', [0, 1, 0]) for r in self.rows], float); q = np.c_[np.abs(P[:, 0]), P[:, 1:]]; ph = (S * (q @ c.T)).sum(1) / Z['every'] + .22 * noise(q, 7., 61) + .06 * noise(q, 2., 62); a = np.abs(ph - np.floor(ph) - .5) * 2; low = sm((self.B.J['hip'][2] * .62 - P[:, 2]) / 8.) * (S * [bool(r.get('belly')) for r in self.rows]).sum(1); w = (sm((a - Z.get('share', .48)) / .16 + .5) * (1 - low))[:, None]; keep = np.max([self.spot(s, P) for s in T['spots'] if s.get('plain')] or [0 * a], axis=0)[:, None]; C = C * (1 - w * (1 - keep)) + lin(Z['color']) * w * (1 - keep)
        C = C * (1 + T.get('uneven', .07) * noise(P, 3., 2)[:, None])
        if not self.S: return C
        S = self.S; g = (C @ [.3, .6, .1])[:, None]; C = (C * (1 - S['pale']) + g * lin(S['tone']) * 2.4 * S['pale']) * S['dark']; w = self.bare(P)[:, None]; C = C * (1 - w) + lin(S['skin']) * (1 + .25 * noise(P, 1.2, 9))[:, None] * w          # drained, with bare places
        w = sm((noise(P, 5., 21) + .5 * noise(P, 1.6, 22) + sm((P[:, 2] * -1 + self.B.J['hip'][2] * .45) / 6.) * 1.1 - .55) / .5)[:, None] * .7; C = C * (1 - w) + lin(S['mud']) * w
        for s in S['wounds']: w = self.wound(s, P); C = C * (1 - sm(w * 3)[:, None]) + (lin(S['rim']) * (1 - sm(w * 2 - .8)[:, None]) + lin(S['flesh']) * (1 + .35 * noise(P, .5, 31))[:, None] * sm(w * 2 - .8)[:, None]) * sm(w * 3)[:, None]
        return C

    def place(self, s, P):
        at = self.B.J.get(s['on'], self.B.o) + s['at']; return np.linalg.norm((P - at) / np.array(s['r'], float), axis=1)

    def wound(self, s, P): return np.clip(1.15 - self.place(s, P) - .3 * noise(P, 1.1, 33) - .12 * noise(P, .5, 34), 0, 1)

    def bare(self, P): return np.maximum(sm((noise(P, self.S.get('patch', 4.5), 41) + .35 * noise(P, 1.3, 42) - 1 + self.S['bare']) / .22), sum(sm((1.5 - self.place(s, P)) / .3) for s in self.S['wounds']).clip(0, 1) * .7)

    def hollow(self, P): return sum(self.B.ear.inner(P * [S, 1, 1]) * (P[:, 0] * S > 0) * sm((1.6 - self.B.ear(P * [S, 1, 1])) / 1.) for S in (1, -1))

    def corner(self, P):
        """0..1: no long fur at the corners of the mouth: the smile lifts it off the cheek, and one white tuft looks like a tooth"""
        if not hasattr(self, 'edge'):                      # where the line of the lips ends on the outside
            m = self.B.H['mouth']; x = np.arange(2., 16, .05); q = np.c_[x, self.B.o[1] + m['corner'] + 1.5 * np.maximum(x - m.get('half', 4.6), 0), 0 * x]; q[:, 2] = self.B.lip(q); self.edge = q[np.abs(self.B.rest(q, True)).argmin()]
        return sm((np.linalg.norm(np.c_[np.abs(P[:, 0]), P[:, 1:]] - self.edge, axis=1) - 1.4) / 2.2)

    def lay(self, P, N):
        """way of the fur along the skin, and its length"""
        B = self.B; S = Q.shares(self.rows, P, 1.6); c = np.array([unit(np.array(r.get('comb', [0, -1, 0]), float)) for r in self.rows]); l = np.array([r.get('len', 1.) for r in self.rows]); D = S @ c; L = S @ l
        for s in (1, -1):                                  # up the ears
            q = P * [s, 1, 1]; e = B.ear; y = e.local(q)[:, 1] / e.L; w = sm((1.4 - e(q)) / 1.4) * (q[:, 0] > 0) * sm((y + .05) / .15); D = D * (1 - w)[:, None] + (e.y * [s, 1, 1]) * w[:, None]; L = L * (1 - w) + e.T.get('len', 1.) * w
        a, b = noise(P, 5., 1), noise(P, 5., 3); D = D + .28 * np.stack([a, b, noise(P, 5., 4)], 1); D = unit(D - (D * N).sum(1, keepdims=True) * N); L = L * (1 + .22 * noise(P, 2.5, 6)) * self.T.get('long', 1.)
        P2 = np.c_[np.abs(P[:, 0]), P[:, 1:]]; L = L * sm((np.linalg.norm(P2 - B.eye, axis=1) / B.er - 1.12) / .5) ** .7; h = self.hollow(P); L = (L * (1 - h) + h * B.ear.T.get('fluff', 0.)) * self.corner(P)
        if self.S: L = L * (1 - .93 * self.bare(P)); L = np.where(sum((self.wound(s, P) > .2) for s in self.S['wounds']) > 0, 0, L); D = unit(D + self.S['matted'] * np.stack([noise(P, 2.2, 51), noise(P, 2.2, 52), noise(P, 2.2, 53)], 1)); D = unit(D - (D * N).sum(1, keepdims=True) * N)
        return D, L


def scatter(V, F, want, rng, each=1.):
    """places on the skin, evenly spread: `want(centres)` = tufts per cm2 -> face numbers, places, corners' shares"""
    T = np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]]) if F.shape[1] == 4 else F; a = np.linalg.norm(np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]), axis=1) / 2; k = a * want(V[T].mean(1)); n = int(k.sum() * each); c = np.cumsum(k)
    t = np.searchsorted(c, (np.arange(n) + rng.random(n)) / n * c[-1]).clip(0, len(T) - 1); r = np.sqrt(rng.random(n)); s = rng.random(n); w = np.stack([1 - r, r * (1 - s), r * s], 1); return T[t], np.einsum('ij,ijk->ik', w, V[T[t]]), w


def thin(P, R, rng):
    """drops what stands closer than R (per place) to one that stays: no two tufts out of one root"""
    o = rng.permutation(len(P)); cell = float(np.max(R)); grid = {}; keep = []
    K = np.floor(P / cell).astype(int); near = [(i, j, k) for i in (-1, 0, 1) for j in (-1, 0, 1) for k in (-1, 0, 1)]
    for i in o:
        k = tuple(K[i]); p = P[i]; r = R[i] ** 2; bad = False
        for d in near:
            for q in grid.get((k[0] + d[0], k[1] + d[1], k[2] + d[2]), ()):
                e = P[q] - p
                if e @ e < r: bad = True; break
            if bad: break
        if not bad: grid.setdefault(k, []).append(i); keep.append(i)
    return np.array(sorted(keep))


def ribbons(P, N, D, L, W, lift, sag, rng, rows=3, point=False, turn=.25):
    """tufts as strips that bend back to the skin: points (n, rows, across, 3), normals, way. `point`: one point at the tip"""
    n = len(P); B = np.cross(N, D); a = rng.normal(0, turn, n)[:, None]; D = unit(D + B * a); B = np.cross(N, D); roll = rng.normal(0, .25, n)[:, None]; Bn = unit(B + N * roll); t = np.linspace(0, 1, rows); X = []; T = []
    for s in t:
        c = P + (D * s + N * (lift * s * (1 - .45 * s))[:, None] + [0, 0, -1] * (sag * s * s)[:, None]) * L[:, None] - N * .12; X.append(c); T.append(unit(D + N * (lift * (1 - .9 * s))[:, None] + [0, 0, -1] * (2 * sag * s)[:, None]))
    X, T = np.stack(X, 1), np.stack(T, 1); w = W[:, None] * ((1 - t ** 2.2)[None] ** .8 if point else np.ones((1, rows))); side = np.array([-.5, .5]); V = X[:, :, None] + Bn[:, None, None] * (w[:, :, None] * side)[..., None]; return V, T, Bn, t


def cards(P, N, D, L, W, lift, sag, C, rng, tris=4):
    """big tufts of the game: cut-out tufts of the shared strand sheet. dict of arrays, faces, root of each point"""
    rows = tris // 2 + 1; V, T, B, t = ribbons(P, N, D, L, W, lift, sag, rng, rows); n = len(P); pick = rng.integers(0, 12, n); x0 = .75 + (pick % 3) / 16; y0 = pick // 3 / 4; flip = rng.random(n) < .5
    U = np.stack([np.where(flip, 1, 0), np.where(flip, 0, 1)], 1); uv = np.zeros((n, rows, 2, 2)); uv[..., 0] = x0[:, None, None] + (.03 + .94 * U[:, None]) / 16; uv[..., 1] = y0[:, None, None] + (.02 + .96 * t[None, :, None]) / 4
    M = unit(N[:, None, None] * 1. + T[:, :, None] * .12 + B[:, None, None] * (np.array([-.42, .42]))[None, None, :, None]); col = C[:, None, None] * (.80 + .32 * t)[None, :, None, None] * np.ones((1, 1, 2, 1)); i = np.arange(n * rows * 2).reshape(n, rows, 2)
    M = np.broadcast_to(M, V.shape); F = np.stack([i[:, :-1, 0], i[:, :-1, 1], i[:, 1:, 1], i[:, 1:, 0]], -1).reshape(-1, 4); flat = lambda a: np.broadcast_to(a, (n, rows, 2, a.shape[-1])).reshape(-1, a.shape[-1]); return dict(V=V.reshape(-1, 3), N=M.reshape(-1, 3), uv=uv.reshape(-1, 2), C=flat(col), flow=flat(T[:, :, None]), F=F, root=np.repeat(np.arange(n), rows * 2), t=flat(np.broadcast_to(t[None, :, None, None], (n, rows, 1, 1)))[:, 0])


def follow(B, V, L, slack=.4, share=.2):
    """long tufts lie along the animal: no part of one is further off the shape than slack + share of its length. V (n, rows, across, 3): the first row is the root and stays. The ring round a face still stands out, single ones off a bend do not"""
    n, rows, across = V.shape[:3]; lim = slack + share * L; long = np.flatnonzero(L > 3); V = V.copy()
    for r in range(1, rows):
        for _ in range(3):                                 # the distance is only right close to the shape: three steps
            m = V[long, r].mean(1); h = B.rest(m); off = np.maximum(h - lim[long] * (r / (rows - 1)), 0); V[long, r] -= (Q.grad(B.rest, m) * off[:, None])[:, None]
    return V


def blades(P, N, D, L, W, lift, sag, C, rng):
    """fine hair for the picture on the skin: points, faces, colours"""
    V, T, B, t = ribbons(P, N, D, L, W, lift, sag, rng, 4, True); n = len(P); i = np.arange(n * 8).reshape(n, 4, 2); F = np.stack([i[:, :-1, 0], i[:, :-1, 1], i[:, 1:, 1], i[:, 1:, 0]], -1).reshape(-1, 4); col = C[:, None, None] * (.62 + .5 * t)[None, :, None, None] * np.ones((1, 1, 2, 1)); return V.reshape(-1, 3), F, col.reshape(-1, 3)
