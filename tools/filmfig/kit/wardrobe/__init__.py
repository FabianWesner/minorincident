"""Garments that fit every body. A piece is a function (tailor, numbers from a JSON file) that sews on a kit.body.Measure:

    outfit = [['sweater', {'cut': 'hoodie', 'hem': 'thigh'}], ['trousers', {'cut': 'jeans'}]]
    t = Tailor(Measure(load('child')), film=True, outfit=outfit); parts = [make(piece, table, t) for piece, table in outfit]

Numbers in the JSON files never name a body: heights are shares of the way from one landmark to another, distances count from the skin in
chest widths on top of the thickness of the cloth, everything drawn on the cloth is in garment units (kit/body.py).
Every piece brings its weight rule and says which skin it hides."""
from types import SimpleNamespace as NS
import numpy as np
from .. import wear as W


def mirror(V, F):
    H = W.Faces([tuple(f[::-1]) for f in F]); uv = getattr(F, 'uv', None); H.keep = getattr(F, 'keep', False)
    if uv is not None: i = np.cumsum([0] + [len(f) for f in F]); H.uv = np.vstack([uv[a:b][::-1] for a, b in zip(i[:-1], i[1:])])
    return np.asarray(V) * [-1, 1, 1], H


class Tailor:
    """collects pieces. rule = weight rule: 'trunk', 'sleeve' (left or right by its place), 'collar'; host = game piece that carries a film-only detail"""

    def __init__(self, M, film=True, outfit=()): self.M = M; self.film = film; W.LOW = not film; self.outfit = [tuple(q) for q in outfit]; self.given = set(); self.now = None; self.pieces = []; self.bold = 1.; self.hides = []; self.bare = np.zeros(len(M.P), bool); self.clad = np.zeros(len(M.P), bool); self.back = []; self.on = {}
    def add(self, name, V, F, mat, rule='trunk', host=None, sub=0): self.pieces.append(NS(name=name, V=np.asarray(V, float), F=F, mat=mat, rule=rule, host=host, sub=sub, line=self.now))
    def pair(self, name, V, F, mat, host=None, **k):
        for s, side in ((1, 'L'), (-1, 'R')): self.add(name + side, *((V, F) if s > 0 else mirror(V, F)), mat, host=host and host + side, **k)
    def seam(self, P, N, host, mat, both=False, **k):
        if self.film: q = W.stitches(P, N, 3.4 * self.bold ** .5, 2.2, .5 * self.bold, .3 * self.bold); (self.pair if both else self.add)('st', *q, mat, host=host, **k)
    def under(self): """metres the skin steps back below cloth that lies close"""; return np.max(self.back, 0) * self.M.k if self.back else np.zeros(len(self.M.P))
    def hidden(self): """skin nobody can see under all pieces so far, one flag per vertex of the body"""; return np.any(self.hides, 0) if self.hides else np.zeros(len(self.M.P), bool)


def rimmed(out, film):
    """outline of a patch pocket: the few rows of the game model lie close to the rim, so that only a thin rim catches the light of the edge"""
    r = lambda k: k if film else float(np.interp(abs(k), (0, .2, .34, .6, .67, 1), (0, .3, .42, .92, .93, 1)) * np.sign(k)); return lambda u, v: out(r(u), r(v))


class Layer:
    """one garment of the upper body with its own trunk, sleeves and surfaces; everything else belongs to the tailor"""

    def __init__(self, t, tag=''): self.tailor = t; self.tag = tag; self.on = {}
    def __getattr__(self, k):
        if k in ('tailor', 'tag', 'on'): raise AttributeError(k)
        return getattr(self.tailor, k)
    def add(self, name, V, F, mat, rule='trunk', host=None, sub=0): self.tailor.add(self.tag + name, V, F, mat, rule, host and self.tag + host, sub); self.tailor.pieces[-1].layer = self
    pair, seam = Tailor.pair, Tailor.seam


from .outfit import make, known, open_hats        # noqa: E402  the calls of figures/SCHEMA.md
