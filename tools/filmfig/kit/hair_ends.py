"""Hair on the outline that ends like a board: python3 kit/hair_ends.py FILE.glb ... [show=OUT.png]
A judge stopped at "square blocky hair clumps standing off both sides of the head". Seen from 12 sides, everything that stands out from the round outline of the head (outline opened with a ball) is measured: how far it stands out,
and how wide the single lock there still is 0.7 cm before its end. A pointed lock is narrow there, a blunt end is as wide as the lock; many points side by side are no fault.
Second count, for the back and the top, which no outline shows: locks whose start or end lies open on the hair and is wide there, like a slat laid on. One to three pass, more is a fault."""
import os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as N
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from kit import proportions as K
from kit.glbio import Glb
STEP, HALF, BALL, DEPTH = .12, 42., 3.6, .7                # cm a pixel, half picture, ball that rolls inside the outline, where the width is taken
OUT, WIDE, ABOVE = 1.8, 2.6, 4.                            # stands out at least so far, is so wide near its end and lies so far over the eyes: a fault. Below that, tips hang over each other and look blunt from some side on every figure in play
SLAT, SLATS = 1.3, 3                                       # so wide at an open end (cm), and so many of them pass
VIEWS = [(a, e) for e in (8, 36) for a in (0, 35, -35, 90, -90, 180)]


def head(path):
    g = Glb(path); eye = g.joints()['eyeL'] * 100; L = []
    for m, p, name, P, S in K.pieces(g):
        if len(P) and S['head'].max() > .1: L.append((np.asarray(P, float) - [0, eye[1], 0], np.asarray(g.get(p['indices'])).reshape(-1, 3).astype(int), K.is_hair(g, m, name)))
    return L, [x for P, F, h in L if h for x in islands(P, F)]


def islands(P, F):
    """the single locks: triangles that hang together"""
    _, same = np.unique(P.round(2), axis=0, return_inverse=True); T = same.ravel()[F]; n = same.max() + 1; g = connected_components(coo_matrix((np.ones(len(T) * 2), (np.r_[T[:, 0], T[:, 1]], np.r_[T[:, 1], T[:, 2]])), (n, n)), False)[1][T[:, 0]]
    return [(P, F[g == i]) for i in np.unique(g)]


def mask(P, F, r, u, box=None):
    n = int(2 * HALF / STEP); y0, y1, x0, x1 = box or (0, n, 0, n); im = Image.new('1', (x1 - x0, y1 - y0)); d = ImageDraw.Draw(im); q = np.c_[(P @ r + HALF) / STEP - x0, (HALF - P @ u) / STEP - y0]; F = F[~((q[F].max(1) < 0).any(1) | (q[F].min(1) > [x1 - x0, y1 - y0]).any(1))]
    for t in F: d.polygon([tuple(q[i]) for i in t], fill=1, outline=1)
    return np.asarray(im)


def ends(L, locks, views=VIEWS):
    k = int(BALL / STEP); y, x = np.mgrid[-k:k + 1, -k:k + 1]; found = []; pics = []
    for a, e in views:
        A, E = np.radians([a, e]); r = np.array([np.cos(A), 0, -np.sin(A)]); u = np.array([-np.sin(A) * np.sin(E), np.cos(E), -np.cos(A) * np.sin(E)]); every = np.zeros((int(2 * HALF / STEP),) * 2, bool); hair = every.copy()
        for P, F, h in L:
            m = mask(P, F, r, u); every |= m; hair |= m if h else False
        far = N.distance_transform_edt(every); core = far > k; body = N.distance_transform_edt(~core) <= k; off = N.distance_transform_edt(~body) * STEP; lab, n = N.label(every & ~body); pics.append((every, body))
        for i, s in enumerate(N.find_objects(lab), 1):
            c = lab[s] == i; o = np.where(c, off[s], 0); top = o.max()
            if top < OUT or HALF - s[0].start * STEP < ABOVE or hair[s][c].mean() < .6: continue
            box = (s[0].start, s[0].stop, s[1].start, s[1].stop); best = None
            for P, F in locks:
                m = mask(P, F, r, u, box) & c
                if not m.any(): continue
                own = np.where(m, o, 0); t = own.max(); q = np.argwhere(own > t - DEPTH)
                if t < OUT or (o >= t)[~m].any() and N.binary_dilation(own > t - DEPTH, iterations=3)[c & ~m & (o > t)].any(): continue      # another lock goes on beyond its end: that one counts
                w = max(np.ptp(q @ [np.cos(z), np.sin(z)]) for z in np.linspace(0, np.pi, 12, endpoint=False)) * STEP; j = np.argwhere(own == t)[0]
                if w >= WIDE and HALF - (j[0] + box[0]) * STEP > ABOVE and (best is None or w > best['wide']): best = dict(view=(a, e), out=round(float(t), 1), wide=round(float(w), 1), at=[round(float((j[1] + box[2]) * STEP - HALF), 1), round(float(HALF - (j[0] + box[0]) * STEP), 1)])
            if best: found.append(best)
    return found, pics


