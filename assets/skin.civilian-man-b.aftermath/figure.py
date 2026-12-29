"""The bearded man in the hoodie after the outbreak: skin.civilian-man-b with a bandaged left wrist and dusty clothes.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.civilian-man-b.aftermath/figure.py

Shape and paint come from the base figure; only what differs is written here. tools/blender/figures/reuse/stage-man.sh runs every step.
"""

from pathlib import Path
import json
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "assets/skin.civilian-man-b"), str(ROOT / "tools/blender/figures")]
import paint  # noqa: E402
import sculpt as body  # noqa: E402
from paint import line, mix, noise  # noqa: E402
from sculpt import J, rigid, step, tube  # noqa: E402

NAME = "civilian-man-b.aftermath"


def string(g, side, base=body.string):
    """He has lost the left string of his hood; the linen takes its triangles."""
    if side > 0:
        base(g, side)


def hands(g, base=body.hands):
    base(g)
    if g.lod:
        return
    # Linen wound round the left cuff.
    path = [(0.0075, 0.739, -0.2755, 0.0620, 0.0640), (0.0075, 0.737, -0.2755, 0.0745, 0.0775), (0.0120, 0.709, -0.2835, 0.0715, 0.0740), (0.0165, 0.684, -0.2885, 0.0665, 0.0690), (0.0168, 0.683, -0.2885, 0.0520, 0.0540)]
    u, v = np.meshgrid(np.arange(9) / 9, [0.0, 0.03, 0.5, 0.97, 1.0])
    g.grid("linen", tube(path, 9), rigid("foreArmL"), out=np.repeat([q[:3] for q in path], 9, 0), local=np.column_stack([u.ravel(), v.ravel()]))


def dress_paint(target, where, normal, kind, local, light, base=paint.dress_paint):
    out = base(target, where, normal, kind, local, light)
    rows = np.flatnonzero(np.isin(kind, ("shirt", "pocket", "sleeve", "hood", "leg", "seat")))
    p, c = where[rows], out[rows]
    mix(c, [0.400, 0.330, 0.255], 0.45 * step(0.08, 0.34, noise(p, 11, 61) + 0.4 * noise(p, 45, 62)))
    out[rows] = c
    rows = np.flatnonzero(kind == "linen")
    if len(rows):
        p, around, v = where[rows], local[rows, 0], local[rows, 1]
        turns = (v * 4.0 + around) % 1
        c = np.array([0.800, 0.745, 0.640]) * (1 + 0.10 * noise(p, 26, 63) + 0.10 * noise(p, 120, 64) + 0.05 * np.sin(p[:, 1] * 2 * np.pi / 0.0045))[:, None]
        c *= (1 - 0.40 * line(turns, 0.06, 0.055) + 0.10 * line(turns, 0.22, 0.09))[:, None]
        mix(c, [0.520, 0.150, 0.110], 0.75 * step(1.15, 0.35, np.hypot((around - 0.40) / 0.11, (v - 0.46) / 0.24) + 0.7 * noise(p, 42, 65)))
        out[rows] = c
    return out


paint.GAIN["linen"] = 1.1
paint.FAMILY["linen"] = "linen"
body.string, body.hands, paint.dress_paint = string, hands, dress_paint


def main():
    own = {b["name"]: b["point"] for b in json.loads((paint.CACHE / f"{NAME}.lod0.json").read_text())["bones"]}
    size = own["legR"][1] / J["legR"][1]
    near = None
    for lod in range(3):
        b = body.sculpt(lod)
        print(lod, len(b.f), "triangles")
        if "--shape" in sys.argv:
            continue
        uv = paint.unwrap(b, paint.SIZE[lod])
        done = paint.near_tier(b, uv) if lod == 0 else paint.far_tier(b, uv, near)
        near = near or done
        used, where, _, kind, calm, fear, _ = done
        paint.tiers(paint.WEB / f"skin.{NAME}.lod{lod}.webp", lod, used, where, kind, calm, fear)
        flat = [(i, body.NAMES.index(name), w) for i, row in enumerate(b.w) for name, w in row]
        up = uv * [0.5, -1] + [0, 1]
        np.savez(paint.CACHE / f"{NAME}.lod{lod}.npz", v=b.v * size, f=b.f, uv=up.reshape(-1, 2), w=np.array(flat), role=b.role, n=b.n)


if __name__ == "__main__":
    main()
