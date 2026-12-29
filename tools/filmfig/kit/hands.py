"""Finger nails for every body, and the fingers' share of the triangles.

All bodies have the same points, so the middle of a nail is a point number: it lies in the same place on the kid and on the giant."""
import numpy as np
from . import mat as M, wear
from .part import Piece, Result

#          point under the nail, last and last but one part of the finger, half width as a share of the finger's radius
NAILS = dict(thumb=(5197, 284, 285, .62), index=(5494, 282, 283, .60), middle=(5476, 272, 279, .62), ring=(5523, 275, 274, .62), little=(5545, 276, 286, .62))
MAN = .0143, 1.55 / 839          # radius of the index finger on the man, and the unit in which wear.patch thinks


def part(b, k): return np.array([v for v in np.flatnonzero(b.co[:, 0] > 0) if k in b.vsets[v]])


def nails(b, film, colors, sick=0.):
    """five nails a hand: short, rounded, slightly domed; they ride on the finger tips"""
    V, F, n = [], [], 0; N = b.normals()
    for at, tip, prev, w in NAILS.values():
        q = part(b, tip); c = b.co[q].mean(0); t = c - b.co[part(b, prev)].mean(0); t /= np.linalg.norm(t); d = b.co[q] - c; r = float(np.percentile(np.linalg.norm(d - (d @ t)[:, None] * t, axis=1), 80)); u = MAN[1] * r / MAN[0]
        surf = wear.Surface(b.co / u, b.faces); o = N[at] - (N[at] @ t) * t; o /= np.linalg.norm(o); mid = surf.cast((c + t * ((b.co[at] - c) @ t) + o * 3 * r) / u, -o)[0]          # straight above the middle of the finger
        v, f = wear.patch(surf, mid, (w * r / u, w * r / u * 1.15), 2.8, .7, up=t, n=(8, 8) if film else (6, 6), dome=.6); V.append(v * u); F += [tuple(i + n for i in g) for g in f]; n += len(v)
    V = np.vstack(V); skin, lip = M.srgb(colors['skin']), M.srgb(colors['lip']); tone = skin * .70 + lip * .13 + M.srgb('#e6cdc4') * .17; tone = tone * (1 - .55 * sick) + M.srgb('#4a4230') * .55 * sick; R = Result(mats=dict(nail=dict(cloth='nail', color=colors.get('nail', hexed(tone)))))
    for s, side in ((1, 'L'), (-1, 'R')): R.pieces.append(Piece('nail' + side, V * [s, 1, 1], F if s > 0 else [g[::-1] for g in F], 'nail', sub=1, reduce=.45, density=1.5))
    return R


def hexed(c): c = np.asarray(c, float); c = np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055); return '#' + ''.join(f'{int(round(255 * x)):02x}' for x in np.clip(c, 0, 1))


def tips(b):
    """1 on the last two parts of every finger: their outline is seen against ground and clothes"""
    k = {q for _, a, c, _ in NAILS.values() for q in (a, c)}; w = np.array([float(bool(s & k)) for s in map(set, b.vsets)]); return np.clip(b.smooth_field(w, 2), 0, 1)
