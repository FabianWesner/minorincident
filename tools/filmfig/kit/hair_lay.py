"""How the hair lies as a whole: python3 kit/hair_lay.py FILE.glb ...   Numbers to compare with finished figures, no pass or fail.
The rule for short hair: every lock runs from the crown to its end at one height over the skull, neighbours turn the same way, its root lies under the lock above and only the tips lift; few broad locks and some narrow ones;
the outline is round, widest at the ears or cheeks, no flat top and no upright walls. Locks that arch up and down again tear the shape into lumps, roots in the open look like a pine cone, equal locks side by side like a blind."""
import os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from kit import hair_ends as E
from kit.glbio import Glb
CELL = 3                                                    # degrees between two rays


def surface(path, low=-5, round_=(75, 285)):
    """rays from outside to the middle of the skull, sides and back: how far out the hair is (head radii), which way it runs"""
    g = Glb(path); eye = g.joints()['eyeL'] * 100; T, W, H = [], [], []
    for m, p, n in g.prims():
        a = p['attributes']; P = np.asarray(g.get(a['POSITION']), float) * 100 - [0, eye[1], 0]; F = np.asarray(g.get(p['indices'])).reshape(-1, 3).astype(int); F = F[P[F].min(1)[:, 1] > -20]; hair = n.startswith('hair_') and '_FLOW' in a
        T.append(P[F]); H.append(np.full(len(F), hair)); W.append(np.asarray(g.get(a['_FLOW']), float)[F].mean(1) if hair else np.zeros((len(F), 3)))
    T, W, H = np.concatenate(T), np.concatenate(W), np.concatenate(H); P = T[H].reshape(-1, 3); top = np.percentile(P[:, 1], 99.5); c = np.array([0, top * .28, eye[2] * .45 + np.percentile(P[:, 2], 2) * .55]); A, B, C = T[:, 0] - c, T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]
    az, el = np.radians(np.arange(*round_, CELL)), np.radians(np.arange(low, 84, CELL)); r = np.full((len(az), len(el)), np.nan); way = np.zeros((*r.shape, 3)); hit = np.zeros(r.shape, bool)
    for i, a in enumerate(az):
        for j, e in enumerate(el):
            d = np.array([np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e)]); h = np.cross(d, C); det = (B * h).sum(1); ok = np.abs(det) > 1e-9; f = np.where(ok, 1 / np.where(ok, det, 1), 0); u = f * (-A * h).sum(1); q = np.cross(-A, B); v = f * (q @ d); t = f * (C * q).sum(1); k = np.where(ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > 3))[0]
            if len(k): k = k[t[k].argmax()]; r[i, j], hit[i, j], way[i, j] = t[k] / (top - c[1]), H[k], W[k]
    step = np.concatenate([np.abs(np.diff(r, axis=0))[hit[1:] & hit[:-1]], np.abs(np.diff(r, axis=1))[hit[:, 1:] & hit[:, :-1]]]); way /= np.linalg.norm(way, axis=2, keepdims=True).clip(1e-9); turn = np.degrees(np.arccos((way[1:] * way[:-1]).sum(2).clip(-1, 1)))[hit[1:] & hit[:-1]]
    return np.percentile(step, 95), np.percentile(turn, 90)


def outline(path):
    """from behind and from the side: share of the height that is an upright wall, width 4 cm under the top as share of the widest, height of the widest place over the eyes (cm)"""
    P = np.vstack([p[np.unique(F)] for p, F, h in E.head(path)[0] if h]); out = []
    for x in (P[:, 0], P[:, 2]):
        y = P[:, 1]; top = np.percentile(y, 99.7); ys = np.arange(max(y.min(), -14), top, 1.); W = np.array([np.ptp(np.percentile(x[k], (2, 98))) if (k := np.abs(y - h) < 1.2).sum() > 4 else 0 for h in ys]); out.append((np.mean(W > .95 * W.max()), np.interp(top - 4, ys, W) / W.max(), ys[W.argmax()]))
    return out


if __name__ == '__main__':
    for f in sys.argv[1:]:
        s, t = surface(f); b, q = outline(f)
        print(f"{os.path.basename(f)[:-4]:24s} steps between locks {s:.3f} head radii, neighbours turn {t:.0f} degrees (worst twentieth, worst tenth) | " + ' | '.join(f"{n}: upright {w:.0%}, under the top {u:.0%} wide, widest {y:.0f} cm over the eyes" for n, (w, u, y) in (('back', b), ('side', q))))
