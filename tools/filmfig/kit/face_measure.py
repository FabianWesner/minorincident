"""Three pictures of one head -> three cameras and one symmetric set of points in sheet pixels (x her left, d forward, y down).
No picture of a sheet is a true front: the figure called "front" is turned a little and the portrait a lot, so a row or column read off one
picture is wrong by several pixels. Here all three are solved together.

    cams, X, rep = measure(LANDMARKS, head=(0, 915, 155), portrait=dict(at=(900, 470), scale=3., yaw=40))
LANDMARKS: name -> (front x,y | side d,y | portrait x,y), None where hidden. Names end in L (person's left) or R; others lie on the middle line.
The front x is counted from the middle line of the figure on the sheet, portrait numbers are picture columns and rows."""
import numpy as np
np.seterr(all="ignore")          # the Mac's matrix library raises false alarms

side_of = lambda n: n[-1] if n[-1] in 'LR' else ''
key_of = lambda n: n[:-1] if n[-1] in 'LR' else n


def rot(yaw, pitch, roll):
    c, s = np.cos, np.sin
    Y = np.array([[c(yaw), s(yaw), 0], [-s(yaw), c(yaw), 0], [0, 0, 1]]); P = np.array([[1, 0, 0], [0, c(pitch), -s(pitch)], [0, s(pitch), c(pitch)]]); R = np.array([[c(roll), 0, -s(roll)], [0, 1, 0], [s(roll), 0, c(roll)]]); return R @ P @ Y


def project(cam, X, head):
    """points -> picture; cam = yaw, pitch, roll, scale, column, row, perspective"""
    yaw, pitch, roll, s, tx, ty, persp = cam; q = (X - np.asarray(head, float)) @ rot(yaw, pitch, roll).T; k = s / (1 - persp * q[..., 1] / 1000); return np.stack([q[..., 0] * k + tx, q[..., 2] * k + ty], -1)


def measure(M, head, portrait, tries=400):
    C = np.array(head, float); names = list(M); keys = list(dict.fromkeys(key_of(n) for n in names)); ix = np.array([keys.index(key_of(n)) for n in names]); sg = np.array([{'L': 1, 'R': -1}.get(side_of(n), 0) for n in names]); sc = (1., 1., portrait['scale'])
    seen = [np.array([M[n][v] is not None for n in names]) for v in range(3)]; Z = [np.array([M[n][v] for n in names if M[n][v] is not None], float) for v in range(3)]
    def res(p):
        c = p[:21].reshape(3, 7); X = p[21:].reshape(-1, 3)[ix] * np.stack([sg, 0 * sg + 1, 0 * sg + 1], 1); r = [((project(c[v], X[seen[v]], C) - Z[v]) / sc[v]).ravel() for v in range(3)]
        return np.concatenate([*r, [100 * (c[1][0] - np.pi / 2), 60 * c[1][1], 60 * c[1][2], 100 * (c[1][3] - 1), c[1][4] - C[1], 10 * (c[1][5] - C[2]), 100 * (c[0][3] - 1), *(c[:, 6] * [3, 30, 3]), 5 * c[0][2], 5 * c[2][2]]])
    X = np.tile([15, C[1] + 20, C[2] - 5], (len(keys), 1)); y = np.radians(portrait.get('yaw', 40)); cams = np.array([[.15, .05, 0, 1, 9, C[2], .1], [np.pi / 2, 0, 0, 1, C[1], C[2], 0], [y, .05, 0, portrait['scale'], *portrait['at'], .1]]); p = np.r_[cams.ravel(), X.ravel()].astype(float); l = 1.
    for _ in range(tries):
        r = res(p); J = np.array([(res(p + 1e-5 * e) - r) / 1e-5 for e in np.eye(len(p))]).T; A = J.T @ J; q = p + np.linalg.solve(A + l * np.diag(np.diag(A) + 1e-6), -J.T @ r); better = (res(q) ** 2).sum() < (r ** 2).sum()
        if better: done = np.abs(q - p).max() < 1e-7; p = q; l = max(l * .4, 1e-9)
        else: l *= 4; done = l > 1e8
        if done: break
    cams = p[:21].reshape(3, 7); X = p[21:].reshape(-1, 3); r = res(p)[:-12]; n = [int(s.sum()) for s in seen]; e = np.linalg.norm(r.reshape(-1, 2), axis=1); worst = max(zip(e, [(names[i], ('front', 'side', 'portrait')[v]) for v in range(3) for i in np.flatnonzero(seen[v])]))
    for i, k in enumerate(keys):
        if not (sg[ix == i] != 0).any(): X[i, 0] = 0
    return cams, dict(zip(keys, X)), dict(rms=float(np.sqrt((r ** 2).mean())), worst=worst, seen=n)


def report(cams, X, rep):
    np.set_printoptions(precision=2, suppress=True); print('yaw of front, side, portrait:', np.degrees(cams[:, 0]).round(1), ' portrait scale', round(cams[2, 3], 2), ' rms px', round(rep['rms'], 2), ' worst', round(rep['worst'][0], 2), rep['worst'][1])
    for k, x in X.items(): print(f'  {k:8}', x)
