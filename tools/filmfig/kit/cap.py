"""Baseball cap: six puffed panels on a tilted dome, bent brim, back opening with strap and buckle.
D = dict(c centre of the rim, tilt (radians, back down), hw, hd half depth, up height, brim [(share of the half width, x, d, y)],
open (half width, height) of the back opening or None). Returns [(name, V, F, part, sub)], part = 'cloth' | 'seam' | 'inner' | 'metal' | 'thread'."""
import numpy as np
from . import wear as W, garment as G, plump
from .shape import catmull

SEAMS = np.array([0, 1.08, 2.12, np.pi, -2.12, -1.08])


class Dome:
    def __init__(self, D): self.D = D; s, c = np.sin(D['tilt']), np.cos(D['tilt']); self.X = np.array([1., 0, 0]); self.U = np.array([0, -s, -c]); self.F = np.array([0, c, -s]); self.C = np.array(D['c'], float)

    def at(self, phi, th, off=0., puff=True):
        """phi round the head (0 front), th 0 button .. pi/2 rim"""
        D = self.D; phi, th = np.broadcast_arrays(np.asarray(phi, float), np.asarray(th, float)); q = D.get('p', 1.9); r = np.sin(th) ** (2 / q * 1.0); h = np.cos(th) ** (2 / q * 1.0); n = np.stack([np.sin(phi) * np.sin(th), np.cos(phi) * np.sin(th), np.cos(th)], -1); o = off
        if puff: g = np.min(np.abs(plump.ang(phi[..., None], SEAMS)), -1) * r * D['hw']; w = 1.045 * r * D['hw'] / 2; o = o - 1.5 * np.exp(-(g / 1.5) ** 2) * np.clip(r * 6, 0, 1) + 1.6 * np.clip(1 - (1 - g / np.maximum(w, 1e-3)) ** 2, 0, 1) * r
        L = np.stack([np.sin(phi) * r * D['hw'], np.cos(phi) * r * D['hd'], h * D['up']], -1) + n * np.asarray(o)[..., None]; return self.C + L[..., :1] * self.X + L[..., 1:2] * self.F + L[..., 2:] * self.U

    def local(self, P): Q = np.asarray(P) - self.C; return np.stack([Q @ self.X, Q @ self.F, Q @ self.U], -1)


