"""Hair that lies on the head as an area of flat tufts, the same ones as the beard: the wreath of a bald man. It hangs on the measured ears, not on heights in a table.
A style with the field `wreath` = dict(front, top, low, back, body, layers ...): front = degrees before the ear where it starts, recede = how many degrees further back at its upper end, top/low = [[t, d], ...] with t 0 at the ear's front, 1 at the middle of the back;
top counts from the ear's upper end, low from its lower end, in heights eye to chin, down positive. wavy = how uneven the upper edge is, in the same heights; fade < 1 stretches it, so the hair thins out upwards instead of ending on a line; two numbers = at the side and at the back. ramp = over how many mm of a head of 190 the hair rises to its full height; relief as in groom_beard: it lies in locks. behind 1: it goes on under the back of the ear, so that no open edge of it stands beside the ear. shadow = how far (heights eye to chin) the shade of thin hair on the skin runs out on both sides of the edge, default none. across = dict(n, from, to, y, root, fan, w, h, bow, mess): strands combed over the bald top, from the wreath over his left ear to the other side, in the hair map of groom.py; y = from the foremost to the hindmost, root = where they leave the wreath (y), fan = how wide they start there, share of their width on top, h = height over the skin in head radii. swell = how the body rises from its edge (default .6: at once, 1.2: slowly, and the locks in it begin only further in). All else as in the layer table of groom.beard."""
import numpy as np
from mathutils.bvhtree import BVHTree
from . import groom as G, groom_beard


class Ears:
    """where the ears of this head are: front, back (degrees from the face), top, low (as Marks.v), and how far the head itself stands out there"""
    def __init__(self, K):
        V = np.asarray(K.V); a, v, r = np.abs(K.az(V)), K.v(V), self.wide(K, V); q = (v < -.38) & (v > -.75) & (a > 60) & (a < 135); self.fit = np.polyfit(a[q], r[q], 2) if q.sum() > 5 else [r.max()]; self.front = getattr(K, 'ear', None) or 78.
        e = (a > self.front) & (a < 140) & (v > -.40) & (v < .7) & (r > 1.10 * self.head(a)); self.top, self.low = (float(v[e].min()), float(v[e].max())) if e.any() else (-.1, .4); self.back = float(a[e].max()) if e.any() else 110.
    @staticmethod
    def wide(K, P): return np.hypot(P[:, 0], P[:, 1] - K.axis)
    def head(self, a): return np.polyval(self.fit, np.clip(a, 60, 135))


def share(K, E, W):
    """signed distance to the edge of the wreath in metres, > 0 inside"""
    top, low = np.array(W['top'], float).T, np.array(W['low'], float).T; start = E.front - W.get('front', 6)
    def behind(P):                                          # points on the back of the ear and on the skull under it: the ear hides them from outside
        q = (np.abs(K.az(P)) > E.front + .74 * (E.back - E.front)) & (np.abs(K.az(P)) < E.back + 4); d = ((P[q][:, None] - V_[None]) ** 2).sum(2); q[q] = hid[d.argmin(1)]; return q
    if W.get('behind'): V_ = np.asarray(K.V); a_ = np.abs(K.az(V_)); z = (a_ > E.front - 4) & (a_ < E.back + 8) & (K.v(V_) > E.top - .15) & (K.v(V_) < E.low + .15); hid = ~K.outer()[z]; V_ = V_[z]
    fade = np.broadcast_to(W.get('fade', 1.), 2)
    def s(P):
        a, v, r = np.abs(K.az(P)), K.v(P), E.wide(K, P); t = np.clip((a - E.front) / (180 - E.front), 0, 1); x = np.radians(K.az(P)); wavy = W.get('wavy', 0.) * (np.sin(5 * x + 1) + .8 * np.sin(11 * x + 2.3) + .6 * np.sin(23 * x) + (.7 * np.sin(41 * x + .7) + .6 * np.sin(67 * x + 2) if fade[0] != fade[1] else 0)) / 1.6; k = np.minimum((v - E.top - np.interp(t, *top) + wavy) * np.interp(t, (.35, .65), fade), np.interp(t, *low) + E.low - v) * K.U; k = np.minimum(k, np.radians(a - start - W.get('recede', 16) * np.clip((E.top - v) / .36, 0, 1) ** 1.5 - 2 * np.sin(v * 47) * np.sin(v * 19 + 1)) * r)
        burn = W.get('burn', .10); k = np.where((a < E.back - 2) & ~(behind(P) if W.get('behind') else False), np.minimum(k, (E.top + np.where(a < E.front + 2, burn, .03) - v) * K.U), k); return np.where((a > E.front - 2) & (a < E.back) & (v > E.top - .06), np.minimum(k, 1.06 * E.head(a) - r), k)      # the shell of the ear stays bare
    return s


