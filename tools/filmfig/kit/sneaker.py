"""Low street shoe with a chunky sole. Local sheet pixels: x lateral (+ = outer side of the left foot), d forward from the ankle, y = row.
D: upper rows (y, back, front, half width heel, ball), sole (back, front, heel, ball), ground, top (row of the sole edge), toe (d of the cap line),
lace rows (first, last, count) or None, style 'panels' | 'plain'. Panels, stitches and wear are film pieces baked onto the upper."""
import numpy as np
from . import wear as W, garment as G
from .shape import smooth_lerp, catmull
from .shoe import outline, stack


def build(D, film=False):
    seg = 120 if film else 48 if not W.LOW else 28; U = np.array(D['upper'], float); out = []; ys = np.linspace(U[:, 0].min(), U[:, 0].max(), 40 if film else 9); rows = np.c_[ys, smooth_lerp(ys, U[:, 0], U[:, 1:])][::-1]; V, F = stack(rows, seg); dip = D.get('dip', 6.)      # the collar is lower at the ankle than at the heel
    k = np.clip((U[:, 0].max() - V[:, 2]) / np.ptp(U[:, 0]), 0, 1) ** 2; V[:, 2] += k * dip * np.exp(-((V[:, 1] - 4) / 26) ** 2); S = W.Surface(V, F); P, H = W.thicken(V, F, -1.8, 1.8); out.append(('upper', 'base', P, H, 0))
    rim = V[-seg:]; N = rim - rim.mean(0); N[:, 2] = 0; N /= np.linalg.norm(N, axis=1, keepdims=True); out.append(('collar', 'trim', *W.tube(rim - N * .5, 3.0, 8, True, up=N), 1)); lin = np.vstack([rim - N * k for k in (2, 5, 8)]); lin[seg:, 2] += np.repeat([3, 14], seg); out.append(('lining', 'lining', lin, [(i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k) for i in range(2) for k in range(seg)], 0))
    g, t0 = D['ground'], D['top']; L = D['sole']; h = g - t0; toe = D['toe']
    # ---- sole with foxing line, toe bumper, lugs
    n = 200 if film else 72 if not W.LOW else 36; Q = outline(L, n, 2.5); nr = np.gradient(np.vstack([Q[-1], Q, Q[0]]), axis=0)[1:-1]; nr = np.stack([nr[:, 1], -nr[:, 0]], 1); nr /= np.linalg.norm(nr, axis=1, keepdims=True); nr = nr if (nr * (Q - Q.mean(0))).sum() > 0 else -nr
    prof = [(1, -3.4), (.97, -.6), (.60, .9), (.55, -.4), (.50, 1.), (.22, 1.4), (.06, .6), (0, -2.2), (-.02, -7)] if not W.LOW else [(1, -2.6), (.95, 0), (.56, .6), (.2, 1.3), (.02, .2), (-.02, -6)]; lug = np.zeros(n)
    for q in D.get('lugs', np.arange(L[0] + 14, L[1] - 10, 21)): lug = np.maximum(lug, np.exp(-(np.abs(Q[:, 1] - q) / 1.9) ** 4) * (np.abs(nr[:, 0]) > .5))
    lift = D.get('toe_up', 7.) * np.clip((Q[:, 1] - (L[1] - 34)) / 30, 0, 1) ** 1.6; slope = D.get('slope', 7.) * np.clip((Q[:, 1] - L[0]) / (L[1] - L[0]), 0, 1); SV = []
    for s, o in prof:
        q = Q + nr * o; y = t0 + slope * (1 - s) - lift * (1 - s) * .9 + s * (h) ; y = y - np.where(s > .9, lift * .28, 0)
        if s > .6: q = q - nr * (3.6 * lug)[:, None]
        SV.append(np.c_[q, y])
    SV = np.vstack(SV); m = len(prof); SF = [(i * n + k, (i + 1) * n + k, (i + 1) * n + (k + 1) % n, i * n + (k + 1) % n) for i in range(m - 1) for k in range(n)]; c = len(SV); mid = (L[0] + L[1]) / 2; SV = np.vstack([SV, [[0, mid, g]], [[0, mid, t0 + 2]]]); SF += [(c, k, (k + 1) % n) for k in range(n)] + [(c + 1, (m - 1) * n + (k + 1) % n, (m - 1) * n + k) for k in range(n)]; out.append(('sole', 'sole', SV, SF, 0))
    # ---- toe cap (real) and panels (film)
    cap = lambda P: (toe - (P[:, 2] - t0) * .12 + 3 * np.sin(np.clip(np.abs(P[:, 0]) / 40, 0, 1) * 3) * 0) - P[:, 1]
    if D.get('style') == 'panels':
        a, b = G.trim(V, F, cap, fair=2); out.append(('toecap', 'cap', *W.thicken(a, b, .1, 2.6), 0))
    if film and D.get('style') == 'panels':
        a0 = D.get('stay', 40.)
        def heel(P): return P[:, 1] - (L[0] + 34 + (t0 - P[:, 2]) * -.55)
        def heelband(P): d = P[:, 1] - (L[0] + 34 + (t0 - P[:, 2]) * -.55); return np.maximum(-d, d - 11)
        def top(P): return P[:, 2] - (U[:, 0].min() + 16 + 7 * np.clip((P[:, 1] + 10) / 40, 0, 1))
        def quarter(P): x, d, y = P.T; w = y - (t0 - 23 + 4 * np.sin((d - 40) * .16) - 10 * np.clip((d - toe + 26) / 20, 0, 1)); return np.maximum(np.maximum(-w, d - toe + 1), 44 - d + (t0 - y) * .5)
        for f, mt, th, tag in ((top, 'main', 1.6, 'upper'), (heelband, 'main', 2.0, 'upper'), (heel, 'cap', 1.6, 'upper'), (quarter, 'main', 2.0, 'upper')):
            a, b = G.trim(V, F, f, fair=5); out.append((f'pn@{tag}', mt, *W.thicken(a, b, .1, th), 0))
            for l in G.loops(b):
                if len(l) < 14: continue
                q, nn = a[l], W.normals(a, b)[l]; T = np.roll(q, -1, 0) - np.roll(q, 1, 0); T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-6); i = np.cross(nn, T); q = q + i * 2.6 + nn * th; ok = q[:, 2] < t0 + 1; q, nn = q[ok], nn[ok]
                if len(q) > 6 and np.linalg.norm(np.diff(q, axis=0), axis=1).max() < 30: out.append((f'st@{tag}', 'thread', *W.stitches(q, nn, 2.6, 1.6, .42, .2), 0))
        def side(P): x, d, y = P.T; w = y - (U[:, 0].min() + 26 + (d - 20) * .12); return np.maximum(np.maximum(-w, d - 46 + (t0 - y) * .7), -d - 14 + (t0 - y) * .6)
        a, b = G.trim(V, F, side, fair=5); out.append(('pn@upper', 'accent', *W.thicken(a, b, .1, 1.0), 0)); q = [S.near((s * 46, toe + 2 - (y - t0) * .12, y)) for s in (1,) for y in np.linspace(t0 - 24, t0, 8)]
    if D.get('style') == 'plain' and film:
        a, b = G.trim(V, F, cap, fair=3); out.append(('st@upper', 'thread', *W.stitches(a[max(G.loops(b), key=len)][:0].reshape(-1, 3) if False else np.array([h[0] + h[1] * .3 for h in [S.near((s, toe, y)) for s, y in zip(np.linspace(-44, 44, 40), t0 - 4 - 60 * (1 - (np.linspace(-1, 1, 40)) ** 2))]]), np.array([S.near((s, toe, y))[1] for s, y in zip(np.linspace(-44, 44, 40), t0 - 4 - 60 * (1 - (np.linspace(-1, 1, 40)) ** 2))]), 2.8, 1.8, .45, .2), 0))
    # ---- tongue, eyelet stays, laces
    if not D.get('lace'): return out
    y0, y1, cnt = D['lace']; far = L[1] + 60; inst = [h for h in (S.cast((0, far, y), (0, -1, 0)) for y in np.linspace(y0 + 4, U[:, 0].min() + 2, 6)) if h]; tp = [h[0] + h[1] * 1.2 for h in inst]; e = tp[-1]; d = tp[-1] - tp[-2]; d /= np.linalg.norm(d); d = d * .75 + np.array([0, 0, -.6]); tp += [e + d * D.get('tongue', 14) * .55, e + d * D.get('tongue', 14)]; tn = [h[1] for h in inst] + [inst[-1][1]] * 2; w = D.get('tongue_w', 17.)
    out.append(('tongue', 'cap', *W.ribbon(tp, tn, 2 * w, 5, 26, prof=[(-w, .3), (-w * .94, 3.2), (-w * .5, 4.8), (0, 5.4), (w * .5, 4.8), (w * .94, 3.2), (w, .3), (w * .5, -.8), (-w * .5, -.8)], width_prof=[(0, .72), (.5, .95), (.8, 1.08), (.93, .95), (1, .55)]), 1)); ts = W.Surface(*out[-1][2:4]); ey = {}
    for s in (1, -1):
        pts = []
        for y in np.linspace(y0, y1, cnt): x = s * np.interp(y, [min(y0, y1), max(y0, y1)], D.get('gap', (20, 17))); pts.append(S.cast((x, far, y), (0, -1, 0)) or S.near((x, 60, y)))
        ey[s] = pts; q = [h[0] + h[1] * .1 for h in pts]; q = [q[0] + (q[0] - q[1]) * .55] + q + [q[-1] + (q[-1] - q[-2]) * .5]; out.append((f'stay{s}', 'main', *W.ribbon(q, [pts[0][1]] + [h[1] for h in pts] + [pts[-1][1]], 13, 2.4, 20), 1))
        for h in pts: nn = h[1]; u = np.cross(nn, [1, 0, 0]); u /= np.linalg.norm(u); w_ = np.cross(nn, u); a = np.linspace(0, 2 * np.pi, 14, endpoint=False); out.append(((f'st@stay{s}'), 'metal', *W.tube(h[0] + nn * 2.7 + 2.9 * (np.cos(a)[:, None] * u + np.sin(a)[:, None] * w_), 1.0, 6, True, up=nn), 0)) if film else None
    def lace(a, b, lift):
        c = (a[0] + b[0]) / 2; h = ts.cast(c + np.array([0, 50, -40.]), (0, -.78, .625)); mid = (h[0] if h else c) + np.array([0, .7, -.7]) * (1.6 + lift); q1, q2 = a[0] * .55 + mid * .45 + a[1] * 2.6, b[0] * .55 + mid * .45 + b[1] * 2.6; r = D.get('lace_r', 2.7)
        return W.tube(catmull(np.array([a[0] + a[1] * .6, a[0] + a[1] * 3.4, q1, mid, q2, b[0] + b[1] * 3.4, b[0] + b[1] * .6]), 18), r, 8, up=(0, .7, -.7), flat=.8)
    for i in range(cnt - 1): out.append(('lace', 'lace', *lace(ey[1][i], ey[-1][i + 1], .6), 0)); out.append(('lace', 'lace', *lace(ey[-1][i], ey[1][i + 1], 3.2), 0))
    out.append(('lace', 'lace', *lace(ey[1][0], ey[-1][0], .4), 0)); return out
