"""Solve the skin weights of the hanging apron: cloth is laid over her moving legs, then the mix of joints that follows it is fitted.

    npx tsx assets/skin.mia.aftermath/poses.ts poses.json npc.mrs-alvarez
    ~/.venvs/3dpipeline/bin/python assets/skin.mrs-alvarez/drape.py poses.json 20

The method is Mia's (assets/skin.mia.aftermath/drape.py), for a sheet that is open behind and whose front motion/apron.ts lays over
her lap. The table goes to drape.json, by height and bearing at rest; figure.py reads it for the apron, its lining and its pocket.
"""

import json
from pathlib import Path
import sys
from types import SimpleNamespace

import numpy as np
from scipy.optimize import nnls

sys.path.insert(0, str(Path(__file__).resolve().parent))
import figure as her

BONES = ["hip", "torso", "legR", "legL", "backpackSocket", "weaponSocketL", "shinR", "shinL"]
LEG, SOCKET, SHIN = {"R": 2, "L": 3}, {"R": 4, "L": 5}, {"R": 6, "L": 7}
YS = np.array([0.370, 0.410, 0.450, 0.490, 0.530, 0.570, 0.605, 0.640, 0.675, 0.710, 0.745])
TURNS = np.radians(np.linspace(-174, 174, 31))
R, N = len(YS), len(TURNS)
# How much a clip counts: seats, falls and strikes are where cloth and legs part.
HEAVY = {"npc-sit": 5, "npc-stand-up": 12, "npc-cower": 5, "infection-rise": 5, "get-up": 14, "strike": 4, "burning": 18, "cut.shin": 20, "death": 3, "infection-collapse": 3, "knockdown": 3, "walk": 5, "run": 5, "crawl": 3}


def poses(path):
    d = json.loads(Path(path).read_text())
    at = [d["role"].index(b) for b in BONES]
    M, heavy, seated, aloft = [], [], [], []
    for clip in d["clips"]:
        name = clip["name"]
        if name.startswith("cut.") and "shin" not in name:
            continue
        k = next((h for part, h in HEAVY.items() if part in name), 1)
        for row in clip["rows"][::3]:
            M.append(np.array(row["pose"]).reshape(-1, 4, 4).transpose(0, 2, 1)[at, :3])
            heavy.append(k / len(clip["rows"]))
            seated.append(name.split("@")[0] == "npc-sit")
            aloft.append(name.startswith(("npc-sit", "npc-stand-up")))
    M = np.array(M)
    # Every pose counts mirrored as well: neither side of the cloth is better than the other.
    flip = np.array([1, 1, -1])
    other = M[:, [0, 1, 3, 2, 5, 4, 7, 6]] * flip[:, None] * np.append(flip, 1)
    return np.concatenate([M, other]), np.array(heavy * 2), np.array(seated * 2), ~np.array(aloft * 2)


