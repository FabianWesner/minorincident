"""A shirt's hem band under an apron that swings with the apron's panel: the panel's joints pull it off the shirt as a loop at the back of the waist (mrs-alvarez, depot-clerk, 29 Dec).
filmmotion/life/rig.ts took it for a small thing sitting on the panel; it takes only what lies on it now. A finished file needs no build:
  python3 tools/filmfig/kit/hem_back.py IN.glb OUT.glb      (without OUT.glb it only tells); the light versions have to be made again (light.sh), and the pack.
A piece that hangs on the skirt chains while half of it lies further than 3 cm from the panel gets the weights of the nearest place on cloth of its own kind that stands on the body."""
import os, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1])); sys.dont_write_bytecode = True
from kit.glbio import Glb
from kit.knee_ring import pieces

REACH, PANEL = .03, 200          # as in the rig: a thing sits on the panel within 3 cm; the panel's own parts have at least this many points


def back(g):
    """-> what got its weights back: (points, height from, to, median distance from the panel)"""
    names = g.names(); chain = np.array([n.startswith('skirt') for n in names]); told = []
    if not any(n.startswith('sashend') for n in names): return told          # no tied apron: what hangs far down a coat or a skirt belongs to it
    for _, prim, name in list(g.prims()):
        if name != 'figure' or '_SURFACE' not in prim['attributes']: continue
        a = prim['attributes']; P = g.get(a['POSITION']); F = g.raw(prim['indices']).reshape(-1, 3).astype(int); of = pieces(P, F); J = g.raw(a['JOINTS_0']).copy(); W = g.get(a['WEIGHTS_0']).copy(); S = g.get(a['_SURFACE']); used = np.zeros(len(P), bool); used[F] = True
        cloth = {k: tuple(np.round(np.median(S[(of == k) & used], 0), 3)) for k in np.unique(of[F])}; on = {k: np.flatnonzero((of == k) & used) for k in cloth}; share = {k: (W[i] * chain[J[i]]).sum(1) for k, i in on.items()}
        swing = [k for k in cloth if np.median(share[k]) > .3]; hosts = [k for k in swing if len(on[k]) >= PANEL]
        if not hosts: continue
        H = P[np.concatenate([on[k] for k in hosts])]
        for k in swing:
            if k in hosts: continue
            i = on[k]; far = float(np.median([np.linalg.norm(H - p, axis=1).min() for p in P[i]]))
            stand = [on[o] for o in cloth if o not in swing and cloth[o] == cloth[k] and share[o].max() < .02]
            if far <= REACH or not stand: continue
            T = np.concatenate(stand); near = T[[np.linalg.norm(P[T] - p, axis=1).argmin() for p in P[i]]]
            if np.median(np.linalg.norm(P[near] - P[i], axis=1)) >= far: continue
            every = np.flatnonzero(of == k); n2 = T[[np.linalg.norm(P[T] - p, axis=1).argmin() for p in P[every]]]
            g.raw(a['JOINTS_0'])[every] = J[n2]; g.raw(a['WEIGHTS_0'])[every] = g.raw(a['WEIGHTS_0'])[n2]; told.append((len(i), float(P[i, 1].min()), float(P[i, 1].max()), far))
    return told


def main():
    g = Glb(sys.argv[1]); told = back(g)
    for n, lo, hi, far in told: print(f'{sys.argv[1]}: piece of {n} points, {lo * 100:.1f} .. {hi * 100:.1f} cm high, {far * 100:.1f} cm from the panel it swung with')
    if not told: print(f'{sys.argv[1]}: nothing to do')
    elif len(sys.argv) > 2: part = sys.argv[2] + '.part'; g.save(part); os.replace(part, sys.argv[2])


if __name__ == '__main__': main()
