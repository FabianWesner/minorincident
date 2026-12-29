"""Plush slipper: flat sole, a soft roll round the heel, one padded top over the toes: it slopes down flat to a long toe and stands back from the edge of the sole. build(D, film) -> [(name, material, V, F, sub)] in the
units of kit/shoe.py: x to the outside, d forward, y down, sole on D['ground']."""
import numpy as np
from . import wear as W
from .shoe import outline, stack


def build(D, film):
    seg = 96 if film else 26; L = D['sole']; V, F = stack([(y, L[0] - o, L[1] + o, L[2] + o, L[3] + o) for y, o in [(853, -3), (852, .4), (850.5, 2), (845, 2.2), (843.6, 1.4), (842.8, -1), (842.3, -6), (842, -12)]], seg); n = len(V); V = np.vstack([V, [[0, 50, 853]], [[0, 50, 842.]]]); F += [(n, (k + 1) % seg, k) for k in range(seg)] + [(n + 1, n - seg + k, n - seg + (k + 1) % seg) for k in range(seg)]
    O = outline((L[0] + 5, L[1] - 9, L[2] - 6, L[3] - 6), seg); N = O - O.mean(0); N /= np.linalg.norm(N, axis=1, keepdims=True); ring = W.tube(np.c_[O, np.full(seg, 839.)], 4.8, 10 if film else 8, True, up=np.c_[N, 0 * N[:, 0]]); O2 = outline((L[0] + 9, L[1] - 9, L[2] - 9, L[3] - 9), seg); bed = (np.vstack([np.c_[O2, np.full(seg, 837.5)], [[0, 50, 836.]]]), [(seg, k, (k + 1) % seg) for k in range(seg)])
    nu, nv = (40, 44) if film else (12, 9); f1 = L[1] - 7; O3 = outline((L[0], f1, L[2] - 6, L[3] - 6), 4000); O3 = O3[O3[:, 0] > 0]; O3 = O3[np.argsort(O3[:, 1])]; w = lambda f: np.interp(f, O3[:, 1], O3[:, 0]); h = lambda f: (lambda u: (52 - 20 * u) * np.maximum(1 - u ** 4.5, 0) ** .5)(np.maximum(f - 40, 0) / (f1 - 40)); P = []
    for s in (np.arange(nv + 1) / nv) ** .85:
        for a in np.pi * np.arange(nu + 1) / nu:
            f0 = 10 + 44 * np.sin(a) ** 1.2; f = f0 + (f1 - f0) * np.sin(s * np.pi / 2); g = 1 + .03 * np.sin(np.pi * np.clip(s / .3, 0, 1)); c, z = np.cos(a), np.sin(a); P.append((np.sign(c) * np.abs(c) ** .75 * (w(f) + .5) * (.25 + .75 * g), f, 844 - h(f) * z ** .75 * g))
    P = np.array(P); G = [(j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i) for j in range(nv) for i in range(nu)]; G = G if W.normals(P, G)[nu // 2 + (nu + 1) * 3] @ [0, 0, -1] > 0 else [q[::-1] for q in G]
    return [('sole', 'sole', V, F, 0), ('plush', 'plush', *ring, 1), ('bed', 'bed', *bed, 0), ('dome', 'dome', *W.thicken(P, G, -4, 5), 1), ('plush', 'plush', *W.tube(P[:nu + 1] + [0, -1, 0], 3.6, 10, up=(0, 1, 0)), 1)]