def main():
    M, heavy, seated, road = poses(sys.argv[1])
    flat = np.array([her.apron_at(TURNS, np.full(N, y)) for y in YS]).reshape(-1, 3)
    first = her.shape_weights(flat)
    rest, _ = her.friend.refit(SimpleNamespace(v=flat, n=her.unit(flat * [1, 0, 1]), w=first))
    w0 = np.zeros((len(rest), len(BONES)))
    aside = np.abs(np.degrees(np.tile(TURNS, R)))
    for i, row in enumerate(first):
        for name, w in her.front_half(flat[i], dict(row), aside[i]).items():
            w0[i, BONES.index(name)] = w
    w0 /= w0.sum(1, keepdims=True)
    carried = np.einsum("fbij,vj->vfbi", M, np.c_[rest, np.ones(len(rest))])
    free = np.repeat(YS < 0.70, N)
    # The front with its pocket already lies as it should (figure.py, shape_weights): it holds, and the sides give way.
    hold = np.exp(np.interp(aside, [50, 80], np.log([30, 0.12])))
    index = np.arange(len(rest)).reshape(R, N)
    links = np.concatenate([np.stack([a.ravel(), b.ravel()], 1) for a, b in ((index[:-1], index[1:]), (index[:, :-1], index[:, 1:]), (index[:-1, :-1], index[1:, 1:]), (index[:-1, 1:], index[1:, :-1]))])
    long = np.linalg.norm(rest[links[:, 0]] - rest[links[:, 1]], axis=1)
    faces = np.concatenate([np.stack([q.ravel() for q in t], 1) for t in ((index[:-1, :-1], index[:-1, 1:], index[1:, :-1]), (index[:-1, 1:], index[1:, 1:], index[1:, :-1]))])
    near = [[] for _ in rest]
    for a, b in links[: (R - 1) * N + R * (N - 1)]:
        near[a].append(b), near[b].append(a)
    # Each trouser leg as two cones, a point of its axis carried by its own joint, and the seat of the jeans.
    cones = []
    for s, z in (("R", 1), ("L", -1)):
        hip, knee, foot = (np.array(p) * [1, 1, z] for p in ((0.010, 0.620, 0.088), (0.002, 0.410, 0.118), (-0.004, 0.235, 0.140)))
        cones += [(LEG[s], hip, knee, 0.094, 0.108), (SHIN[s], knee, foot, 0.112, 0.116)]
    cones.append((0, np.array([0.0, 0.680, 0.060]), np.array([0.0, 0.680, -0.060]), 0.112, 0.112))
    apply = lambda b, p: np.einsum("fij,j->fi", M[:, b], np.r_[p, 1])
    cones = [(apply(b, a), apply(b, c), ra, rc, b) for b, a, c, ra, rc in cones]
    face = her.unit(rest * [1, 0, 1])

    def clear(q, facing, off):
        """The push that brings points (point, pose) out of the legs."""
        push = np.zeros_like(q)
        for a, c, ra, rc, b in cones:
            d = c - a
            t = np.clip(((q - a) * d).sum(-1) / (d * d).sum(-1), 0, 1)
            gap = q - (a + d * t[..., None])
            size = np.linalg.norm(gap, axis=-1)
            r = ra + (rc - ra) * t + off
            out = np.einsum("fij,vj->vfi", M[:, b, :, :3], facing)
            way = gap / np.maximum(size, 1e-6)[..., None]
            # Cloth on the far side of the axis was run through: it goes back to the side it faces.
            wrong = (way * out).sum(-1) < -0.1
            way = np.where(wrong[..., None], out, way)
            deep = np.where(wrong, np.where(size < r, r + 0.5 * size, 0), np.maximum(r - size, 0))
            push = np.where((deep > np.linalg.norm(push, axis=-1))[..., None], way * deep[..., None], push)
        return push

    W = w0.copy()
    lying = np.clip((np.stack([M[:, k, 1, 0] for k in LEG.values()]).mean(0) - 0.25) / 0.6, 0, 1)
    front = np.clip((rest[:, 0] - 0.02) / 0.10, 0, 1)
    root = np.sqrt(heavy)
    knees = [apply(LEG[s], her.friend.K["shin" + s]) for s in "RL"]
    bench = apply(LEG["R"], her.friend.K["legR"])[:, 1] - 0.125
    turns = int(sys.argv[2]) if len(sys.argv) > 2 else 20
    for turn in range(turns):
        p = np.einsum("vb,vfbi->vfi", W, carried)
        q = p.copy()
        # Its weight lays it on her lap.
        q[..., 1] -= 0.012 * front[:, None] * lying * free[:, None]
        for _ in range(6):
            e = q[links[:, 1]] - q[links[:, 0]]
            size = np.linalg.norm(e, axis=-1, keepdims=True)
            want = np.clip(size, long[:, None, None] * 0.80, long[:, None, None] * 1.10)
            fix = e / np.maximum(size, 1e-6) * (size - want) * 0.12
            np.add.at(q, links[:, 0], fix * free[links[:, 0], None, None])
            np.add.at(q, links[:, 1], -fix * free[links[:, 1], None, None])
            push = clear(q[faces].mean(1), face[faces].mean(1), 0.014)
            share = np.zeros_like(q)
            for k in range(3):
                np.add.at(share, faces[:, k], push / 4)
            # On a seat the back of it lies under her thighs.
            lack = np.where(seated & (q[..., 0] < knees[0][:, 0] - 0.05), np.maximum(bench - q[..., 1], 0), 0)
            q[..., 1] += 0.2 * lack * free[:, None]
            q += (share + clear(q, face, 0.020)) * free[:, None, None]
            q[..., 1] = np.where(road & free[:, None], np.maximum(q[..., 1], 0.006), q[..., 1])
        aim = p + (q - p) * 1.6
        new = W.copy()
        for i in np.flatnonzero(free):
            A = (carried[i] * root[:, None, None]).transpose(0, 2, 1).reshape(-1, len(BONES))
            y = (aim[i] * root[:, None]).ravel()
            soft, keep = 1.8, hold[i]
            A = np.vstack([A, np.full((1, len(BONES)), 60.0), np.eye(len(BONES)) * soft, np.eye(len(BONES)) * keep])
            y = np.concatenate([y, [60.0], W[near[i]].mean(0) * soft, w0[i] * keep])
            G = A.T @ A
            L = np.linalg.cholesky(G + np.eye(len(BONES)) * 1e-9).T
            own = L.copy()
            # The other side's shin and socket have no hold here.
            if abs(rest[i, 2]) > 0.03:
                other = "L" if rest[i, 2] > 0 else "R"
                own[:, [SHIN[other], SOCKET[other]]] = 0
            w = nnls(own, np.linalg.solve(L.T, A.T @ y))[0]
            w[w < np.sort(w)[-4]] = 0
            new[i] = w / w.sum()
        W = new
        if turn % 5 == 0 or turn == turns - 1:
            hit = np.linalg.norm(clear(p, face, 0.0), axis=-1)[free]
            print(turn, "sunk points", int((hit > 0.004).sum()), "worst", hit.max().round(3), "under the road", int((p[:, road, 1] < -0.006).sum()), p[:, road, 1].min().round(3), flush=True)
    bearing = her.bearing(flat).reshape(R, N)
    table = {"bones": BONES, "y": YS.tolist(), "a": bearing.round(4).tolist(), "w": W.reshape(R, N, -1).round(3).tolist()}
    her.DRAPE.write_text(json.dumps(table))


if __name__ == "__main__":
    main()
