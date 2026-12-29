"""High-top sneaker with a chunky lugged sole, toe cap, panels, tongue, eyelets and laces as geometry.
Local sheet pixels: x lateral (+ = outer side of the left foot), d forward from the ankle, y down."""
import numpy as np
from . import wear
from .wear import cut, thicken, Surface, tube, ribbon, stitches, patch
from .eyes import merge
from .shape import smooth_lerp, catmull


def outline(row, seg, p=2.35):
    db, df, wh, wb = row; a = np.linspace(0, 2 * np.pi, seg, endpoint=False); c, s = np.cos(a), np.sin(a); m, L = (db + df) / 2, (df - db) / 2
    d = m + L * np.sign(c) * np.abs(c) ** (2 / p); u = np.clip((d - db) / (df - db), 0, 1); w = wh + (wb - wh) * (u * u * (3 - 2 * u)) ** .8
    w = w - 2.2 * np.exp(-((u - .42) / .16) ** 2)                      # waist of the foot
    return np.stack([np.sign(s) * np.abs(s) ** (2 / p) * w, d], 1)


def stack(rows, seg):
    """rows (y, dback, dfront, hw heel, hw ball) -> open tube of outlines"""
    V = np.vstack([np.c_[outline(r[1:], seg), np.full(seg, r[0])] for r in rows]); n = len(rows)
    return V, [(i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k) for i in range(n - 1) for k in range(seg)]


