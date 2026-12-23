"""Fit the skin weights of the apron: lay it as cloth over the moving legs, then solve what mix of joints follows it best.

    ~/.venvs/3dpipeline/bin/python assets/skin.depot-clerk/drape.py poses.npz

poses.npz holds the joints' transforms per pose (m: pose, joint, 3, 4; names; heavy: how much each pose counts), read
off the workbench. The table goes to drape.json, by height and bearing.
"""

import json
from pathlib import Path
import sys

import numpy as np
from scipy.optimize import nnls
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
TABLE = HERE / "drape.json"
BONES = ["hip", "torso", "legR", "legL", "shinR", "shinL"]
YS = np.array([0.424, 0.455, 0.490, 0.525, 0.560, 0.595, 0.630, 0.665, 0.700, 0.740, 0.800, 0.955])
# A shin only ever helps its thigh, or the hem sticks out before the knee in every step.
MIX = np.eye(6)
MIX[4:, 2:4], MIX[4:, 4:] = np.eye(2) * 0.51, np.eye(2) * 0.49
AS = np.radians(np.linspace(-172, 172, 25))
if not TABLE.exists():
    # sculpt.py reads the table while it loads.
    TABLE.write_text(json.dumps({"bones": BONES, "y": YS.tolist(), "a": AS.tolist(), "w": np.full((len(YS), len(AS), 6), 1 / 6).tolist()}))
sys.path.insert(0, str(HERE))
import sculpt as body
from authored import step, unit


