"""Separate sleeve from vest and soften the knees on the baked crowd meshes.

    ~/.venvs/3dpipeline/bin/python assets/skin.inf.construction-worker/reweight.py

The transferred scan hands the shoulders and upper back to the head, pulls the vest side along with
a raised arm and breaks each knee over one edge. This rewrites only the skin weights of this
figure's bakes. It always reads the bakes in BASE (a git revision), so it can be run repeatedly. Run after bake-civilians, before portrait_atlas.py and paint.py.
"""

import gzip
import hashlib
import json
import subprocess
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
INDEX = ROOT / "src/assets/civilianBakes.json"
BASE = "fc9c6fc17"
HIP, TORSO, HEAD = 1, 2, 3
ARMS = {"L": (4, 6, 8), "R": (5, 7, 9)}
LEGS = [10, 11, 12, 13]


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def segment(p, a, b):
    axis = b - a
    along = np.clip((p - a) @ axis / (axis @ axis), 0, 1)
    return np.linalg.norm(p - a - along[:, None] * axis, axis=1)


def reweight(data):
    length = int.from_bytes(data[:4], "little")
    header = json.loads(data[4 : 4 + length])
    out, offset, arrays = bytearray(data), (length + 7) // 4 * 4, {}
    for item in header["arrays"]:
        a = np.frombuffer(out, "<u4" if item.get("uint") else "<f4", item["length"], offset)
        arrays[item["name"]] = a.reshape(-1, item["size"])
        offset += a.nbytes
    p, skin, dom = arrays["position"].astype(float), arrays["_skin"], arrays["_part_index"]
    faces = arrays["index"].reshape(-1, 3)
    parts = header["clip"]["parts"]
    binds = np.linalg.inv(arrays["binds"].reshape(-1, 4, 4).astype(float).transpose(0, 2, 1))
    joint = {name: binds[i][:3, 3] for i, name in enumerate(parts)}

    n = len(p)
    rows = np.arange(n)
    packed = skin[:, 0].astype(int)
    rest = [skin[:, 1], skin[:, 2], skin[:, 3] % 1]
    flags = np.floor(skin[:, 3]).copy()
    weights = np.zeros((n, len(parts)))
    np.add.at(weights, (rows, dom[:, 0].astype(int)), 1 - sum(rest))
    for k, value in enumerate(rest):
        np.add.at(weights, (rows, (packed >> (5 * k)) % 32), value)
    weights = weights.clip(0)

    # Seam copies move together.
    _, same = np.unique(p.round(4), axis=0, return_inverse=True)
    same = same.ravel()
    count = same.max() + 1
    edges = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]]).astype(int)
    edges = np.unique(np.sort(same[edges], 1), axis=0)
    edges = edges[edges[:, 0] != edges[:, 1]]
    degree = np.maximum(1, np.bincount(edges.ravel(), minlength=count))[:, None]
    first = np.zeros(count, int)
    first[same] = rows
    w, q = weights[first], p[first]
    x, y, z = q.T

    # Shoulders, yoke and upper back belong to the chest, not to the turning head.
    neck = joint["head"][1]
    chin = (np.abs(z) < 0.15) & (x > -0.08)
    body = (1 - smooth(neck - 0.12, neck - 0.02, y)) * np.where(chin, smooth(neck - 0.14, neck - 0.3, y), 1)
    moved = w[:, HEAD] * body
    w[:, HEAD] -= moved
    w[:, TORSO] += moved

    # An arm owns what lies along its bones. The ribs and vest stay with the chest.
    for side, (upper, fore, hand) in ARMS.items():
        shoulder, elbow, wrist = (joint[k + side] for k in ("arm", "foreArm", "hand"))
        tip = wrist + (wrist - elbow) * 1.2
        d = np.stack([segment(q, shoulder, elbow), segment(q, elbow, wrist), segment(q, wrist, tip)], 1)
        near = d.min(1)
        mine = z * np.sign(shoulder[2]) > 0.2
        along = np.clip((q - shoulder) @ (elbow - shoulder) / ((elbow - shoulder) @ (elbow - shoulder)), 0, 1)
        # A wide soft cap at the shoulder, a tight tube further down.
        radius = 0.15 - 0.035 * smooth(0.1, 0.6, along)
        share = (1 - smooth(radius - 0.035, radius + 0.035, near)) * mine * (y < neck - 0.02)
        share *= smooth(0.2, 0.31, np.abs(z) + 0.45 * np.maximum(0, y - 0.85))
        # Nothing but arm and hand reaches this far out; curled fingers leave the bone line.
        out_there = smooth(0.35, 0.41, np.abs(z)) * smooth(0.36, 0.42, y) * (y < neck - 0.1) * mine
        share = np.maximum(share, out_there)
        old = w[:, [upper, fore, hand]].copy()
        total = old.sum(1)
        guess = np.zeros_like(old)
        guess[np.arange(count), d.argmin(1)] = 1
        chain = np.where(total[:, None] > 0.2, old / np.maximum(total, 1e-9)[:, None], guess)
        other = w.sum(1) - total
        stay = w.copy()
        stay[:, [upper, fore, hand]] = 0
        stay /= np.maximum(other, 1e-9)[:, None]
        stay[other < 0.02] = 0
        stay[other < 0.02, TORSO] = 1
        stay[:, HEAD] *= y >= neck - 0.12
        stay[stay.sum(1) == 0, TORSO] = 1
        fresh = stay * (1 - share)[:, None]
        fresh[:, [upper, fore, hand]] = chain * share[:, None]
        w = np.where(mine[:, None], fresh, w)

    # Spread the joints over a few rings: knees, elbows and the sleeve cap bend round, not flat.
    def relax(region, rounds):
        nonlocal w
        for _ in range(rounds):
            total = np.zeros_like(w)
            np.add.at(total, edges[:, 0], w[edges[:, 1]])
            np.add.at(total, edges[:, 1], w[edges[:, 0]])
            w = np.where(region[:, None], 0.5 * w + 0.5 * total / degree, w)

    knee = (y > 0.12) & (y < 0.52) & (w[:, LEGS].sum(1) > 0.5)
    relax(knee, 6)
    relax((y > 0.55) & (y < neck - 0.06) & (np.abs(z) > 0.2), 3)

    w = w[same]
    order = np.argsort(-w, axis=1)[:, :4]
    top = w[rows[:, None], order]
    top[top < 0.02] = 0
    top /= top.sum(1, keepdims=True)
    order = np.where(top > 0, order, 0)
    dom[:, 0] = order[:, 0]
    skin[:, 0] = order[:, 1] + 32 * order[:, 2] + 1024 * order[:, 3]
    skin[:, 1:3] = top[:, 1:3]
    skin[:, 3] = flags + top[:, 3]

    return bytes(out)


def main():
    index = json.loads(INDEX.read_text())
    original = json.loads(subprocess.check_output(["git", "show", f"{BASE}:src/assets/civilianBakes.json"], cwd=ROOT))
    text = INDEX.read_text()
    for lod in (0, 1, 2):
        key = f"inf.construction-worker:lod{lod}:infected"
        source = subprocess.check_output(["git", "show", f"{BASE}:public{original[key]}"], cwd=ROOT)
        packed = gzip.compress(reweight(gzip.decompress(source)), 9, mtime=0)
        name = f"/assets/civilians/inf.construction-worker.lod{lod}.infected.{hashlib.sha256(packed).hexdigest()[:16]}.bin.gz"
        (ROOT / f"public{index[key]}").unlink(missing_ok=True)
        (ROOT / f"public{name}").write_bytes(packed)
        text = text.replace(index[key], name)
    INDEX.write_text(text)


if __name__ == "__main__":
    main()
