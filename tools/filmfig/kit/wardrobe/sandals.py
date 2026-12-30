"""Sandals (shoes.json, "build": "sandal"): a foot that is seen (body.bare_foot) on a thick sole of its own outline, with straps that lie on the skin.
`straps` = [share of the foot from the heel to the toes, lean forward at the top, width in shares of the shoe's length]; `heel` = height of the strap behind the ankle in shares of the ankle's height"""
import numpy as np
from .. import garment as G, wear as W
from .sweater import step, TAU


def foot(M, side=1):
    """skin of the left foot: its points, the way it points, heel and toe along it"""
    a, t = M.J['footL'], M.J['toeL']; f = np.array([t[0] - a[0], t[1] - a[1], 0.]); f /= np.linalg.norm(f); P = M.P[(M.b.parts['leg'] > .5) & (M.P[:, 0] > 0) & (M.P[:, 2] > 1.5 * a[2])]; low = P[P[:, 2] > .62 * a[2]]; s = (low - a) @ f; return a, f, np.array([f[1], -f[0], 0.]), P, low, s.min(), s.max()


def outline(low, a, f, r, more, n):
    """a smooth line round the sole of the foot, `more` outside it"""
    q = np.stack([(low - a) @ r, (low - a) @ f], 1); c = np.array([(q[:, 0].min() + q[:, 0].max()) / 2, (q[:, 1].min() + q[:, 1].max()) / 2]); e = np.linspace(0, TAU, 72, endpoint=False); d = np.stack([np.sin(e), np.cos(e)], 1); h = (q @ d.T).max(0) + more          # support lines: the hull, evenly spaced round it
    for _ in range(2): h = .5 * h + .25 * (np.roll(h, 1) + np.roll(h, -1))
    dh = (np.roll(h, -1) - np.roll(h, 1)) / (2 * TAU / 72); P = d * h[:, None] + np.stack([np.cos(e), -np.sin(e)], 1) * dh[:, None]; k = np.linalg.norm(np.diff(np.vstack([P, P[:1]]), axis=0), axis=1); s = np.r_[0, np.cumsum(k)]; u = np.linspace(0, s[-1], n, endpoint=False); P = np.vstack([P, P[:1]]); return np.stack([np.interp(u, s, P[:, i]) for i in (0, 1)], 1), c


def make(s, D):
    M, film = s.M, s.film; mm = .001 / M.k; a, f, r, P, low, s0, s1 = foot(M); l = s1 - s0; m = D['mats']; bed = float(np.quantile(low[:, 2][low[:, 2] > np.quantile(low[:, 2], .6)], .9)); n = 96 if film else 28; O, c = outline(low, a, f, r, D.get('rim', 4.) * mm, n)
    _, _, sw, sl = M.foot(); ow, ol = np.ptp(O[:, 0]) * 1.015, np.ptp(O[:, 1]) * 1.015; O = c + (O - c) * [max(1., .95 * sw / ow), max(1., .96 * sl / ol)]          # bare_foot is sized for the inside of a shoe; the sandal sole fills the body's shoe size
    place = lambda q, z: a * [1, 1, 0] + q[:, :1] * r + q[:, 1:] * f + np.outer(np.broadcast_to(z, len(q)), [0, 0, 1.]); inn = lambda k: c + (O - c) * k; bed = min(bed, -8 * mm)
    rows = [inn(.86), inn(.985), inn(1.0), inn(1.0), inn(.985), inn(1.015), inn(1.015), inn(.985), inn(.90), inn(.5)]; z = [0, 0, -.12 * -bed, -.52 * -bed, -.58 * -bed, -.64 * -bed, bed - 1.2 * mm, bed - 2.4 * mm, bed + .3 * mm, bed + .5 * mm]          # rubber below, a lip of leather above it, the bed inside
    V = np.vstack([place(q, y) for q, y in zip(rows, z)]); F = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(9) for j in range(n)]; k = len(rows) * n; V = np.vstack([V, place(c[None], bed + .5 * mm), place(c[None], 0.)]); F += [(9 * n + j, 9 * n + (j + 1) % n, k) for j in range(n)] + [((j + 1) % n, j, k + 1) for j in range(n)]; F = F if W.normals(V, F)[k][2] < 0 else [q[::-1] for q in F]
    def part(F_): use = sorted({v for q in F_ for v in q}); ix = {v: i for i, v in enumerate(use)}; return V[use], [tuple(ix[v] for v in q) for q in F_]
    under = [q for q in F if min(q) // n < 4 and max(q) // n <= 4 or k + 1 in q]; s.pair('shoe_sole', *part(under), m['sole'], rule='foot'); s.pair('shoe_bed', *part([q for q in F if q not in set(under)]), m['bed'], rule='foot')
    S = W.Surface(M.P, [q for q in M.b.faces if M.b.parts['leg'][q[0]] > .5 and M.P[q[0], 0] > 0]); wide = D['straps'][0][2] * l
    for at, lean, w in D['straps']:
        ax = f * np.cos(lean) + np.array([0, 0, 1.]) * np.sin(lean); mid = a + f * (s0 + at * l); near = low[np.abs((low - mid) @ f) < .08 * l]; o = near.mean(0); o = o + f * ((mid - o) @ f); Q, N = W.girdle(S, o, ax, (0, 0, -1), seg=56); s.pair('shoe_strap', *G.tape(S, Q, N, w * l, 2.6 * mm, 5, .6 * mm, True), m['strap'], rule='sock')
        i = 8; s.pair('shoe_buckle', *W.rbox(Q[i] + N[i] * 3.4 * mm, np.array([.30, .30, .30]) * w * l * .9, .12 * w * l, 3), m['metal'], rule='sock') if D.get('buckle') and at < .5 else None
    if D.get('heel'):
        o = a * [1, 1, 0] + [0, 0, a[2] * D['heel']]; Q, N = W.girdle(S, o, np.array([0, 0, 1.]) - .25 * f, f, seg=56); s.pair('shoe_strap', *G.tape(S, Q, N, .8 * wide, 2.4 * mm, 5, .6 * mm, True), m['strap'], rule='sock')
    from . import shoes; shoes.barefoot(s)