def shoe(D, film=False):
    """returns [(name, material, V, F, subdiv)]"""
    seg = 96 if film else 48 if not wear.LOW else 32; U = np.array(D['upper'], float); out = []
    ys = np.unique(np.r_[np.linspace(U[0, 0], U[-1, 0], 26 if film else 13), U[:, 0]]) if film else np.linspace(U[:, 0].min(), U[:, 0].max(), 10)
    rows = np.c_[ys, smooth_lerp(ys, U[:, 0], U[:, 1:])][::-1]         # from the sole up
    V, F = stack(rows, seg); S = Surface(V, F); top = U[:, 0].min(); low = U[:, 0].max()
    P, G = thicken(V, F, -1.6, 1.6); out.append(('upper', 'red', P, G, 1))
    # collar: soft padded rim, dark lining
    rim = V[-seg:]; Nr = rim - rim.mean(0); Nr /= np.linalg.norm(Nr, axis=1, keepdims=True)
    out.append(('collar', 'red', *tube(rim + Nr * -.3, 2.1, 8, True, up=Nr), 1))
    lin = np.vstack([rim * 1 - Nr * k for k in (1.5, 4, 6)] ); lin[seg:, 2] += np.repeat([2, 12], seg)
    out.append(('lining', 'lining', lin, [(i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k) for i in range(2) for k in range(seg)], 0))
    # toe cap, heel counter
    tc = D['toe']; C = cut(V, F, [((0, tc, 800), (0, -1, .28))]); out.append(('toecap', 'cap', *thicken(C[0], C[1], .1, 2.2), 1))
    C = cut(V, F, [((0, -14, 800), (0, 1, .35)), ((0, 0, 781), (0, 0, -1))]); out.append(('heel', 'red2', *thicken(C[0], C[1], .1, 1.3), 1))
    C = cut(V, F, [((0, tc + 1, 800), (0, 1, -.28)), ((0, -14, 800), (0, -1, -.35)), ((0, 0, 801), (0, 0, -1))]); out.append(('foxing', 'red2', *thicken(C[0], C[1], .1, 1.1), 1))
    # sole
    L = D['sole']; prof = [(848, -2.5), (846, 0), (834, .8), (826.5, .6), (824.4, -.5), (822, .7), (817, .4), (815.4, -3)] if wear.LOW else [(848, -3.), (847, -.8), (843, .2), (834, .8), (826.5, .6), (825, -.5), (823.6, -.5), (822, .7), (817.5, .5), (815.8, -.8), (815.4, -4)]
    n = 160 if film else 72 if not wear.LOW else 44; Q = outline(L, n, 2.5); nr = np.gradient(np.vstack([Q[-1], Q, Q[0]]), axis=0)[1:-1]; nr = np.stack([nr[:, 1], -nr[:, 0]], 1); nr /= np.linalg.norm(nr, axis=1, keepdims=True)
    if (nr * (Q - Q.mean(0))).sum() < 0: nr = -nr
    notch = np.zeros(n)
    for k in D['notches']: notch = np.maximum(notch, np.exp(-(np.abs(Q[:, 1] - k) / 1.5) ** 4) * (np.abs(nr[:, 0]) > .45))
    fr = (Q[:, 1] > L[1] - 14) | (Q[:, 1] < L[0] + 10)
    for k in (-12, 0, 12): notch = np.maximum(notch, np.exp(-(np.abs(Q[:, 0] - k) / 1.4) ** 4) * fr)
    arch = np.clip(1 - (np.abs(Q[:, 1] - 26) / 17) ** 6, 0, 1); SV = []
    for y, o in prof:
        q = Q + nr * o; yy = np.full(n, float(y))
        if y > 834: q = q - nr * (3.2 * notch)[:, None]; yy = np.minimum(yy, yy - arch * (y - 836) * .95)
        SV.append(np.c_[q, yy])
    SV = np.vstack(SV); m = len(prof); SF = [(i * n + k, (i + 1) * n + k, (i + 1) * n + (k + 1) % n, i * n + (k + 1) % n) for i in range(m - 1) for k in range(n)]
    ctr = len(SV); SV = np.vstack([SV, [[0, 30, 846]], [[0, 30, 815.6]]]); SF += [(ctr, k, (k + 1) % n) for k in range(n)] + [(ctr + 1, (m - 1) * n + (k + 1) % n, (m - 1) * n + k) for k in range(n)]
    out.append(('sole', 'sole', SV, SF, 0))
    # tongue: follows the instep and stands above the collar
    inst = [S.cast((0, 160, y), (0, -1, 0)) for y in (797, 788, 779, 770, 761, 753)]; tp = [h[0] + h[1] * .4 for h in inst] + [np.array([0, inst[-1][0][1] + 2.5, 741]), np.array([0, inst[-1][0][1] + 4.5, 731])]
    tn = [h[1] for h in inst] + [np.array([0, 1, -.2])] * 2
    sect = [(-13, .3), (-12.2, 2.6), (-7, 3.6), (0, 4.1), (7, 3.6), (12.2, 2.6), (13, .3), (7, -.6), (-7, -.6)]
    out.append(('tongue', 'red', *ribbon(tp, tn, 26, 4, 24, prof=sect, width_prof=[(0, .75), (.5, 1), (.93, 1.12), (1, .92)]), 1))
    lab = tp[-2]; ts = Surface(*out[-1][2:4]); out.append(('label', 'cap', *patch(ts, lab + [0, 5, -1], (7, 4), 1.5, 1., n=(6, 4)), 1))
    # facings, eyelets, laces
    ey = {}
    for s in (1, -1):
        pts = []
        for i, y in enumerate(np.linspace(794, 753, 5)):
            x = s * np.interp(y, [753, 794], [15.5, 14]); h = S.cast((x, 160, y), (0, -1, 0)) or S.near((x, 60, y)); pts.append(h)
        ey[s] = pts; path = [h[0] + h[1] * .1 for h in pts]; path = [path[0] + (path[0] - path[1]) * .5] + path + [path[-1] + (path[-1] - path[-2]) * .55]
        out.append((f'facing{s}', 'red2', *ribbon(path, [pts[0][1]] + [h[1] for h in pts] + [pts[-1][1]], 9, 1.6, 20), 1))
        for h in pts:
            n_ = h[1]; u = np.cross(n_, [1, 0, 0]); u /= np.linalg.norm(u); w = np.cross(n_, u); a = np.linspace(0, 2 * np.pi, 14, endpoint=False)
            out.append(('eyelet', 'metal', *tube(h[0] + n_ * 1.9 + 2.1 * (np.cos(a)[:, None] * u + np.sin(a)[:, None] * w), .75, 6, True, up=n_), 0))
    TS = ts
    def lace(a, b, lift):
        c = (a[0] + b[0]) / 2; h = TS.cast(c + np.array([0, 60, -30.]), (0, -.894, .447)); mid = (h[0] if h else c) + np.array([0, .8, -.5]) * (1.2 + lift)
        q1, q2 = a[0] * .55 + mid * .45 + a[1] * 2.0, b[0] * .55 + mid * .45 + b[1] * 2.0
        return ribbon([a[0] + a[1] * .8, a[0] + a[1] * 2.6, q1, mid, q2, b[0] + b[1] * 2.6, b[0] + b[1] * .8], [a[1], a[1], (a[1] + [0, .5, -.4]), [0, .8, -.6], (b[1] + [0, .5, -.4]), b[1], b[1]], 4.6, 1.7, 22)
    for i in range(4):
        out.append(('lace', 'lace', *lace(ey[1][i], ey[-1][i + 1], .4), 1)); out.append(('lace', 'lace', *lace(ey[-1][i], ey[1][i + 1], 1.7), 1))
    out.append(('lace', 'lace', *lace(ey[1][4], ey[-1][4], .6), 1))
    # pull tab
    hb = S.near((0, -60, top + 8)); q = hb[0]
    out.append(('tab', 'red2', *ribbon([q + [0, -.5, 14], q + [0, -1.2, 2], q + [0, -5.5, -9], q + [0, -3.5, -16], q + [0, 2.5, -13], q + [0, 3.5, -2]], [(0, -1, 0), (0, -1, 0), (0, -.9, -.3), (0, 0, -1), (0, .9, -.3), (0, 1, 0)], 11, 1.6, 20), 1))
    dot = S.near((40, 26, 797)); out.append(('badge', 'dark', *patch(S, dot[0], (4.2, 4.2), 3.5, 1.6, n=(6, 6)), 1))
    if film:
        def row(cuts_pts, o):
            hs = [S.near(p) for p in cuts_pts]; return stitches(np.array([h[0] + h[1] * o for h in hs]), [h[1] for h in hs], 2.4, 1.4, .36)
        for s in (1, -1):
            out.append(('st@upper', 'thread', *row([(s * 45, tc - 5 - (y - 800) * -.28, y) for y in np.linspace(785, 812, 12)], .3), 0))
            out.append(('st@heel', 'thread', *row([(s * 45, d, 783.5) for d in np.linspace(-20, -30, 6)] + [(s * 20, -45, 783.5), (s * 6, -45, 783.5)], 1.5), 0))
            out.append(('st@upper', 'thread', *row([(s * 40, d, top + 5) for d in np.linspace(-34, 34, 30)], .3), 0))
    return out
