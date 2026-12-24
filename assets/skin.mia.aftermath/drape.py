"""Solve the skirt's skin weights: cloth is laid over her moving legs, then the mix of joints that follows it best is fitted.

    npx tsx assets/skin.mia.aftermath/poses.ts poses.json
    ~/.venvs/3dpipeline/bin/python assets/skin.mia.aftermath/drape.py poses.json 20

poses.json holds the skin matrices of her clips, read off the workbench: {role: joint names, clips: [{name, rows: [{pose}]}]}.
The table goes to drape.json, by height and bearing; figure.py reads it for the skirt and its lining in every tier.
"""

import importlib.util
import json
from pathlib import Path
import sys

import numpy as np
from scipy.optimize import nnls

# Her figure.py imports the donor's under that very name.
spec = importlib.util.spec_from_file_location("mia", Path(__file__).with_name("figure.py"))
mia = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mia)

BONES = ["hip", "legR", "legL", "backpackSocket", "shinR", "shinL"]
YS = np.array([0.316, 0.365, 0.415, 0.465, 0.515, 0.565, 0.615, 0.660, 0.704, 0.735, 0.774])
N = 32
TURNS = (np.arange(N) + 0.5) * 2 * np.pi / N
PINNED = YS > 0.76
# How much a clip counts: seats and falls are where cloth and legs part.
HEAVY = {"npc-sit": 7, "npc-stand-up": 11, "knockdown": 4, "get-up": 6, "infection-rise": 4, "strike": 5, "walk": 5, "run": 5, "crawl": 4, "death": 4, "infection-collapse": 4, "flung": 3, "die": 3}


def poses(path):
    d = json.loads(Path(path).read_text())
    at = [d["role"].index(b) for b in BONES]
    M, heavy, seated, aloft = [], [], [], []
    for clip in d["clips"]:
        if clip["name"].startswith("cut."):
            continue
        k = next((h for name, h in HEAVY.items() if name in clip["name"]), 1)
        for row in clip["rows"][1::3]:
            M.append(np.array(row["pose"]).reshape(-1, 4, 4).transpose(0, 2, 1)[at, :3])
            heavy.append(k / len(clip["rows"]))
            seated.append(clip["name"].split("@")[0] == "npc-sit")
            aloft.append(clip["name"].startswith(("npc-sit", "npc-stand-up")))
    M = np.array(M)
    # Every pose counts mirrored as well: neither side of the cloth is better than the other.
    flip = np.array([1, 1, -1])
    other = M[:, [0, 2, 1, 3, 5, 4]] * flip[:, None] * np.append(flip, 1)
    return np.concatenate([M, other]), np.array(heavy * 2) / 2, np.array(seated * 2), ~np.array(aloft * 2)


def hung(w):
    """A share of the back goes to the skirt's own joint, which lets it fall over her seat on all fours (motion/apron.ts: `behind`)."""
    side = np.degrees(np.abs((TURNS + np.pi) % (2 * np.pi) - np.pi))
    share = 0.21 * mia.step(95, 140, side) * mia.step(0.70, 0.38, YS)[:, None]
    w = w * (1 - share[..., None])
    w[..., BONES.index("backpackSocket")] += share
    # A point takes four joints.
    w[w < np.sort(w, axis=-1)[..., -4:-3]] = 0
    return w / w.sum(-1, keepdims=True)


