"""What a dress needs beside the shirt (tops) and the skirt (lower) it is made of."""
import numpy as np
from . import sweater as S


def settle(t):
    """its skirt goes below the cardigan over it and comes out from under the hem, instead of standing through the hem where the seat is round"""
    for g in {id(l['sewn']): l['sewn'] for l in t.lines.values()}.values():
        for o in getattr(g, 'outer', None) or []:
            if 'skirt' not in getattr(g, 'on', {}) or not o.D.get('sleeve'): continue
            w = o.M.wide
            for q in t.pieces:
                if q.rule != 'skirt' or getattr(q, 'layer', g) is not g: continue
                k = 1 - S.step((q.V[:, 2] - o.T.y1 - .04 * w) / (.40 * w)); on = k > 0
                if on.any(): q.V[on] += (S.tucked(o.T, q.V[on], o.D.get('inner', 4.5) + .015 * w, True) - q.V[on]) * k[on][:, None]