def comb(K, E, W):
    """back over the ear, down at the nape"""
    def c(P): a = K.az(P); t = np.clip((np.abs(a) - E.front) / (180 - E.front), 0, 1); b = np.sign(a) * (W.get('sweep', 1.1) * (1 - G.sm(t / .75)) + .12 * (1 - t)); r = np.radians(a); return G.unit(np.stack([b * np.cos(r), b * np.sin(r), -np.ones(len(P))], 1))
    return c


def build(K, D, level=0):
    """-> Mesh, Ears, share"""
    W = D['wreath']; E = Ears(K); s = share(K, E, W); mm = K.U / 190; wide, thin = ((1, 1), (1.7, 1.6), (2.8, 2.4))[level]; seen = K.outer(); V_ = np.asarray(K.V); a_ = np.abs(K.az(V_)); seen = seen | ((a_ > E.front) & (a_ < E.back + 12) & (K.v(V_) > E.top - .1) & (K.v(V_) < E.low + .1)) if W.get('behind') else seen; F = [f for f in K.F if all(seen[i] for i in f)]
    both = lambda P: s(P) / (mm * W.get('ramp', 9)); way = comb(K, E, W); rel = W.get('relief'); near_ = both(np.asarray(K.V)) > -1.; lump = groom_beard.lumps(np.asarray(K.V)[near_], way, rel[0] * mm) if rel else None
    T = dict(swell=W.get('swell', .6), relief=(lambda q: 1 + rel[1] * (lump(q) - .5) * (np.clip(both(q), 0, 1) if W.get('swell') else 1)) if rel else None, tone=D['tone'], tint=W.get('tint', (.3, .4)), keep=W.get('keep', .8), body=W.get('body', 6.), strands=W.get('strands', 45), plate=W.get('plate', .3), grain=W.get('grain', 16.) * wide, inset=W.get('inset', .15), layers=[{**y, 'gap': y['gap'] * wide, 'w': y['w'] * thin} for y in W['layers']])
    M, R = G.beard_mesh(K.V, F, T, mm, both, way, D.get('seed', 3))
    if rel: at = np.cumsum([0] + [len(q) for q in M.C]); g = 1 + rel[2] * (lump(np.asarray(R)) - .5); M.C[:] = [c * g[a:b, None] for c, a, b in zip(M.C, at, at[1:])]
    return M, E, s


def across(H, skin, D, M, level=0):
    """a few long strands over the bald top: flat ropes that lie on the real skin, rooted in the wreath on one side, thin at the other; the light versions have fewer and wider ones"""
    A = D['wreath']['across']; rng = np.random.default_rng(A.get('seed', 5)); n = max(2, round(A['n'] * (1, .5, .3)[level])); wide = (1, 1.7, 2.6)[level]; me = A.get('mess', .12); t = np.linspace(0, 1, 40); y0, y1 = A['y']
    for k in range(n):
        u = (k + .5 + rng.uniform(-.3, .3)) / n; e = rng.uniform(1 - 2 * me, 1 + .3 * me); y = y0 + (y1 - y0) * u; x = A['from'] + (A['to'] - A['from']) * e * t; r0 = A.get('root', y0 * .5 + y1 * .5); Y = r0 + (y - r0) * (A.get('fan', .3) + (1 - A.get('fan', .3)) * G.sm(t / .45)) * (1 - .3 * t) + A.get('bow', .1) * np.sin(np.pi * t) * (1 + rng.normal(0, me)) + rng.normal(0, me * .5) * t ** 2 + me * .12 * np.sin(t * rng.uniform(5, 9) + rng.uniform(0, 6)); d = H.dir(x, Y); w = A['w'] * H.hr * wide * rng.uniform(.65, 1.35) * np.minimum(1, .45 + 3 * t) * (1 - G.sm((t - .55) / .45)) + 2e-4; th = np.minimum(w * .55, A['h'] * H.hr)
        r = np.array([(lambda h, s: s if h[0] is None or h[3] > 1.15 * s else h[3])(skin.ray_cast(H.c.tolist(), q.tolist(), .6), float(H.r(a, b))) for q, a, b in zip(d, x, Y)]); r = np.convolve(np.pad(r, 2, mode='edge'), np.ones(5) / 5, 'valid'); P = H.c + d * (r + th * .34 + H.hr * (.012 * (k % 2) - .05 * (1 - G.sm(t / .08))))[:, None]
        l = dict(P=P, w=w, th=th, rings=(16, 9, 6)[level], sides=(4, 2, 2)[level], twist=0, panel=2 + k % 2, closed=0, m={}); V, N, UV, F, tv, fl = G.tube(H, l); M.add(V, N, UV, F, G.tint(D, .25 + .5 * tv, rng.normal(0, 1)), fl, keep=.6)


def near(K, E): return lambda V: (np.abs(K.az(V)) > E.front - 2) & (np.abs(K.az(V)) < E.back + 6) & (K.v(V) > E.top - .08)
