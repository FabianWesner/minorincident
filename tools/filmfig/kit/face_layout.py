"""First rough layout of a head with a free mouth line on the male base head: which vertex goes where on skull, lips, lids and ears.
kit/face_sculpt.py then lays everything on the smooth surface. (The heroine's closed mouth uses kit/face.py.)"""
import numpy as np
from .shape import smooth_lerp, relax, catmull
from .face import MID, HeadSurface, eye_dir, on_ball, lid_columns

EYE_SRC = np.array([.0456, -.0890, 1.6254])


def rim(M, key, t):
    """mouth line from the middle (t=0) to the corner (t=1) -> x, depth, row. M[key] = (half width, row mid, row corner, depth mid, depth corner, power)"""
    h, y0, y1, d0, d1, p = M[key]; a = t * np.pi / 2; c = np.maximum(np.cos(a), 0) ** p; return h * np.sin(a), d1 + (d0 - d1) * np.maximum(np.cos(a), 0) ** M.get('round', .85), y1 + (y0 - y1) * c


def head(b, D, to_m, to_px):
    H = HeadSurface(D['skull']); src = b.src; n = len(src); neck = b.verts('neck')
    ids = np.unique(np.r_[b.verts('socket', 'lid', 'ear', 'skull', 'nose', 'jaw', 'mouthbag'), neck]); bag = set(b.verts('eyebag', only=True).tolist()); ids = np.array([i for i in ids if i not in bag])
    rest = b.co.copy(); detail = np.full(n, D.get('detail', .25)); hard = {}
    def put(v, x, d, y, w=1.):
        m = to_m(np.array([x, d, y], float)); hard[v] = (m, w)
        if b.mir[v] != v: hard[b.mir[v]] = (m * [-1, 1, 1], w)
    zm, zs_ = np.array(D['zmap'], float), np.array(D['zmap_side'], float); lidskin = set(v for cols in lid_columns(b) for c in cols for v in c[:5]); E = D['eye']; M = D['mouth']
    # 1 skull, cheeks, jaw on the section surface
    skin = b.verts('skull', 'jaw', 'socket'); q = src[skin]; zs = np.linspace(1.4684, 1.792, 30); ws, fr, bk = [], [], []; sk = src[b.verts('skull', 'jaw', only=True)]
    for z in zs: s = sk[np.abs(sk[:, 2] - z) < .011]; ws.append(np.abs(s[:, 0]).max()); fr.append(s[:, 1].min()); bk.append(max(s[:, 1].max(), .02))
    ws, fr, bk = (np.interp(q[:, 2], zs, a) for a in (ws, fr, bk)); side = -.03
    phi = np.arctan2(q[:, 0] / ws, np.where(q[:, 1] < side, (side - q[:, 1]) / (side - fr), (side - q[:, 1]) / (bk - side))); f = np.clip((np.abs(phi) - .30) / .6, 0, 1); f = f * f * (3 - 2 * f)
    y = smooth_lerp(q[:, 2], zm[:, 0], zm[:, 1]) * (1 - f) + smooth_lerp(q[:, 2], zs_[:, 0], zs_[:, 1]) * f; T = H.at(phi, y); mx = src[b.border('jaw', 'mouthbag'), 0].max()
    for v, t, fi, yy in zip(skin, T, phi, y):
        if src[v, 0] < -1e-6 or b.vsets[v] & {47, 48, 49, 45, 28, 6} or v in lidskin or yy > np.interp(abs(fi), *D['jaw_limit']): continue
        if 9 < t[0] and np.linalg.norm(t - [E['x'], E['d'], E['y']]) < E['r'] + D.get('eye_free', 6): continue      # free slopes round the eye
        if abs(src[v, 2] - 1.538) < .030 and src[v, 0] < mx * 1.8 and src[v, 1] < -.10: continue          # the lips decide here
        put(v, *t, .08 if abs(fi) < np.pi / 2 else .05)
    for v, (d, yy) in zip(MID['chin'], D['chin']): put(v, 0, d, yy, 3)
    # 2 nose of the base, scaled as one piece; bulb rounds it into a ball, tip = extra reach forward
    N = D['nose']; (d0, y0), (d1, y1) = N['root'], N['base']
    for v in b.verts('nose'):
        x, yy, z = src[v]
        if x < -1e-6: continue
        u = (1.6226 - z) / (1.6226 - 1.5655); lift = -yy - (.1463 + (.1527 - .1463) * np.clip(u, 0, 1)); ring = bool(b.vsets[v] & {44, 27}); k = np.exp(-((u - N.get('at', .6)) / .32) ** 2) * np.clip(lift / .014, 0, 1); uu = u + N.get('up', 0) * np.clip(lift / .02, 0, 1)
        put(v, x * N['wide'] * (1 + N.get('bulb', 0) * k), d0 + (d1 - d0) * u + lift * N['out'] + N.get('tip', 0) * k, y0 + (y1 - y0) * uu, .15 if ring else 2.); detail[v] = detail[b.mir[v]] = 1
    # 3 lips round the free mouth line
    corner = [v for v in b.border('jaw', 'mouthbag') if 44 in b.vsets[v]][0]; xc = src[corner, 0]
    for key, other, lip, up in (('up', 44, 'lip_up', -1), ('lo', 46, 'lip_lo', 1)):
        for v in b.border('skull' if other == 44 else 'jaw', 'mouthbag'):
            if v == corner: continue
            nx = [j for j in b.nb[v] if other in b.vsets[j] and not b.vsets[j] & {47, 48}]
            if not nx: continue
            t = max(min(src[v, 0] / xc, 1.), 0) ** M.get('spread', .8); p = np.array(rim(M, key, t)); e = 1e-3; g = np.array(rim(M, key, min(t + e, 1))) - np.array(rim(M, key, max(t - e, 0))); o = np.array([-g[2], 0, g[0]]) * up; o /= np.linalg.norm(o)
            o = o + [t ** 6 * .6, 0, up * t ** 4]; o /= np.linalg.norm(o)
            col = b.straight(v, nx[0], 5); k = 1 - (.35 if up < 0 else .6) * t ** 3
            for c, (ex, fw) in zip(col, M[lip]): put(c, p[0] + o[0] * ex * k if src[v, 0] > 1e-5 else 0, p[1] + fw * k - abs(o[0]) * ex * .4, p[2] + o[2] * ex * k, 2)
    h, _, yc, _, dc, _ = M['up']; put(corner, h + .3, dc - 1, yc, 3)
    # 4 lids on the ball
    c = np.array([E['x'], E['d'], E['y']]); R = E['r']; up, lo = lid_columns(b)
    for cols, curve, off in ((up, E['upper'], E['upper_off']), (lo, E['lower'], E['lower_off'])):
        pts = src[[k[0] for k in cols]]; s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]; s /= s[-1]; C = catmull(curve, s); a = np.stack(eye_dir(C[:, 0], C[:, 1], R), 1)
        tg = np.gradient(a, axis=0); tg /= np.linalg.norm(tg, axis=1, keepdims=True); nrm = np.stack([-tg[:, 1], tg[:, 0]], 1) * (1 if cols is up else -1)
        for e, col in enumerate(cols):
            if cols is lo and e in (0, len(cols) - 1): continue
            env = np.sin(np.pi * e / (len(cols) - 1)) ** .5
            for (ex, dr), v in zip(off, col):
                ex = ex * (.45 + .55 * env); g = a[e] + nrm[e] * ex / R
                if e in (0, len(cols) - 1): g = a[e] + np.array([(-1 if e == 0 else 1) * ex * .8 / R, 0])
                put(v, *on_ball(c, g[0], g[1], R + dr), 3)
    # 5 ears
    A = D['ear']; ev = b.verts('ear'); p = src[ev]; lo_, hi_ = p[p[:, 0] > 0].min(0), p[p[:, 0] > 0].max(0)
    for v in ev:
        if src[v, 0] <= 0: continue
        u = (src[v] - lo_) / (hi_ - lo_); put(v, A['x0'] + (A['x1'] - A['x0']) * u[0] - A['low_in'] * (1 - u[2]), A['front'] + (A['back'] - A['front']) * u[1], A['low'] + (A['top'] - A['low']) * u[2], .05 if 44 in b.vsets[v] else 1.); detail[v] = detail[b.mir[v]] = 1
    for v in b.verts('mouthbag', only=True): detail[v] = .7
    for i in neck:
        if b.vsets[i] & {46, 44, 29}: continue
        rest[i] = b.neck[i]; hard[i] = (b.neck[i], .3)
    b.co[ids] = relax(ids, b.nb, rest, detail, hard); b.symmetrize(); px = to_px(b.co)
    held = set(v for cols in (up, lo) for c_ in cols for v in c_[:2]); held |= {b.mir[v] for v in held}
    # 7 back of the socket; skin never inside the ball
    for sgn in (1, -1):
        cc = c * [sgn, 1, 1]; bg = [i for i in bag if src[i, 0] * sgn > 0]; v = src[bg] - EYE_SRC * [sgn, 1, 1]; v /= np.linalg.norm(v, axis=1, keepdims=True); fwd = np.minimum(-v[:, 1], .3); lat = np.stack([v[:, 0], v[:, 2]], 1)
        lat *= (np.sqrt(1 - fwd ** 2) / np.maximum(np.linalg.norm(lat, axis=1), 1e-9))[:, None]; px[bg] = cc + np.stack([lat[:, 0], fwd, -lat[:, 1]], 1) * (R + .6)
        so = np.array([i for i in b.verts('socket', 'skull', 'jaw', 'lid') if src[i, 0] * sgn > 0 and i not in held]); r = np.linalg.norm(px[so] - cc, axis=1); px[so] = cc + (px[so] - cc) * np.maximum((R + D.get('clear', 1.)) / r, 1)[:, None]
    use = np.r_[ids, list(bag)]; b.co[use] = to_m(px[use]); return H