def slats(path):
    """starts and ends of the thick locks that lie open on the hair and are wide there: [(width, 'start' or 'end', where)]"""
    g = Glb(path); eye = g.joints()['eyeL'] * 100; every = []; thick = []; out = []
    for m, p, n in g.prims():
        a = p['attributes']; P = np.asarray(g.get(a['POSITION']), float) * 100 - [0, eye[1], 0]; F = np.asarray(g.get(p['indices'])).reshape(-1, 3).astype(int); every.append(P[F[P[F].max(1)[:, 1] > -22]])
        if n.startswith('hair_solid') and '_SWAY' in a and P[:, 1].max() > 0: thick.append((P, F, np.asarray(g.get(a['TEXCOORD_0']), float)))
    T = np.concatenate(every); A, B, C = T[:, 0], T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]

    def covered(o, d):
        h = np.cross(d, C); det = (B * h).sum(1); ok = np.abs(det) > 1e-9; f = np.where(ok, 1 / np.where(ok, det, 1), 0); s = o - A; u = f * (s * h).sum(1); q = np.cross(s, B); v = f * (q @ d); t = f * (C * q).sum(1)
        return (ok & (u > -1e-6) & (v > -1e-6) & (u + v < 1 + 1e-6) & (t > .05)).any()
    for P, F, UV in thick:
        mid = np.array([0, np.percentile(P[:, 1], 99) * .35, (P[:, 2].max() + P[:, 2].min()) * .3])
        for _, f in islands(P, F):
            i = np.unique(f); v = UV[i, 1]
            if np.ptp(v) < .3: continue                     # what is left of a lock hidden under others
            for name, e in (('start', v.min()), ('end', v.max())):
                Q = P[i[np.abs(v - e) < .085]]; c = P[i[np.abs(v - e) < .02]].mean(0); ax = P[i[np.abs(v - e) < .3]].mean(0) - c; ax /= max(np.linalg.norm(ax), 1e-9); near = Q[(Q - c) @ ax < 1.]
                z = near - c; z = z - (z @ ax)[:, None] * ax; w = np.linalg.norm(z[:, None] - z[None], axis=2).max() if len(z) > 1 else 0
                if w < SLAT or c[1] < -2: continue
                d = c - mid; d /= np.linalg.norm(d); o = [near[np.argmax(near @ d)], *near[:6]]
                if np.mean([not covered(q + d * .1, d) for q in o]) >= .75: out.append((round(float(w), 1), name, c.round().astype(int).tolist()))
    return sorted(out, reverse=True)


if __name__ == '__main__':
    files = [a for a in sys.argv[1:] if '=' not in a]; show = dict(a.split('=', 1) for a in sys.argv[1:] if '=' in a).get('show'); bad = 0; rows = []
    for f in files:
        got, pics = ends(*head(f)); flat = slats(f); name = os.path.basename(f)[:-4]; bad += bool(got) or len(flat) > SLATS; got.sort(key=lambda g: -g['wide'] * min(g['out'], 4))
        print(('BAD  ' if got or len(flat) > SLATS else 'ok   ') + f'{name}: {len(got)} blunt ends on the outline, {len(flat)} open wide ends on the hair (up to {SLATS} pass)' + ''.join(f"\n       from {g['view'][0]}/{g['view'][1]}: stands out {g['out']} cm, still {g['wide']} cm wide at its end, {g['at'][0]} cm to the right and {g['at'][1]} cm over the eyes" for g in got[:8]) + (''.join(f'\n       {n} of a lock, {w} cm wide, at {c[0]} left, {c[1]} over the eyes, {c[2]} to the front' for w, n, c in flat[:8]) if len(flat) > SLATS else ''))
        rows.append(np.hstack([np.where(b, 90, np.where(e, 230, 0)).astype(np.uint8)[::3, ::3] for e, b in pics]))
    if show: Image.fromarray(np.vstack(rows)).save(show)
    sys.exit(bad > 0)