def main():
    M, heavy, seated, road = poses(sys.argv[1])
    F, R = len(M), len(YS)
    rest = np.array([mia.skirt_at(TURNS, np.full(N, y)) for y in YS]).reshape(-1, 3)
    w0 = np.zeros((len(rest), 6))
    for i, row in enumerate(mia.first_weights(rest)):
        for name, w in row:
            w0[i, BONES.index(name)] = w
    S = mia.SCALE
    carried = np.einsum("fbij,vj->vfbi", M, np.c_[rest * S, np.ones(len(rest))])
    free = np.repeat(~PINNED, N)
    # High up only the front gives way to a lifted thigh.
    free &= ~((rest[:, 1] > 0.70) & (rest[:, 0] < 0.0))
    index = np.arange(len(rest)).reshape(R, N)
    nxt = np.roll(index, -1, 1)
    links = np.concatenate([np.stack([a.ravel(), b.ravel()], 1) for a, b in ((index[:-1], index[1:]), (index, nxt), (index[:-1], nxt[1:]), (nxt[:-1], index[1:]))])
    long = np.linalg.norm(rest[links[:, 0]] - rest[links[:, 1]], axis=1) * S
    faces = np.concatenate([np.stack([index[:-1].ravel(), nxt[:-1].ravel(), index[1:].ravel()], 1), np.stack([nxt[:-1].ravel(), nxt[1:].ravel(), index[1:].ravel()], 1)])
    near = [[] for _ in rest]
    for a, b in links[: (R - 1) * N + R * N]:
        near[a].append(b), near[b].append(a)
    # Each leg as two cones, a point of its axis carried by its own joint.
    J = mia.K
    cones = []
    for s in "RL":
        # Her legs are drawn a little inside and ahead of their joints.
        hip, knee, foot = (J[n + s] + [ahead, 0, -0.022 if s == "R" else 0.022] for n, ahead in (("leg", 0.022), ("shin", 0.012), ("foot", 0.0)))
        j, k = BONES.index("leg" + s), BONES.index("shin" + s)
        cones += [(j, hip - [0, 0.03, 0], knee, 0.082, 0.074, j), (k, knee, foot, 0.072, 0.050, k)]
    # The seat of her shorts.
    cones.append((0, np.array([0.022, 0.640, 0.055]), np.array([0.022, 0.640, -0.055]), 0.106, 0.106, 0))
    apply = lambda b, p: np.einsum("fij,j->fi", M[:, b], np.r_[p, 1])
    cones = [(apply(b, a), apply(b, c), ra, rc, b) for b, a, c, ra, rc, _ in cones]
    # The way the cloth faces at rest, carried along: which side of a leg it belongs on.
    face = rest * [1, 0, 1] - [0.0, 0, 0]
    face /= np.linalg.norm(face, axis=1, keepdims=True)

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
            wrong = (way * out).sum(-1) < -0.1
            # Cloth on the far side of the axis was run through: it goes back to the side it faces.
            way = np.where(wrong[..., None], out, way)
            deep = np.where(wrong, np.where(size < r, r + 0.5 * size, 0), np.maximum(r - size, 0))
            push = np.where((deep > np.linalg.norm(push, axis=-1))[..., None], way * deep[..., None], push)
        return push

    W = w0.copy()
    up = np.stack([M[:, BONES.index("leg" + s), 1, 0] for s in "RL"]).mean(0)
    lying = np.clip((up - 0.25) / 0.6, 0, 1)
    front = np.clip((rest[:, 0] - 0.02) / 0.10, 0, 1)
    root = np.sqrt(heavy)
    bench = (M[:, 1] @ np.r_[J["legR"], 1])[:, 1] - 0.095
    for turn in range(int(sys.argv[2]) if len(sys.argv) > 2 else 24):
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
            middle = q[faces].mean(1)
            push = clear(middle, face[faces].mean(1), 0.020)
            share = np.zeros_like(q)
            for k in range(3):
                np.add.at(share, faces[:, k], push / 4)
            # On a seat the back of it lies under her thighs, up to the bend of the knee.
            knee = M[:, BONES.index("legR"), 0] @ np.r_[J["shinR"], 1]
            lack = np.where(seated & (q[..., 0] < knee - 0.05), np.maximum(bench - q[..., 1], 0), 0)
            q[..., 1] += 0.2 * lack * free[:, None]
            q += (share + clear(q, face, 0.026)) * free[:, None, None]
            # On the road it lies flat.
            q[..., 1] = np.where(road & free[:, None], np.maximum(q[..., 1], 0.006), q[..., 1])
        aim = p + (q - p) * 1.6
        new = W.copy()
        for i in np.flatnonzero(free):
            # Cloth in the road counts most.
            by = root * np.where(road & (q[i, :, 1] < 0.05), 1 + 5 * np.clip((0.02 - p[i, :, 1]) / 0.03, 0, 1), 1)
            A = (carried[i] * by[:, None, None]).transpose(0, 2, 1).reshape(-1, 6)
            y = (aim[i] * by[:, None]).ravel()
            soft, keep = 1.8, 0.12
            A = np.vstack([A, np.full((1, 6), 60.0), np.eye(6) * soft, np.eye(6) * keep])
            y = np.concatenate([y, [60.0], W[near[i]].mean(0) * soft, w0[i] * keep])
            G = A.T @ A
            L = np.linalg.cholesky(G + np.eye(6) * 1e-9).T
            own = L.copy()
            # The other side's shin has no hold here.
            if abs(rest[i, 2]) > 0.03:
                own[:, 5 if rest[i, 2] > 0 else 4] = 0
            w = nnls(own, np.linalg.solve(L.T, A.T @ y))[0]
            w[w < np.sort(w)[-4]] = 0
            new[i] = w / w.sum()
        W = new
        if turn % 5 == 0 or turn == 23:
            hit = np.linalg.norm(clear(p, face, 0.0), axis=-1)
            print(turn, "under the road", int((p[:, road, 1] < -0.006).sum()), p[:, road, 1].min().round(3), "sunk points", int((hit > 0.004).sum()), "worst", hit.max().round(3), "stretch", np.percentile(size[..., 0] / long[:, None], [1, 99]).round(2))
    table = {"bones": BONES, "y": YS.tolist(), "n": N, "w": hung(W.reshape(R, N, 6)).round(3).tolist()}
    (Path(__file__).resolve().parent / "drape.json").write_text(json.dumps(table))


if __name__ == "__main__":
    main()