def build(D, film):
    O = Dome(D); out = []; low = W.LOW; rim = np.pi / 2; ow, oh = D.get('open') or (0, 0)
    def hole(P): x, f, h = O.local(P).T; return np.where(f < 0, np.minimum(ow - np.abs(x), oh * np.sqrt(np.maximum(1 - (x / max(ow, 1)) ** 2, 0)) ** .8 - h), -9.) if ow else np.full(len(P), -9.)
    e = np.arcsin(min(ow / D['hw'], .99)) if ow else .4
    H0 = np.array([.27, .54, .81, 1.08, 1.34, 1.60, 1.86, 2.12, 2.42]); phi = np.linspace(0, 2 * np.pi, 264, endpoint=False) if not low else np.r_[0, H0, np.pi - e, np.pi - e * .55, np.pi, np.pi + e * .55, np.pi + e, 2 * np.pi - H0[::-1]]
    th = np.linspace(.03, rim, 90) if not low else np.array([.05, .26, .5, .74, .96, 1.14, 1.3, 1.44, rim]); P = np.stack([O.at(phi, t) for t in th]); V, F = plump.skin(P, O.C); m = len(phi); V = np.vstack([V, P[0].mean(0)[None]]); caps = [(k, (k + 1) % m, len(V) - 1) for k in range(m)]; F2 = list(F) + caps; F2 = F2 if (W.normals(V, F2)[-1] @ O.U) > 0 else list(F) + [f[::-1] for f in caps]
    V1, F1 = G.trim(V, F2, hole, fair=4); out.append(('crown', *W.thicken(V1, F1, -1.8, 1.8), 'cloth', 0)); S = W.Surface(V1, F1); S0 = W.Surface(V, F2)
    q = np.linspace(0, 2 * np.pi, 40 if not low else 16, endpoint=False); inn = np.stack([O.at(q, t, -5., False) for t in (.5, 1.0, 1.35, rim)]); a, b = plump.skin(inn, O.C); b = W.Faces([f[::-1] for f in b]); b.keep = True; a, b = G.trim(a, b, hole, fair=0); b = W.Faces(b); b.keep = True; out.append(('inner', a, b, 'inner', 0))
    # rim binding and the arch
    L = max(G.loops(F1), key=len); B = V1[L]; N = W.normals(V1, F1)[L]; k = np.arange(len(L)) if not low else np.arange(0, len(L), 1); out.append(('binding', *W.tube(B[k] + N[k] * .3, 2.0, 7, True, up=N[k]), 'cloth', 1))
    tt = np.linspace(-.02, .30, 8); q = O.at(np.zeros(1), np.zeros(1))[0]; bt = [(0, 5.2), (6, 4.6), (9.5, 2.4), (10.4, -.5)] if low else [(0, 5.2), (3, 5.1), (6, 4.6), (8.4, 3.6), (9.8, 2.), (10.4, -.5)]; a = np.linspace(0, 2 * np.pi, 10 if low else 24, endpoint=False); BV = [q + O.U * bt[0][1]]; [BV.extend(q + O.U * h + r * (np.cos(a)[:, None] * O.X + np.sin(a)[:, None] * O.F)) for r, h in bt[1:]]; n = len(a); out.append(('button', np.array(BV), [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)] + [(1 + j * n + i, 1 + (j + 1) * n + i, 1 + (j + 1) * n + (i + 1) % n, 1 + j * n + (i + 1) % n) for j in range(len(bt) - 2) for i in range(n)], 'cloth', 1))
    # brim: from the rim to its own front edge
    sb = np.sin(np.linspace(-1, 1, 81 if not low else 17) * np.pi / 2) if not low else np.sin(np.linspace(-1, 1, 33) * np.pi / 2); T0 = np.array(D['brim'], float); T0 = np.vstack([T0[:0:-1] * [-1, -1, 1, 1], T0]); E = _smooth(sb, T0[:, 0], T0[:, 1:])
    A = O.at(sb * D.get('brim_to', 1.12), np.full(len(sb), rim - .03), -1.); rs = np.linspace(0, 1, 26 if not low else 5); arch = D.get('arch', 5.); R = np.stack([A + (E - A) * r + np.array([0, 0, -1.]) * (arch * np.sin(np.pi * r) * (1 - .5 * np.abs(sb) ** 2))[:, None] for r in rs]); th_ = 4.6; T = np.gradient(R, axis=0); Q = np.gradient(R, axis=1); N = np.cross(Q, T); N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9); N = N if N[..., 2].mean() < 0 else -N
    er = np.clip((1 - rs) / .05, 0, 1)[:, None, None] ** .5 if not low else np.array([1, 1, 1, 1, .45])[:, None, None]; up, dn = R + N * th_ / 2 * er, R - N * th_ / 2 * er; r_, c_ = R.shape[:2]; BV = np.vstack([up.reshape(-1, 3), dn.reshape(-1, 3)]); o = r_ * c_; f = [(i * c_ + j, i * c_ + j + 1, (i + 1) * c_ + j + 1, (i + 1) * c_ + j) for i in range(r_ - 1) for j in range(c_ - 1)]; bf = f + [tuple(o + k for k in q[::-1]) for q in f] + [((r_ - 1) * c_ + j, (r_ - 1) * c_ + j + 1, o + (r_ - 1) * c_ + j + 1, o + (r_ - 1) * c_ + j) for j in range(c_ - 1)] + [(i * c_ + j, (i + 1) * c_ + j, o + (i + 1) * c_ + j, o + i * c_ + j) for i in range(r_ - 1) for j in (0, c_ - 1)]; out.append(('brim', BV, bf, 'cloth', 1 if not low else 0))
    if film:
        for r in (.93, .80, .67):
            i = r * (r_ - 1); i0 = int(i); w = i - i0; q = up[i0] * (1 - w) + up[min(i0 + 1, r_ - 1)] * w; nn = N[i0]; out.append(('st@brim', *W.stitches(q[2:-2] + nn[2:-2] * .3, nn[2:-2], 3.6, 2.0, .55, .3), 'thread', 0))
    # strap with buckle
    if ow:
        x = np.linspace(-(ow + 5), ow + 26, 16); ph = np.pi - np.arcsin(np.clip(x / D['hw'], -.98, .98)); hs = D.get('strap', 10.); q = np.array([O.at(np.array([p]), np.array([np.arccos((hs / D['up']) ** (D.get('p', 1.9) / 2))]), 2.2, False)[0] for p in ph]); c = O.C + O.U * hs; nn = q - c; nn /= np.linalg.norm(nn, axis=1, keepdims=True); out.append(('strap', *W.ribbon(q, nn, 18, 2.6, 34), 'cloth', 1))
        j = int(np.argmin(np.abs(x - (ow + 1)))); b, k = q[j], nn[j]; t = np.cross(O.U, k); t /= np.linalg.norm(t); a = np.linspace(0, 2 * np.pi, 36, endpoint=False); sq = lambda v: np.sign(v) * np.abs(v) ** .35; out.append(('buckle', *W.tube(b + k * 3.6 + t * (sq(np.cos(a)) * 9.5)[:, None] + O.U * (sq(np.sin(a)) * 12)[:, None], 1.7, 8, True, up=k), 'metal', 1)); out.append(('buckle', *W.tube(np.array([b + k * 4.2 - t * 9 , b + k * 4.8, b + k * 4 + t * 7]), 1.2, 8), 'metal', 1))
        if film:
            for s in (1, -1): out.append(('st@strap', *W.stitches(q + nn * 2.7 + O.U * 6.4 * s, nn, 3.4, 2., .5, .3), 'thread', 0))
    if film:
        for p in SEAMS:
            for s in (1, -1):
                t = np.linspace(.16, rim - .05, 40); r = np.maximum(np.sin(t), .05) * D['hw']; q = O.at(p + s * 4.2 / r, t, .2); nn = O.at(p + s * 4.2 / r, t, 2.2) - q; q, nn = q[(hole(q) < -4)], nn[(hole(q) < -4)]; out.append(('st@crown', *W.stitches(q, nn, 3.4, 2., .55, .3), 'thread', 0))
        a = np.linspace(0, 2 * np.pi, 200); q = O.at(a, np.full(200, rim - .085), .2); nn = O.at(a, np.full(200, rim - .085), 2.2) - q; ok = hole(q) < -4; j = np.flatnonzero(ok); s = np.split(j, np.flatnonzero(np.diff(j) > 1) + 1); [out.append(('st@crown', *W.stitches(q[i], nn[i], 3.4, 2., .55, .3), 'thread', 0)) for i in s if len(i) > 4]
        if ow: x = np.linspace(-1, 1, 60); ph = np.pi - np.arcsin(np.clip(x * (ow + 4.5) / D['hw'], -.98, .98)); hh = (oh + 5) * np.sqrt(np.maximum(1 - x ** 2, 0)) ** .8; q = O.at(ph, np.arccos(np.clip(hh / D['up'], 0, 1) ** (D.get('p', 1.9) / 2)), .2); nn = q - O.C; out.append(('st@crown', *W.stitches(q, nn, 3.4, 2., .55, .3), 'thread', 0))
        for p in (.54, 1.6, 2.6, -.54, -1.6, -2.6):
            q = O.at(np.array([p]), np.array([.62]), .2)[0]; k = O.at(np.array([p]), np.array([.62]), 2.)[0] - q; k /= np.linalg.norm(k); u = np.cross(k, O.X); u /= np.linalg.norm(u); w = np.cross(k, u); a = np.linspace(0, 2 * np.pi, 20, endpoint=False); out.append(('st@crown', *W.tube(q + 2.6 * (np.cos(a)[:, None] * u + np.sin(a)[:, None] * w), .9, 6, True, up=k), 'seam', 0)); v, f = W.rbox(q, (1.7, 1.7, 1.7), 1.6, 3); out.append(('st@crown', v, f, 'inner', 0))
    return out


def _smooth(x, xs, ys):
    from .shape import smooth_lerp
    return smooth_lerp(x, xs, ys)


def tuck(D, P, keep=.3):
    """hair guide under the cap: the root part stays inside the crown, the free part stays below the rim"""
    O = Dome(D); L = O.local(P); r = np.hypot(L[:, 0] / D['hw'], L[:, 1] / D['hd']); s = np.linspace(0, 1, len(P)); Q = L.copy()
    for i in np.flatnonzero((s < keep) & (L[:, 2] > -2.5) & (r > .5)): lim = .86 * np.sqrt(max(1 - (max(L[i, 2], 0) / D['up']) ** 2, .02)); Q[i, :2] *= min(lim / r[i], 1)
    free = (s >= keep) & (r > .8) & (r < 1.04); over = max((L[free, 2] + 3.5).max(), 0) if free.any() else 0; k = np.clip((s - keep * .4) / .3, 0, 1); Q[:, 2] -= over * k * k * (3 - 2 * k)        # locks whose tip stands clear beside the crown may rise
    return O.C + Q[:, :1] * O.X + Q[:, 1:2] * O.F + Q[:, 2:] * O.U
