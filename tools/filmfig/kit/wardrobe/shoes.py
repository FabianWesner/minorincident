"""Shoes of every kind on every foot. The builders (kit/sneaker.py, kit/shoe.py) draw in their own units; here the shoe gets the width and
length of the body's own table (`shoe` in bodies.json), the height of its ankle and the place and direction of its foot. Numbers: shoes.json"""
import json
import numpy as np
from pathlib import Path
from .. import sneaker, slipper, shoe as high, tables
from .sweater import step

FILE = Path(__file__).with_suffix('.json'); ANKLE = 66.     # height of the ankle joint the tables were drawn for


def unshod(D):
    """the sides without a shoe, 1 left, -1 right: one that was lost, or both of somebody who goes barefoot (`"cut": "bare"`)"""
    return (1, -1) if D.get('cut') == 'bare' else {'left': (1,), 'right': (-1,)}.get(D.get('lost'), ())


def barefoot(s):
    """no shoes at all: the skin of both feet stays, and moves like a foot in a shoe"""
    M = s.M; s.shoe_top = M.J['footL'][2] * 1.05; s.bare |= (M.b.parts['leg'] > .5) & (M.P[:, 2] > 1.6 * M.J['footL'][2])


def shoes(s, D):
    M = s.M; at, out, w, l = M.foot(); kx, kd = w / D['width'], l / D['length']; kz = -M.J['footL'][2] / D.get('ankle', ANKLE) * D.get('tall', 1.); c, n = np.cos(out), np.sin(out); s.shoe = NS_(D, kz)
    lift = lambda z: z
    if D.get('bed'):                                     # an open shoe: the padding rises to the foot, whatever height the body has its heel at; rubber and top stay where they are
        P = M.P[(M.b.parts['leg'] > .5) & (M.P[:, 2] > .5 * M.J['footL'][2])]; heel = (lambda q: q[q[:, 1] < q[:, 1].min() + .10 * np.ptp(q[:, 1]), 2].max())(P) - .003 / M.k; bed = (D['bed'] - D['ground']) * kz; high_ = (D['ground'] - 776) * -kz
        lift = lambda z: np.where(z > bed, z * heel / bed, heel + (z - bed) * (high_ - heel) / (high_ - bed)) if heel < bed else z
    for name, mat, V, F, sub in {'shoe': high.shoe, 'slipper': slipper.build}.get(D.get('build'), sneaker.build)(D, s.film):
        name, _, host = name.partition('@'); V = np.asarray(V, float) * [kx, kd, 1]; V[:, 2] = (V[:, 2] - D['ground']) * kz; V[:, 2] = V[:, 2] if name == 'sole' else lift(V[:, 2]); s.pair('shoe_' + name, np.stack([V[:, 0] * c + V[:, 1] * n + at[0], -V[:, 0] * n + V[:, 1] * c + at[1], V[:, 2]], 1), F, D['mats'][mat], host='shoe_' + host if host else None, rule='foot', sub=sub)
    gone = (*unshod(D), 0)[0]
    if gone: s.pieces = [q for q in s.pieces if not (q.rule == 'foot' and np.sign(q.V[:, 0].mean()) == gone)]
    if gone and not any(q[0] == 'socks' for q in s.outfit): s.bare |= (M.b.parts['leg'] > .5) & (np.sign(M.P[:, 0]) == gone) & (M.P[:, 2] > 1.6 * M.J['footL'][2])      # a bare foot
    top = (min(r[0] for r in D['upper']) - D['ground']) * kz; s.shoe_top = top; s.clad |= (M.b.parts['leg'] > .5) & (M.P[:, 2] > top * .72) & (np.sign(M.P[:, 0]) != (gone or 9)) & (not D.get('open')); from . import trousers; trousers.tuck_shoes(s); s.hides.append((M.b.parts['leg'] > .5) & (M.P[:, 2] > top * .72) if not D.get('open') else (M.b.parts['leg'] > .5) & covered(M, at, c, n, w, l))


def covered(M, at, c, n, w, l):
    """skin of the foot below the dome of a slipper, and what would stand out at its sides"""
    q = M.P * np.where(M.P[:, :1] < 0, [-1, 1, 1], [1, 1, 1]) - [at[0], at[1], 0]; x, f = q[:, 0] * c - q[:, 1] * n, q[:, 0] * n + q[:, 1] * c; return (M.P[:, 2] > M.J['footL'][2]) & ((f > .45 * l) | (np.abs(x) > .40 * w) & (f > .20 * l))


def NS_(D, k): return dict(D=D, k=k)


def skin(s, W_):
    """the foot inside the shoe moves with it"""
    from .sweater import shoe_weights
    P = s.M.P; on = (s.M.b.parts['leg'] > .5) * step((P[:, 2] - s.shoe_top * 1.15) / (-s.shoe_top * .3)); V = shoe_weights(s, np.abs(P) * [1, 0, 0] + P * [0, 1, 1]); left = P[:, 0] > 0
    for j in W_: W_[j] = W_[j] * (1 - on) + (V[j[:-1] + 'L'] * on * (left if j[-1] == 'L' else ~left) if j[:-1] in ('foot', 'toe', 'shin') else 0)
    return W_


def wear(s, name='sneaker', **over):
    D = {**tables.load(FILE)[name], **over}
    if D.get('build') == 'sandal': from . import sandals; sandals.make(s, D); return s
    barefoot(s) if name == 'bare' else shoes(s, {**tables.load(FILE)[name], **over}); return s
