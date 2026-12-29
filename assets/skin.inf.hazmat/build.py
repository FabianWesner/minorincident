"""Infected hazmat worker. sculpt.py authors the body on the rig's rest joints, paint.py its atlas from the target picture."""

import importlib.util
import json
from pathlib import Path
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "tools" / "blender" / "figures"))
from reconstruction import reconstructed

_spec = importlib.util.spec_from_file_location("hazmat_sculpt", HERE / "sculpt.py")
_body = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_body)


def eyes(f, lod):
    """Burning almonds just off the face. They wear the paint under them, a closed lid, once the glow is out."""
    head = f.names.index("head")
    kind = np.asarray(f.owner)[: len(f.verts)] == head
    up = _body.upright(np.asarray(f.verts, float))
    rows = [k for k, t in enumerate(f.faces) if kind[list(t)].all() and up[list(t), 0].mean() > (0.02 if lod == 0 else -0.05) and 0.17 < up[list(t), 1].max() and up[list(t), 1].min() < 0.30]
    corners = np.array([up[list(f.faces[k])] for k in rows])
    # The face alone: hood, hair and filters lie outside the skull's front.
    near = np.abs(corners[:, :, 2]).max(1) < (0.16 if lod == 0 else 0.3)
    rows, corners = np.array(rows)[near], corners[near]
    turn = np.arange((10, 4, 3)[lod]) * 2 * np.pi / (10, 4, 3)[lod] + (0, 0, np.pi / 2)[lod]
    wide, tall = ((0.0275, 0.0150), (0.030, 0.019), (0.026, 0.017))[lod]
    for side in (-1, 1):
        out = np.append(np.cos(turn), 0) * wide
        h = _body.EYE[0] + np.append(np.sin(turn), 0) * tall + 0.22 * out
        flat = np.column_stack([side * (_body.EYE[1] - (0.014 if lod == 2 else 0) + out), h])
        if lod == 2:
            flat = flat[:3]
        first, uv, ahead = len(f.owner), [], -1.0
        for i, (z, y) in enumerate(flat):
            best = None
            for k, t in zip(rows, corners):
                m = np.column_stack([t[:, 2], t[:, 1], np.ones(3)]).T
                if abs(np.linalg.det(m)) < 1e-9:
                    continue
                share = np.linalg.solve(m, [z, y, 1])
                # Inside the triangle, or as near to it as a coarse face comes.
                fit = min(share.min(), 0), share @ t[:, 0]
                if f.paint_kind[k] == "head" and (best is None or fit > best[0]):
                    best = fit, np.clip(share, 0, 1) @ np.array([f.corner_uv[3 * k + j] for j in range(3)])
            (_, x), at = best
            middle = i == len(turn)
            if lod == 2:
                # A flat sliver before the coarse face, not through it.
                x = ahead = max(ahead, x, float(np.sort(corners[:, :, 0].max(1))[-1]) + 0.004)
            c, s = np.cos(_body.TILT), np.sin(_body.TILT)
            x += (0.0075 if middle else 0.0040) if lod == 0 else 0.006
            f.verts.append(tuple(_body.HEAD + [c * x - s * y, s * x + c * y, z]))
            # The game burns hottest where a ball faces the camera and lets it die away to the lids.
            aside = 0 if middle or lod == 2 else side * np.cos(turn[i]) * 1.15
            above = 0 if middle or lod == 2 else np.sin(turn[i]) * 0.95
            normal = np.array([c - s * above, s + c * above, aside])
            f.normals.append((normal / np.linalg.norm(normal)).tolist())
            f.colors.extend((1.0, 0.11, 0.05) if middle else (0.85, 0.013, 0.010))
            f.roles.append(2)
            f.owner.append(head)
            uv.append(at)
        n = len(turn)
        fan = [(0, 1, 2)] if lod == 2 else [(n, i, (i + 1) % n) for i in range(n)]
        for t in fan:
            t = t if side < 0 else t[::-1]
            f.faces.append(tuple(first + i for i in t))
            f.corner_uv.extend(tuple(uv[i]) for i in t)


def finish(f, lod):
    """Tubes light smoothly over their closing seam."""
    saved = json.loads((HERE.parents[1] / f".cache/assets/figures/inf.hazmat.finish.lod{lod}.json").read_text())
    f.normals, f.paint_kind = saved["normals"], saved["kind"]
    eyes(f, lod)


reconstructed(
    __file__,
    detail=finish,
    # They tell the game where each limb is cut. Their plain caps lie under the raw ends that sculpt.py models.
    # A leg's swings ahead of its raw end, so it is only a spot deep inside.
    stumps={name: (tuple(float(a - (0.075 if name.startswith("leg") else 0.03) * w / np.linalg.norm(way)) for a, w in zip(at, way)), tuple(map(float, way)), (0.15 if name.startswith("leg") else 0.75) * r) for name, (at, way, r) in _body.cuts().items() if not name.startswith("shin")},
    height=1.573,
    triangles=6000,
    atlas_size=2048,
    atlas_quality=86,
    paint=str(HERE / "paint.py"),
    spine=0.07,
    neck=0.697,
    arm=[[0.65, 0.194], [0.46, 0.314], [0.4, 0.352]],
    leg=[[0.4, 0.072], [0.23, 0.093], [0.076, 0.151]],
    tilt=0.39,
    eyes=[],
    sleeve=[[0.4, 0.23], [0.46, 0.226], [0.54, 0.184], [0.697, 0.27]],
    profile_axis=True,
)
