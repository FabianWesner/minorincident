"""A finished figure with an apron: the shirt below the tied band and below the hanging ends of the bow is drawn in, and what is left of it behind the bib, as wardrobe/apron.py does it since the band draws it in. No build needed; the light versions have to be made again (light.sh).
    python3 kit/drawn_in.py IN.glb OUT.glb [millimetres, 10]
The band is found by itself: the ring of cloth round the hips that stands out furthest where the panel begins (first joints of the panel's chains)."""
import json, struct, sys
import numpy as np


def behind(P, F, on, lo):
    """how far a corner of the shirt lies behind the bib: 0 beside it, 1 where it also covers two of three places a finger's breadth further. The bib is the piece that covers most of the front above the band"""
    key = np.unique(np.round(P * 5e4).astype(int), axis=0, return_inverse=True)[1].ravel(); up = np.arange(key.max() + 1)
    def root(i):
        while up[i] != i: up[i] = up[up[i]]; i = up[i]
        return i
    for a, b, c in key[F]: up[root(a)] = root(b); up[root(b)] = root(c)
    own = np.array([root(i) for i in key]); f = F[on[F].all(1) & (P[F, 1].min(1) > lo - .02) & (P[F, 1].max(1) < lo + .30) & (P[F, 2].mean(1) > .03)]; Q = P[f][:, :, :2]; Z = P[f][:, :, 2]; e, g = Q[:, 1] - Q[:, 0], Q[:, 2] - Q[:, 0]; D = e[:, 0] * g[:, 1] - e[:, 1] * g[:, 0]; ok = np.abs(D) > 1e-10; f, Q, Z, e, g, D = (v[ok] for v in (f, Q, Z, e, g, D)); of = own[f[:, 0]]
    def over(q, me):                                     # pieces in front of a point, seen from the front
        o = q[:2] - Q[:, 0]; u = (o[:, 0] * g[:, 1] - o[:, 1] * g[:, 0]) / D; v = (e[:, 0] * o[:, 1] - e[:, 1] * o[:, 0]) / D; z = Z[:, 0] * (1 - u - v) + Z[:, 1] * u + Z[:, 2] * v - q[2]; return set(of[(u >= 0) & (v >= 0) & (u + v <= 1) & (z > .0005) & (z < .045) & (of != me)])
    I = np.flatnonzero(on & (P[:, 1] > lo) & (P[:, 1] < lo + .30) & (P[:, 2] > .03)); H = [over(P[i], own[i]) for i in I]; n = {}
    for h in H:
        for k in h: n[k] = n.get(k, 0) + 1
    wide = {k: np.ptp(P[own == k, 0]) for k in n}; n = {k: c for k, c in n.items() if .08 < wide[k] and np.ptp(P[own == k, 2]) < .12}          # neither strap nor shirt
    w = np.zeros(len(P))
    if not n: return w
    bib = max(n, key=n.get)
    for i, h in zip(I, H):
        if bib in h: w[i] = np.mean([bib in over(P[i] + d, own[i]) for d in ([.011, 0, 0], [-.011, 0, 0], [0, .011, 0])]) * 1.5
    return np.minimum(w, 1)


def main(src, out, deep=10.):
    b = bytearray(open(src, 'rb').read()); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); names = [j['nodes'][i]['name'] for i in j['skins'][0]['joints']]; life = j['scenes'][0]['extras']['life']; life = json.loads(life) if isinstance(life, str) else life
    kinds = {5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
    def view(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; d = np.dtype(kinds[a['componentType']]); w = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]; return np.ndarray((a['count'], w), d, b, 28 + n + v.get('byteOffset', 0) + a.get('byteOffset', 0), (v.get('byteStride', d.itemsize * w), d.itemsize))
    top = [c['nodes'][0][1] for c in life['chains'] if c['name'].startswith('skirt')]
    if not top: raise SystemExit('no panel, no apron')
    other = [i for i, q in enumerate(names) if q.startswith(('arm', 'fore', 'hand', 'skirt', 'sash'))]; M = []; tie = [i for i, q in enumerate(names) if q.startswith('sash')]; E = []
    for m in j['meshes']:
        for p in m['primitives']:
            if j['materials'][p['material']]['name'].startswith(('hair', 'eye', 'teeth', 'skin')): continue
            a = p['attributes']; P = view(a['POSITION']); M.append((P, ~(np.isin(view(a['JOINTS_0']), other) & (view(a['WEIGHTS_0']) > .02)).any(1), view(p['indices']).reshape(-1, 3).astype(int))); E.append(P[(np.isin(view(a['JOINTS_0']), tie) & (view(a['WEIGHTS_0']) > .3)).any(1)])
    A = np.vstack([P[on] for P, on, _ in M]).astype(float); near = A[np.abs(A[:, 1] - top[0] - .03) < .05]; back = near[near[:, 2] < -.03]; turn = lambda Q: np.arctan2(Q[:, 0], Q[:, 2]); far = lambda Q: np.hypot(Q[:, 0], Q[:, 2])
    # the band's two edges: the heights at which most points of the back lie
    h = np.round(back[:, 1], 3); v, c = np.unique(h, return_counts=True); edge = v[c >= .5 * c.max()]; lo, hi = edge.min(), edge.max()
    if not .02 < hi - lo < .06: raise SystemExit(f'no band found: {lo:.3f} .. {hi:.3f}')
    band = A[(A[:, 1] > lo - .001) & (A[:, 1] < hi + .001)]; k = np.linspace(-np.pi, np.pi, 61); s = turn(band); rim = np.array([far(band[np.abs(np.angle(np.exp(1j * (s - q)))) < .2]).max() for q in k]); moved = 0; E = np.vstack(E).astype(float)[:, :2]
    for P, on, F in M:
        Q = P[:].astype(float); r = far(Q); w = np.clip(1 - (np.abs(Q[:, 1] - (lo + hi) / 2) - (hi - lo) / 2) / .012, 0, 1); near = np.flatnonzero(on & (Q[:, 2] < -.03) & (Q[:, 1] < hi)) if len(E) else []; w[near] = np.maximum(w[near], [np.clip(1 - (np.hypot(*(E - Q[i, :2]).T).min() - .012) / .022, 0, 1) for i in near]); w = w * on; w = w * (r < np.interp(turn(Q), k, rim) - .009) * (r > .03); w = np.maximum(w, behind(Q, F, on, hi)); w = w * w * (3 - 2 * w); moved += int((w > .5).sum()); P[:, [0, 2]] = (Q[:, [0, 2]] * (1 - w * deep / 1000 / np.maximum(r, 1e-6))[:, None]).astype('f4')
    open(out, 'wb').write(b); print(f'band {lo * 100:.1f} .. {hi * 100:.1f} cm high; {moved} points below it, the bow and the bib drawn in by {deep:.0f} mm')


if __name__ == '__main__': main(*sys.argv[1:3], *map(float, sys.argv[3:4]))