def main():
    d = np.load(sys.argv[1])
    names = d["names"].tolist()
    M = d["m"][:, [names.index(b) for b in BONES]]
    rows, cols = len(YS), len(AS)
    a, y = np.meshgrid(AS, YS)
    rest = np.array([body.apron_at(AS, np.full(cols, h)) for h in YS])
    hang = np.concatenate([rest, np.ones((rows, cols, 1))], 2)
    carried = np.einsum("pbij,rcj->pbrci", M, hang)
    # Above the waist it goes with belly and chest, as it always did.
    hip = step(0.760, 0.620, y)
    fixed = np.stack([hip, 1 - hip, *[0 * hip] * 4], -1)
    pinned = YS >= 0.66
    skirt = ~pinned
    # The legs and the seat it lies on, one point every two centimetres or so.
    g = body.Body(0)
    body.legs(g)
    f = np.array(g.f)[[g.part[t[0]] in ("leg", "pelvis") for t in g.f]]
    v = np.array(g.v)
    share = np.array([(i, j, 4 - i - j) for i in range(5) for j in range(5 - i)]) / 4
    face = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    n = np.zeros_like(v)
    for k in range(3):
        np.add.at(n, f[:, k], face)
    n = unit(n)
    w = np.zeros((len(v), 6))
    for i, row in enumerate(g.w):
        for b, x in row:
            if b in BONES:
                w[i, BONES.index(b)] = x
    keep = np.unique(f)
    keep = keep[w[keep].sum(1) > 0.99]
    f = f[np.isin(f, keep).all(1)]
    pts, nrm, pw = (np.einsum("kc,tcx->tkx", share, q[f]).reshape(-1, q.shape[1]) for q in (v, n, w))
    pts, pick = np.unique(pts.round(3), axis=0, return_index=True)
    nrm, pw = nrm[pick], pw[pick]
    skin = lambda W, X, one: np.einsum("nb,pbij,nj->pni", W, M, np.c_[X, np.full(len(X), one)])
    legs, out_ = skin(pw, pts, 1.0), unit(skin(pw, nrm, 0.0))
    trees = [cKDTree(q) for q in legs]
    links = []
    for dr, dc in ((1, 0), (0, 1), (1, 1), (1, -1), (2, 0), (0, 2)):
        r0, c0 = np.meshgrid(np.arange(rows - dr), np.arange(max(0, -dc), cols - max(0, dc)), indexing="ij")
        i, j = r0 * cols + c0, (r0 + dr) * cols + c0 + dc
        stiff = 1.0 if (dr, dc) in ((1, 0), (0, 1)) else 0.35
        links.append((i.ravel(), j.ravel(), stiff))
    flat = rest.reshape(-1, 3)
    free = np.repeat(skirt, cols)
    # Start above the lap: a shin carries its cloth forward over the bent knee, where the thigh alone would fold it into the belly.
    front = step(-0.2, 0.5, np.cos(a))
    knee = 0.85 * step(0.665, 0.45, y) * front
    leg = 0.9 * step(0.63, 0.45, y) * (1 - knee)
    side = step(-0.115, 0.115, rest[..., 2])
    rest_ = 1 - leg - knee
    start = np.stack([hip * rest_, (1 - hip) * rest_, leg * side, leg * (1 - side), knee * side, knee * (1 - side)], -1)
    goal = np.einsum("rcb,pbrci->prci", start, carried).reshape(len(M), -1, 3)
    hold = np.einsum("rcb,pbrci->prci", fixed, carried).reshape(len(M), -1, 3)
    down = np.array([0, -1.0, 0])

    def clear(q, p, off):
        """Push points out of the legs."""
        far, i = trees[p].query(q, k=4)
        k = 1 / (far + 1e-3)
        k /= k.sum(1, keepdims=True)
        gap = ((q[:, None] - legs[p][i]) * out_[p][i]).sum(2)
        deep = (gap * k).sum(1)
        away = unit((out_[p][i] * k[:, :, None]).sum(1))
        return away * np.where((deep < off) & (far[:, 0] < 0.11), off - deep, 0)[:, None]

    for p in range(len(M)):
        q = goal[p].copy()
        for turn in range(90):
            q[free] += down * 0.0010
            q[~free] = hold[p][~free]
            for i, j, stiff in links * 4:
                e = q[j] - q[i]
                long = np.linalg.norm(e, axis=1, keepdims=True)
                want = np.linalg.norm(flat[j] - flat[i], axis=1, keepdims=True)
                fix = e / np.maximum(long, 1e-6) * (long - want) * stiff * 0.25
                np.add.at(q, i, fix * free[i, None])
                np.add.at(q, j, -fix * free[j, None])
            q[free] += clear(q[free], p, 0.013)
            q[:, 1] = np.maximum(q[:, 1], 0.010)
        q[~free] = hold[p][~free]
        goal[p] = q
    heavy = np.sqrt(d["heavy"])[:, None]
    # Neighbours are drawn together, so the cloth bends smoothly.
    W = fixed.copy()
    aim = goal.copy()
    for turn in range(12):
        for r in np.flatnonzero(skirt):
            for c in range(cols):
                k = r * cols + c
                A = (carried[:, :, r, c] * heavy[:, :, None]).transpose(0, 2, 1).reshape(-1, 6)
                b = (aim[:, k] * heavy).ravel()
                near = [W[i, j] for i, j in ((r - 1, c), (r + 1, c), (r, c - 1), (r, c + 1)) if 0 <= i < rows and 0 <= j < cols]
                soft = 0.35 if turn else 0.0
                A = np.vstack([A, np.full((1, 6), 100.0), np.eye(6) * soft])
                W[r, c] = nnls(A @ MIX.T, np.concatenate([b, [100.0], np.mean(near, 0) * soft]))[0] @ MIX
                small = np.sort(W[r, c])[-4]
                W[r, c][W[r, c] < small] = 0
                W[r, c] /= W[r, c].sum()
        # The two halves mirror each other.
        W = (W + W[:, ::-1][..., [0, 1, 3, 2, 5, 4]]) / 2
        # Between the thighs it spans straight from one to the other instead of sagging into the gap.
        mid, low = cols // 2, YS < 0.58
        for c in (mid - 1, mid, mid + 1):
            t = (c - mid + 2) / 4
            W[low, c] = W[low, mid - 2] * (1 - t) + W[low, mid + 2] * t
            # The crease behind it rises with the knees and never drops below the hem.
            for row, lift in zip(np.flatnonzero(skirt & ~low), (0.28, 0.14)):
                W[row, c] = W[row, c] * (1 - lift) + np.array([0, 0, 0, 0, 0.5, 0.5]) * lift
        got = np.einsum("rcb,pbrci->prci", W, carried).reshape(len(M), -1, 3)
        worst = []
        for p in range(len(M)):
            push = np.zeros_like(got[p])
            push[free] = clear(got[p][free], p, 0.016)
            worst.append(np.linalg.norm(push, axis=1).max())
            aim[p] += push * 1.5
        off = np.linalg.norm(got - goal, axis=2)[:, free]
        print(turn, "mean miss", off.mean().round(4), "sunk", np.mean(worst).round(4), np.max(worst).round(4), "pose", int(np.argmax(worst)))
    # In front it hangs evenly between waist, thigh and shin and stays close to the leg in a step.
    at = [0.424, 0.455, 0.490, 0.525, 0.560, 0.595, 0.630, 0.665]
    shin = np.interp(y, at, [0.46, 0.42, 0.38, 0.33, 0.28, 0.21, 0.12, 0])[..., None]
    thigh = np.interp(y, at, [0.54, 0.56, 0.57, 0.56, 0.50, 0.38, 0.22, 0])[..., None]
    side = step(-0.075, 0.075, rest[..., 2])
    # A point takes four joints: in the middle both thighs carry it, and the socket does what the shins do beside it.
    apart = np.abs(2 * side - 1)[..., None]
    thigh, shin = thigh + shin * (1 - apart), shin * apart
    lap = (1 - shin - thigh) * fixed
    lap[..., 2:] += np.stack([side, 1 - side], -1)[..., [0, 1, 0, 1]] * np.concatenate([thigh, thigh, shin, shin], -1)
    share = (step(np.radians(125), np.radians(70), np.abs(a)) * skirt[:, None])[..., None]
    W = W * (1 - share) + lap * share
    # No fixed mix also spreads it over the lap: a little of the front hangs on her unused backpack socket, which stays
    # with the chest and is pushed forward only over bent thighs (motion/apron.ts).
    push = 0.08 * np.interp(y, at, [1, 1, 1, 0.95, 0.80, 0.55, 0.25, 0])[..., None] * share * (1.5 - 0.5 * apart)
    W = np.concatenate([W * (1 - push), push], -1)
    TABLE.write_text(json.dumps({"bones": [*BONES, "backpackSocket"], "y": YS.tolist(), "a": AS.round(4).tolist(), "w": W.round(3).tolist()}))


if __name__ == "__main__":
    main()
