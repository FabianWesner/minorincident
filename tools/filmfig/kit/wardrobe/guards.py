"""Knee pads (kneepads.json) and the bandage round an arm (bandage.json). Both lie on what is worn there, or on the skin."""
import numpy as np
from .. import garment as G, plump, wear as W
from . import extras
from .sweater import follow, step, TAU


def kneepad(s, D):
    """padded plate over each knee, half width and half height in chest widths, with a hard cap (`cap`) and two straps behind the leg"""
    M = s.M; g = M.wide; k = M.J['shinL']; L = getattr(s, 'legs', None); on = L is not None and L.y1 > k[2] + .7 * g; m = D['mats']; rule = 'leg' if on else 'sock'
    S = s.tailor.on['leg'] if on else W.Surface(M.P, [f for f in M.b.faces if M.b.parts['leg'][f[0]] > .5 and M.P[f[0], 0] > 0]); w, h = np.array(D['half']) * g; mid = k[0] if not on else float(follow(L.at, np.linspace(0, TAU, 60, endpoint=False), np.full(60, float(L.t(k[2]))), 0.)[0][:, 0].mean()); hit = S.cast((mid, k[1] + 9 * g, k[2] + .04 * g), (0, -1, 0))
    if not hit: return
    for z in (-.62, .62):                                # round the back of the knee, their ends under the plate
        c = k + [0, 0, .04 * g + z * h]; P, N = W.girdle(S, c, (0, 0, 1), (0, 1, 0), seg=60, inside=False) if not on else follow(L.at, np.linspace(0, TAU, 60, endpoint=False), np.full(60, float(L.t(c[2]))), 0.); s.pair('kneepad_strap', *G.tape(S, P, N, .13 * g, 1.6, 4, .9, True), m['strap'], rule=rule)
    round_ = lambda u, v: (u * w * (1 - .16 * v * v) * (1 - .10 * max(-v, 0)), v * h)
    V, F = W.patch(S, hit[0], (w, h), .5 * w, D['thick'] * g, n=(20, 20) if s.film else (7, 8), dome=.04 * g); s.pair('kneepad', V, F, m['mat'], rule=rule, sub=1 if s.film else 0)
    if D.get('cap'): K = W.Surface(V, F); c = K.cast((hit[0][0], hit[0][1] + 5 * g, hit[0][2]), (0, -1, 0)); s.pair('kneepad_cap', *W.patch(K, c[0], (.70 * w, .66 * h), .45 * w, .35 * D['cap'] * g, n=(18, 18) if s.film else (6, 6), dome=.65 * D['cap'] * g), m['cap'], rule=rule, sub=1 if s.film else 0)


def proud(S, V, F, n, m, up):
    """the winding lifted wherever the skin (bulging muscles) still comes through its corners or the middle of its faces"""
    V = np.array(V, float); G = np.array([f for f in F if len(f) == 4]); c = np.repeat(V[:n * m].reshape(n, m, 3).mean(1), m, 0)
    for _ in range(4):
        d = np.zeros(len(V))
        for f, p in zip(G, V[G].mean(1)): q, k = S.near(p); h = up - (p - q) @ k; d[f] = np.maximum(d[f], h) if h > 0 else d[f]
        if not d.any(): break
        w = V[:n * m] - c; V[:n * m] += w / np.linalg.norm(w, axis=1, keepdims=True) * d[:n * m, None]
    return V


def bandage(s, D):
    """a strip wound round one arm: `place` = from, to (0 shoulder, 1 elbow, 2 wrist), `wraps` turns that overlap, `thick` in mm; `stain` = [place, angle, size in chest widths]"""
    M, film = s.M, s.film; mm = .001 / M.k; a0, a1 = D['place']; side = D['side']; n, m = (150, 96) if film else (2 * D['wraps'] + 1, 18); T = W.Surface(M.P, M.b.faces); q = np.linspace(0, 1, n); rows, C_ = [], []
    for a in a0 + (a1 - a0) * np.linspace(0, 1, 16): C, d, _ = M.arm(a); P, N = W.girdle(T, C, d, (0, 1, 0), seg=m); rows.append(np.concatenate([P, N], 1)); C_.append(C)
    R = np.array(rows); R = np.stack([[np.interp(q, np.linspace(0, 1, 16), R[:, i, c]) for c in range(6)] for i in range(m)], 1).transpose(2, 1, 0); th = np.arange(m) / m
    x = q[:, None] * D['wraps'] + th[None]; f = x % 1.; wave = .25 * np.sin(TAU * th * 3 + 5 * q[:, None]); up = (.55 + .45 * np.clip(f * 1.15, 0, 1) - .45 * step((f - .88) / .12) + .10 * wave) * D['thick'] * mm          # every turn lies half on the one before
    end = np.minimum(step(q / .05), step((1 - q) / .05))[:, None]; P = R[..., :3] + R[..., 3:] * (up * (.6 + .4 * end) + (0 if film else 1.6 * mm))[..., None]; c = np.array([np.interp(q, np.linspace(0, 1, 16), np.array(C_)[:, i]) for i in range(3)]).T; V, F = plump.skin(P, np.repeat(c, m, 0)); V = proud(T, V, F, n, m, (1.2 if film else 1.6) * mm); V, F = plump.inside(V, F, .7 * D['thick'] * mm); k = np.array([side, 1, 1]); name = 'LR'[side < 0]
    def put(n_, V, F, mat, **o): s.add(n_, V * k, F if side > 0 else extras.turned(F) if getattr(F, 'uv', None) is not None else [f[::-1] for f in F], mat, 'wrist', **o)
    put('bandage' + name, np.asarray(V), F, D['mats']['mat'])
    if D.get('stain') and film:
        a, b, r = D['stain']; C, d, _ = M.arm(a); S = W.Surface(V, F); u = np.cross(d, (0, 1, 0)); v = np.sin(b) * (u if u[0] > 0 else -u) + np.cos(b) * np.array([0, 1., 0]); h = S.cast(C + v * M.wide, -v); e = np.linspace(0, TAU, 14, endpoint=False); r = r * M.wide * (1 + .22 * np.sin(3 * e + 1) + .12 * np.sin(5 * e))
        if h: put('bandage_stain', *W.decal(S, h[0], np.stack([r * np.cos(e), .8 * r * np.sin(e)], 1), .25, .1, 5, n=60), D['mats']['stain'], host='bandage' + name)
    arm = (M.b.parts['arm'] > .5) & (np.sign(M.P[:, 0]) == side); A, _, _ = M.arm(np.linspace(a0, a1, 16)); near = np.min(np.linalg.norm(M.P[:, None] * k - A[None], axis=2), 1) < 1.6 * M.girth; e0, e1 = (A[-1] - A[0]) / np.linalg.norm(A[-1] - A[0]), np.linalg.norm(A[-1] - A[0]); t = ((M.P * k - A[0]) @ e0) / e1; s.back.append(arm * near * step(t / .1) * step((1 - t) / .1) * 1.2 * mm)


kneepads, bandages = extras.family('kneepads.json', kneepad), extras.family('bandage.json', bandage)
