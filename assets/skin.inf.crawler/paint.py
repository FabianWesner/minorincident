"""Unwrap and paint the infected crawler in all three tiers with the common worker's tools.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.inf.crawler/paint.py [--look file.png lod]

The head keeps the worker's modelled scream and gets another skin, blood and hair. Everything else is painted here,
piece by piece. Writes lodN.glb and lodN.pieces.npz for tools/blender/figures/reconstruction.py. stage.sh runs every step.
"""

import importlib.util
from pathlib import Path
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree
import trimesh

HERE = Path(__file__).resolve().parent


spec = importlib.util.spec_from_file_location("crawler_sculpt", HERE / "sculpt.py")
body = importlib.util.module_from_spec(spec)
spec.loader.exec_module(body)
# Before this folder on the path: his paint.py and the sculpt.py it asks for.
sys.path.insert(0, str(HERE.parent / "skin.inf.common-worker"))
import paint as tools  # noqa: E402

noise, blot, mix = tools.noise, tools.blot, tools.mix
OUT = Path.home() / "Workspace/trellis-highs/astra-crawler/sculpted/downstream/fal-trellis-2/matched"
M, SPINE = body.M, body.SPINE
FLESH = np.array([176, 46, 34.0])
BLOOD = np.array([104, 21, 18.0])
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))

base_scan = tools.scan


def scan(lod):
    """Only the head: he walks barefoot."""
    parts, texture, scalp = base_scan(2 if lod else 0)
    return {"head": parts["head"]}, texture, scalp


def threads(q, u, v, size=1.0, strength=1.0):
    """Coarse weave. A texel covers about two units, so a thread takes four: finer ones melt into mud."""
    run = lambda a, b, seed: noise(np.column_stack([a / 3.2, b / 34, np.zeros(len(a))]), 1, seed) - 0.5
    return (1 + strength * (0.10 * np.sin(u * 0.82 * size) * np.sin(v * 0.82 * size) + 0.18 * run(u, v, 4.0) + 0.18 * run(v, u, 9.0)))[:, None]


def crease(phase, strength):
    """A fold: a crisp dark line, the lit ridge right beside it and a soft slope into the next one."""
    k = phase % 1
    return strength * (-0.46 * np.exp(-((np.minimum(k, 1 - k) / 0.030) ** 2)) + 0.30 * np.exp(-(((k - 0.13) / 0.070) ** 2)) - 0.20 * step(0.55, 0.98, k))


def cloth(q, u, v, base, seed, worn=(1.22, 0.16), weave=1.0):
    """Dirty cloth with folds: light ridges beside dark valleys."""
    c = np.tile(np.asarray(base, float), (len(q), 1)) * (0.96 + 0.08 * noise(q, 40, seed))[:, None]
    # Long folds down the drape and short ones across them, each running out on its way.
    c *= (1 + 1.25 * crease(u * 0.0135 + 0.16 * np.sin(v * 0.021 + seed) + 0.22 * noise(q, 60, seed + 1), step(0.22, 0.58, noise(q, 52, seed + 11))))[:, None]
    c *= (1 + 0.92 * crease((v + 0.55 * u) * 0.0165 + 0.20 * np.sin(u * 0.030 + seed) + 0.20 * noise(q, 44, seed + 2), step(0.48, 0.78, noise(q, 38, seed + 12))))[:, None]
    # Broad soft drapes under them give the cloth depth from the game's camera.
    drape = np.sin(u * 0.060 + 1.3 * np.sin(v * 0.026 + seed) + 2.0 * noise(q, 50, seed + 1))
    c *= (1 + 0.15 * drape - 0.24 * step(-0.62, -0.98, drape) + 0.15 * step(0.80, 0.98, drape))[:, None]
    c += (np.asarray(base) * worn[0] - c) * blot(q, 13, seed + 3, 0.70, 0.76) * worn[1] * 0.6
    c *= 1 - 0.12 * blot(q, 26, seed + 5, 0.55, 0.80)
    return c * threads(q, u, v, strength=weave)


def bloody(c, q, seed, low=0.64, amount=0.9):
    """Soaked patches with a dark rim, and small drops."""
    n = 0.72 * noise(q, 30, seed) + 0.2 * noise(q, 11, seed + 3) + 0.08 * noise(q, 4, seed + 7)
    wet = step(low, low + 0.06, n)[:, None]
    tone = BLOOD * (0.80 + 0.50 * step(low + 0.02, low + 0.22, n))[:, None] * (0.85 + 0.3 * noise(q, 6, seed + 2))[:, None]
    c += (tone - c) * wet * amount
    c += (BLOOD * 1.1 - c) * blot(q, 9, seed + 9, 0.95, 0.98) * 0.6 * amount


def hole(c, q, at, size, seed, inside=(26, 14, 15), rim=(196, 158, 142), power=1.0, grain=1.0, frayed=0.0):
    """A tear with pale, frayed edges. `at` and `size` in the two directions of `q`'s surface (n x 2)."""
    # Pointed at both ends like a tear, ragged along the threads.
    p, r = abs(np.asarray(at) / size).T
    d = (0.45 * np.hypot(p, r) + 0.55 * (p**1.3 + r)) * (1 + 0.30 * (noise(np.column_stack([at[:, 0] / 4.5, at[:, 1] / 22, 0 * p]), 1, seed + 6) - 0.5)) * (1 + 0.34 * (noise(q, 7, seed) - 0.5) + 0.25 * (noise(q, 3, seed + 1) - 0.5)) ** power
    # The lips of the tear curl up: shade under them.
    c *= (1 - 0.34 * step(1.75, 1.1, d))[:, None]
    edge = np.exp(-(((d - 1.12) / 0.10) ** 2))[:, None]
    c += (np.asarray(rim, float) - c) * edge * np.clip(0.12 + frayed + 0.55 * noise(q, 3, seed + 2), 0, 1)[:, None]
    fill = np.asarray(inside, float)
    if fill.max() > 90:
        fill = fill * (0.65 + 0.7 * noise(q, 7 * grain, seed + 3))[:, None] * (1 - 0.45 * step(0.55, 1.0, d))[:, None]
        fill = fill + (np.array([206, 92, 66]) - fill) * blot(q, 5 * grain, seed + 4, 0.66, 0.78) * 0.6 / grain
        # Wet light on the raised middle, and the shade of the torn edge above it.
        fill = fill * (1 + 0.12 * step(0.7, 0.2, d) - 0.45 * step(0.5, 1.0, -np.asarray(at)[:, 1] / size[1]))[:, None]
    c += (fill - c) * step(1.03, 0.95, d)[:, None]
    # Single threads still span it.
    span = (fill.max() < 90) * step(0.90, 0.99, np.sin(at[:, 0] * 0.26 + 0.05 * at[:, 1] + seed)) * step(1.05, 0.95, d) * step(0.15, 0.55, d)
    c += (np.asarray(rim, float) * 0.8 - c) * span[:, None] * 0.7


def sage(q, seed=1.0):
    c = np.array([124, 134, 92.0]) * (0.80 + 0.36 * noise(q, 20, seed))[:, None] * (0.93 + 0.14 * noise(q, 5, seed + 3))[:, None]
    c += (np.array([150, 138, 98]) - c) * blot(q, 25, seed + 4, 0.55, 0.85) * 0.5
    # Dark veins under the skin.
    vein = abs(noise(q, 34, seed + 6) - 0.5) + 0.25 * abs(noise(q, 12, seed + 8) - 0.5)
    c *= (1 - 0.26 * step(0.045, 0.010, vein))[:, None]
    return c


def paint_all(where, facing, owner, tube, colour):
    x, y, d = where.T
    s = body.height_of(y)
    along, a, b = tube.T
    turn = np.arctan2(x, d - SPINE + 0.01 * M)  # 0 ahead, + to his left
    # Even spacing over the stretched trunk.
    even = np.column_stack([x, -s * M, d])

    # ---------------------------------------------------------------- shirt
    m = np.isin(owner, ["shirt", "rag"])
    q, t, h = even[m], turn[m], s[m]
    u, v = t * 0.19 * M, h * M
    c = cloth(q, u, v, (186, 146, 134), 11.0)
    # Purple shadowed linen in front, moss up the back.
    n = noise(q, 38, 12.0)
    front = step(1.5, 0.7, abs(t))
    plum = cloth(q, u, v, (126, 94, 104), 13.0)
    c += (plum - c) * (front * step(0.20, 0.02, h + 0.10 * (n - 0.5)) * step(0.1, -0.6, t + (n - 0.5)) * 0.35)[:, None]
    moss = cloth(q, u, v, (80, 83, 62), 15.0, weave=0.45)
    c += (moss - c) * ((1 - front) * step(0.56, 0.30, h + 0.30 * (n - 0.5) + 0.05 * np.sin(t * 5)) * 0.95)[:, None]
    bloody(c, q, 17.0, 0.90)
    # The great stain beside the opening.
    stain = np.hypot((abs(t) - 0.42) / 0.30, (h - 0.15) / 0.11) + 0.9 * (noise(q, 15, 21.0) - 0.5)
    c += (BLOOD * (1.0 + 0.5 * noise(q, 9, 22.0))[:, None] - c) * step(1.0, 0.86, stain)[:, None] * 0.92
    shirt = owner[m] == "shirt"
    for at, height, size, seed in ((-0.72, 0.105, (24, 8), 31), (0.90, 0.09, (26, 9), 35), (2.45, 0.10, (26, 7), 39), (-2.60, 0.24, (18, 5), 41)):
        hole(c, q, np.column_stack([(t - at) * 0.19 * M, (h - height) * M]), size, seed, inside=(34, 17, 18))
    # Frayed pale hem over a dirty edge, stitched edge of the opening.
    hem = np.where(shirt, along[m] * 1.0, 0.45 * along[m])
    # The torn tails lie in the shade of the hem above them; each has its own faded tone.
    tail = np.sin(np.round((t + 0.2) * 2.1) * 2.7)
    ahead = abs(t) < 1.3
    c *= np.where(shirt, 1, np.where(ahead, 1.0 - 0.26 * step(0.80, 1.0, along[m]), (0.94 + 0.07 * tail) * (1 - 0.10 * step(0.35, 0.75, along[m]))))[:, None]
    # The broad front tails: splashed with blood, dirty and torn at the ends.
    soaked = step(0.69, 0.75, 0.7 * noise(q, 26, 24.0) + 0.3 * noise(q, 8, 26.0)) * ~shirt * ahead
    c += (BLOOD * (1.0 + 0.5 * noise(q, 9, 27.0))[:, None] - c) * soaked[:, None] * 0.88
    c += (np.array([104, 78, 82]) - c) * (step(0.22, 0.0, along[m]) * ~shirt * ahead * 0.55)[:, None]
    # Loose threads run down to the hem.
    fray = noise(np.column_stack([u / 2.6, v / 40, 0 * u]), 1, 25.0)
    c += (np.clip(c * 1.25 + 8, 0, 164) - c) * (step(0.02 + 0.06 * fray, 0.0, hem) * (0.35 + 0.5 * step(0.35, 0.65, fray)))[:, None]
    rim = abs(t) - body.opening(np.clip(h, -0.045, 0.7))
    c *= (1 - 0.40 * np.exp(-(((rim - 0.13) / 0.022) ** 2)) * shirt)[:, None]
    c += (np.array([190, 160, 146]) - c) * (step(0.07, 0.0, rim) * shirt * 0.45)[:, None]
    # The waistcoat shades the linen under its rags.
    c *= (1 - 0.35 * np.exp(-(((h - 0.21) / 0.05) ** 2)) * shirt)[:, None]
    colour[m] = c

    # ---------------------------------------------------------------- waistcoat
    m = owner == "vest"
    q, t, h = even[m], turn[m], s[m]
    u, v = t * 0.2 * M, h * M
    c = cloth(q, u, v, (66, 53, 50), 51.0, (1.7, 0.45))
    c += (cloth(q, u, v, (80, 72, 54), 53.0) - c) * (blot(q, 60, 54.0, 0.55, 0.75) * 0.45)
    bloody(c, q, 57.0, 0.93, 0.6)
    edge = along[m]
    c += (np.array([148, 122, 100]) - c) * (step(0.045, 0.0, edge) * (0.25 + 0.6 * noise(q, 3, 58.0)))[:, None]
    seam = np.minimum(abs(abs(t) - 1.62) * 100, abs(h - 0.585 + 0.012 * np.cos(t)) * M)
    c *= (1 - 0.5 * np.exp(-((seam / 1.6) ** 2)))[:, None]
    c += (np.array([150, 116, 84]) - c) * (np.exp(-(((seam - 4.2) / 1.1) ** 2)) * (np.sin((u + v) * 0.75) > -0.1) * 0.7)[:, None]
    colour[m] = c

    # ---------------------------------------------------------------- sleeves and their rolls
    m = np.isin(owner, ["sleeve", "cuff"])
    q, roll = where[m], owner[m] == "cuff"
    around = np.arctan2(b[m], a[m])
    u, v = around * 58, along[m] * np.where(roll, 90, 190)
    left = x[m] > 0
    c = cloth(q, u, v, (178, 146, 134), 61.0)
    # His left arm wears the darker cloth, the roll of the right one its dirty inside.
    dark = cloth(q, u, v, (92, 76, 66), 63.0, (1.5, 0.4))
    c += (dark - c) * (np.where(left, 0.50 + 0.5 * step(0.35, 0.6, along[m] + 0.5 * (noise(q, 26, 64.0) - 0.5)), 0) * np.where(roll, 1.1, 1).clip(0, 1)).clip(0, 1)[:, None]
    tan = cloth(q, u, v, (146, 118, 98), 65.0)
    c += (tan - c) * (roll & ~left)[:, None] * 0.75
    c += (cloth(q, u, v, (104, 104, 68), 67.0) - c) * blot(q, 48, 68.0, 0.56, 0.82) * 0.55
    bloody(c, q, 69.0, 0.88)
    # Torn open over the upper arm.
    for side in (-1, 1):
        for at, far, size, seed in ((0.1, 0.34, (19, 13), 71), (1.2, 0.62, (13, 18), 73), (-1.5, 0.52, (14, 11), 75), (2.6, 0.45, (15, 12), 77)):
            use = ~roll & (left == (side > 0))
            gap = np.column_stack([np.angle(np.exp(1j * (around - at - 0.4 * side))) * 58, (along[m] - far) * 190])
            gap[~use] = 999
            hole(c, q, gap, size, seed + side, inside=FLESH * 0.8)
    row = along[m]
    # The torn shoulder of the waistcoat lies on the sleeve: painted, a raised arm cannot tip it up.
    rag = np.where(roll, -1, 0.43 + 0.05 * np.sin(around * 3 + 1) + 0.035 * np.sin(around * 8) + 0.05 * (noise(q, 8, 85.0) - 0.5) - row)
    over = cloth(q, u, v, (66, 53, 50), 86.0, (1.7, 0.45))
    over += (cloth(q, u, v, (86, 82, 56), 87.0) - over) * (blot(q, 40, 88.0, 0.45, 0.75) * 0.65)
    over *= (1 - 0.4 * np.exp(-(((rag - 0.050) / 0.010) ** 2)))[:, None]
    over += (np.array([150, 116, 84]) - over) * (np.exp(-(((rag - 0.072) / 0.008) ** 2)) * (np.sin(around * 26) > 0) * 0.55)[:, None]
    over += (np.array([148, 122, 100]) - over) * (step(0.018, 0.0, rag) * (0.3 + 0.6 * noise(q, 3, 89.0)))[:, None]
    c *= (1 - 0.45 * step(-0.07, 0.0, rag) * ~roll)[:, None]
    c += (over - c) * step(-0.004, 0.004, rag)[:, None]
    c *= (1 - np.where(roll, 0.5 * np.exp(-(((row - 0.10) / 0.09) ** 2)) + 0.68 * step(0.74, 1.0, row), 0.45 * step(0.88, 1.0, row)))[:, None]
    # Soft wrinkles across the roll, each on its own way round.
    wrinkle = np.sin(around * 9 + 5 * row + 5 * noise(q, 24, 78.0))
    c *= (1 + np.where(roll, 0.13 * wrinkle - 0.26 * step(-0.72, -1.0, wrinkle), 0))[:, None]
    lip = np.where(roll, np.exp(-(((row - 0.70) / 0.05) ** 2)), 0)
    c += (np.array([190, 160, 138]) - c) * (lip * (0.3 + 0.5 * noise(q, 3, 79.0)))[:, None]
    c *= (1 - 0.4 * np.where(roll, np.exp(-(((row - 0.52) / 0.025) ** 2)), 0))[:, None]
    colour[m] = c

    # ---------------------------------------------------------------- collar
    m = owner == "collar"
    q, row = where[m], along[m]
    c = cloth(q, turn[m] * 80, row * 90, (176, 142, 134), 81.0)
    bloody(c, q, 83.0, 0.78)
    stitch = abs(row - 0.68)
    c *= (1 - 0.35 * np.exp(-((stitch / 0.018) ** 2)) - 0.5 * step(0.16, 0.0, row) - 0.45 * step(0.84, 1.0, row))[:, None]
    c += (np.array([206, 178, 164]) - c) * (np.exp(-(((row - 0.24) / 0.05) ** 2)) * 0.5)[:, None]
    colour[m] = c

    # ---------------------------------------------------------------- bare chest, neck, chain
    m = np.isin(owner, ["chest", "throat"])
    q, h = even[m], s[m]
    c = sage(q, 91.0) * [1.05, 0.92, 0.88]
    raw = np.array([138, 50, 40.0]) * (0.66 + 0.6 * noise(q * [1, 0.35, 1], 13, 92.0))[:, None]
    raw += (np.array([176, 116, 92]) - raw) * blot(q * [1, 0.45, 1], 14, 93.0, 0.62, 0.72) * 0.75
    c += (raw - c) * (step(0.62, 0.50, h + 0.10 * (noise(q, 22, 94.0) - 0.5)) * 0.95)[:, None]
    mid = abs(q[:, 0])
    # Breastbone, collarbones and the shade of the clothes.
    c *= (1 - 0.32 * np.exp(-((mid / 5) ** 2)) * step(0.2, 0.3, h) - 0.35 * np.exp(-(((h - 0.575 - mid * 0.0006) / 0.012) ** 2)))[:, None]
    # The neck is as green as the face, darker under the jaw.
    neck = owner[m] == "throat"
    c[neck] = sage(q[neck], 98.0) * (0.98 - 0.30 * step(0.68, 0.82, h[neck]))[:, None]
    # Two sinews and the windpipe strain under the skin, wrinkles cross them: bare, the neck read as a smooth bag.
    n = neck & (q[:, 2] > SPINE - 0.03 * M)
    sinew = np.exp(-(((mid - 21 - 60 * (h - 0.62)) / 4.5) ** 2))
    groove = np.exp(-(((mid - 11 - 40 * (h - 0.62)) / 4.0) ** 2)) + 0.8 * np.exp(-(((mid - 33 - 60 * (h - 0.62)) / 5.0) ** 2))
    rings = step(0.72, 0.98, np.sin(h * M * 0.42 + 0.05 * q[:, 0] + 2.5 * noise(q, 18, 173.0)))
    c *= (1 + n * (0.34 * sinew - 0.46 * groove.clip(0, 1) - 0.26 * rings * (1 - sinew)))[:, None]
    c *= (1 - 0.45 * n * step(0.70, 0.80, h))[:, None]
    gore = step(0.50, 0.62, noise(q * [1, 0.3, 1], 13, 174.0) + 0.5 * (0.66 - h))
    c += (BLOOD * 1.25 * (0.7 + 0.6 * noise(q, 7, 175.0))[:, None] - c) * (gore * n * 0.8)[:, None]
    c *= (1 - np.where(neck, 0.12, 0.45) * step(0.62, 1.0, mid / np.interp(h, body.GAP[:, 0], body.GAP[:, 1] * M + 6)) - 0.10 * step(0.64, 0.74, h))[:, None]
    bloody(c, q, 95.0, 0.72)
    colour[m] = c
    m = owner == "chain"
    link = np.sin(along[m] * 260)
    colour[m] = np.array([150, 142, 130.0]) * (0.16 + 0.85 * step(-0.2, 0.5, link))[:, None] * (0.8 + 0.5 * np.clip(a[m], 0, 1))[:, None]

    # ---------------------------------------------------------------- trousers
    m = np.isin(owner, ["leg", "hem", "seat"])
    side = np.sign(x[m])
    h = body.depth_of(y[m])
    q = np.column_stack([x[m], h * M, d[m]])
    trouser = owner[m] != "seat"
    out = np.arctan2(abs(x[m]) - 0.138 * M, d[m] - SPINE)  # 0 ahead, a quarter turn at the outside
    u, v = np.where(trouser, out * 0.13 * M, turn[m] * 0.18 * M), h * M
    c = cloth(q, u, v, (70, 53, 56), 101.0, (1.6, 0.4))
    # Folds gather over the ankle.
    gather = np.sin(v * 0.24 + 2.2 * np.sin(u * 0.05 + side) + 3 * noise(q, 30, 102.0))
    c *= (1 + (0.24 * gather - 0.25 * step(-0.6, -1, gather)) * step(0.10, 0.24, h) * trouser)[:, None]
    mossy = step(0.75, 1.25, out + 0.9 * (noise(q, 36, 103.0) - 0.5)) * step(3.1, 2.4, out)
    c += (cloth(q, u, v, (92, 93, 64), 104.0, weave=0.6) - c) * (mossy * np.where(side < 0, 0.95, 0.55) * trouser)[:, None]
    bloody(c, q, 105.0, 0.89)
    for side_, at, size, seed in ((-1, (0.25, 0.165), (34, 40), 111), (1, (0.45, 0.150), (30, 36), 113)):
        gap = np.column_stack([(out - at[0]) * 0.13 * M, (h - at[1]) * M])
        gap[(side != side_) | ~trouser] = 999
        around = np.hypot(*(gap / size).T)
        c += (BLOOD * 0.85 - c) * (step(1.6, 1.0, around + 0.8 * (noise(q, 12, seed + 5) - 0.5)) * 0.30)[:, None]
        hole(c, q, gap, size * np.array([1.0, 0.95]), seed, inside=FLESH * [0.80, 0.95, 1.0], rim=(168, 134, 116), power=0.7, grain=1.8, frayed=0.55)
    for side_, at, size, seed in ((-1, (1.2, 0.20), (13, 9), 115), (1, (-0.5, 0.21), (11, 8), 117), (1, (2.4, 0.14), (13, 17), 119), (-1, (2.7, 0.12), (12, 15), 121)):
        gap = np.column_stack([(out - at[0]) * 0.13 * M, (h - at[1]) * M])
        gap[(side != side_) | ~trouser] = 999
        hole(c, q, gap, size, seed, inside=(30, 16, 17), rim=(140, 112, 92))
    seam = np.where(trouser, abs(out - 1.57) * 0.13 * M, 99)
    c *= (1 - 0.45 * np.exp(-((seam / 1.8) ** 2)))[:, None]
    c += (np.array([140, 108, 82]) - c) * (np.exp(-(((seam - 4.5) / 1.1) ** 2)) * (np.sin(v * 0.8) > -0.1) * 0.6)[:, None]
    frayed = np.where(trouser, step(0.301, 0.308, h), 0)
    c += (np.array([134, 106, 88]) - c) * (frayed * (0.25 + 0.6 * noise(q, 3, 107.0)))[:, None]
    c *= (1 - 0.7 * np.where(trouser, step(0.08, 0.02, along[m]), 0))[:, None]
    colour[m] = c

    m = owner == "gullet"
    under = sage(where[m], 97.0) * 0.46
    under *= (1 - 0.45 * step(0.55, 0.95, np.sin(where[m, 2] * 0.34 + 3 * noise(where[m], 16, 176.0))))[:, None]
    under += (BLOOD * 0.8 - under) * blot(where[m], 17, 177.0, 0.50, 0.66) * 0.75
    colour[m] = under
    m = owner == "mane"
    _, near = cKDTree(MANE["at"]).query(where[m], k=3)
    colour[m] = MANE["rgb"][near].mean(1) * 0.86
    feet(where, facing, owner, tube, colour)
    hands(where, facing, owner, tube, colour)
    hair(where, facing, owner, tube, colour)


def feet(where, facing, owner, tube, colour):
    m = np.isin(owner, ["foot", "toe"])
    q, toe = where[m] * [1, 0.4, 1], owner[m] == "toe"
    along, a, b = tube[m].T
    c = np.array([172, 102, 82.0]) * (0.80 + 0.36 * noise(q, 15, 131.0))[:, None]
    c += (np.array([146, 58, 44]) - c) * blot(q, 19, 132.0, 0.50, 0.78) * 0.65
    c += (np.array([140, 126, 88]) - c) * blot(q, 24, 133.0, 0.62, 0.85) * 0.5
    c *= (1 - 0.35 * step(0.03, 0.0, (body.GROUND - where[m, 1]) / body.TALL))[:, None]
    # Tendons fan out to the toes; creases over every joint; nails.
    cord = np.sin((abs(where[m, 0]) - 0.146 * M) * 0.36) * step(0.35, 0.6, along) * (b > 0.2)
    c *= (1 + 0.11 * cord * ~toe)[:, None]
    c *= (1 - toe * (0.30 * np.exp(-(((along - 0.52) / 0.035) ** 2)) * (b > 0) + 0.58 * step(0.50, 0.92, abs(a)) + 0.35 * step(0.22, 0.0, along)))[:, None]
    nail = np.maximum(((along - 0.80) / 0.12) ** 2 + (a / 0.52) ** 2, np.where(b > 0.25, 0, 9))
    c[toe & (nail < 1.6)] *= 0.50
    c[toe & (nail < 1)] = (np.array([204, 160, 132]) * (0.85 + 0.25 * noise(q, 5, 134.0))[:, None])[toe & (nail < 1)]
    c += (BLOOD * 1.2 - c) * blot(q, 13, 135.0, 0.84, 0.90) * 0.7
    colour[m] = c


def hands(where, facing, owner, tube, colour):
    """Red to the wrist, green above it, with claws of thick fingers."""
    m = np.isin(owner, ["fore", "palm", "finger"])
    q = np.column_stack([abs(where[m, 0]), where[m, 1], where[m, 2]]) + np.where(where[m, :1] > 0, 77.0, 0.0)
    kind = owner[m]
    finger = kind == "finger"
    along, a, b = tube[m].T
    c = sage(q, 141.0)
    # Raw skin under a film of blood: flushed flesh, dark clots and smears side by side, or the hands read as gloves.
    red = np.array([142, 52, 43.0]) * (0.78 + 0.40 * noise(q, 26, 142.0))[:, None]
    red += (np.array([176, 108, 82]) - red) * blot(q, 19, 143.0, 0.46, 0.70) * 0.62
    red += (np.array([92, 20, 19]) - red) * blot(q * [1, 0.5, 1], 15, 150.0, 0.56, 0.68) * 0.72
    reach = np.select([kind == "fore", kind == "palm"], [0.75 * along, 0.76 - 0.16 * a], 0.74 + 0.7 * along - 0.12 * a)
    left = where[m, 0] > 0
    n = 0.82 * noise(q, 46, 144.0) + 0.18 * noise(q, 9, 145.0)
    # It ran down the arm: narrow wet streaks with a hard edge, clean green skin between them.
    round_ = np.arctan2(b, a)
    runs = noise(np.column_stack([np.cos(round_) * 5.0, np.sin(round_) * 5.0, where[m, 1] / 62 + 9 * left]), 1, 178.0)
    ragged = np.where(kind == "fore", 0.62 * runs + 0.30 * n + 0.08 * noise(q, 5, 179.0), n)
    level = ragged + 0.75 * (reach - 0.45) + 0.12 * left
    cover = step(0.62, 0.68, level)
    # Over the back of the hand and the fingers the blood is worn thin: green skin comes through in patches.
    worn = step(0.54, 0.66, 0.65 * noise(q, 17, 181.0) + 0.35 * noise(q, 6, 182.0)) * np.select([finger, kind == "palm"], [0.45 * step(0.95, 0.55, along), np.where(facing[m, 0] * np.sign(where[m, 0]) > 0, 0.85, 0.30)], 0)
    cover = cover * (1 - worn)
    c += (red - c) * cover[:, None] * 0.96
    # The rim of a streak has dried dark, its middle is wet.
    c *= (1 - 0.42 * np.exp(-(((level - 0.655) / 0.022) ** 2)))[:, None]
    c += (np.array([196, 48, 38]) - c) * (step(0.76, 0.86, level) * cover * step(0.62, 0.74, noise(q, 8, 180.0)) * 0.40)[:, None]
    # Torn skin at the edge of the roll.
    c += (BLOOD - c) * (np.where(kind == "fore", step(0.24, 0.05, along + 0.16 * (noise(q, 7, 146.0) - 0.5)), 0) * 0.8)[:, None]
    # Three fine wrinkles over the middle joint, one behind the nail.
    crease = sum(w * np.exp(-(((along - at - 0.012 * np.cos(b * 2.4)) / 0.011) ** 2)) for at, w in ((0.44, 0.7), (0.485, 1.0), (0.53, 0.7), (0.76, 0.5)))
    c[finger] *= (1 - 0.56 * np.minimum(crease, 1) * np.clip(1.15 - 0.5 * abs(b), 0, 1))[finger, None]
    c[finger] *= (1 - 0.34 * np.clip(abs(b) - 0.6, 0, 1) - 0.5 * np.clip(0.3 - along, 0, 0.3) / 0.3 * (abs(b) > 0.3))[finger, None]
    c[finger] *= (1 + 0.10 * np.exp(-(((along - 0.62) / 0.12) ** 2)) * np.clip(a, 0, 1))[finger, None]
    lines = np.sin(where[m, 1] * 0.33 + 3 * noise(q, 14, 147.0))
    c *= (1 - 0.13 * step(0.80, 1.0, lines) * ~finger)[:, None]
    fold = abs(noise(q, 20, 149.0) - 0.5)
    fine = abs(noise(q, 9, 171.0) - 0.5)
    skin = np.where(kind == "palm", 1.0, np.where(finger, 0.55, 0.35))
    c *= (1 - (0.40 * step(0.034, 0.006, fold) + 0.20 * step(0.030, 0.008, fine)) * skin)[:, None]
    # Fleshy pads catch the light between the creases.
    c += (np.array([186, 88, 68]) - c) * (step(0.10, 0.24, fold) * step(0.05, 0.14, fine) * cover * skin * 0.42)[:, None]
    tendon = np.cos((where[m, 2] + 8) / 32 * 2 * np.pi)
    c *= (1 + 0.10 * tendon * (kind == "palm") * (facing[m, 0] * np.sign(where[m, 0]) > 0.2))[:, None]
    nail = np.maximum(((along - 0.93) / 0.09) ** 2 + (b / 0.44) ** 2, (a < 0.15) * 9)
    c[finger & (nail >= 1) & (nail < 1.6)] *= 0.50
    plate = finger & (nail < 1)
    c[plate] = (np.array([204, 164, 130]) * (0.75 + 0.35 * noise(q, 6, 148.0))[:, None])[plate]
    colour[m] = c


def hair(where, facing, owner, tube, colour):
    m = owner == "curl"
    along, up, side = tube[m].T
    lane, q = np.arctan2(side, up), where[m]
    lock = np.sin(np.round(q[:, 0] / 60) * 1.7)
    bend = 0.9 * np.sin(along * 4 + lock) + 0.6 * np.sin(along * 9 + lane)
    wave = 0.56 + 0.10 * np.sin(lane * 5 + bend) + 0.12 * np.sin(lane * 13 + 2.2 + 1.5 * bend) + 0.24 * (noise(q, 15, 161.0) - 0.5) + 0.20 * np.sin(lane * 21 + 2.3 * bend) * (0.5 + noise(q, 12, 164.0)) + 0.11 * np.sin(lane * 37 + 3 * bend)
    wave = np.clip(wave, 0, 1.1) ** 1.45
    c = np.array([32, 11, 12.0]) + (np.array([134, 57, 48]) - [32, 11, 12]) * (wave * np.clip(0.36 + 0.70 * up, 0.46 + 0.36 * step(0.55, 0.9, along), 1.06))[:, None]
    # A sheen over the bow of every lock, warm tips.
    # No lock has quite its neighbour's red.
    c *= (0.74 + 0.52 * noise(q, 44, 165.0))[:, None] * [1, 1, 0.96]
    c *= (0.72 + 0.31 * np.clip(along * 2.4, 0, 1) + 0.34 * np.exp(-(((along - 0.40) / 0.13) ** 2)))[:, None]
    c += (np.array([216, 124, 84]) - c) * (step(0.45, 0.95, along) * (0.42 + 0.54 * step(0.36, 0.8, wave)) * np.clip(up + 0.6, 0, 1))[:, None]
    colour[m] = c


def fangs(x, y, d, colour, on):
    """Uneven, pointed teeth over the scan's flat upper row, and two tusks below."""
    top = 257.5 + 0.006 * (x - 4) ** 2
    c = colour.copy()
    # Measured along the gum: where it runs back into the mouth, a straight projection drew the teeth out into streaks.
    edge = on & (abs(y - top) < 2.5)
    lanes = np.arange(-32, 40, 4)
    front = np.array([np.percentile(d[edge & (abs(x - k) < 5)], 80) if (edge & (abs(x - k) < 5)).any() else np.nan for k in lanes])
    front = np.interp(lanes, lanes[~np.isnan(front)], front[~np.isnan(front)])
    down = np.sign(y - top) * np.hypot(y - top, np.clip(np.interp(x, lanes, front) - d, 0, None))
    row = on & (y > top - 1) & (y < top + 16) & (x > -32) & (x < 38)
    c[row] = np.array([30, 9, 11.0])
    gum = row & (y < top + 1.5)
    c[gum] = [92, 28, 28]
    # Middle, half width, length, how blunt the end is.
    upper = ((-27, 3.8, 8, 1.8), (-19.2, 4.4, 14, 1.7), (-10.6, 4.9, 9, 3.0), (-0.4, 5.6, 11, 4.0), (10.6, 5.3, 9.5, 2.6), (19.8, 4.5, 13, 1.7), (27.6, 3.8, 8.5, 1.7))
    lower = ((-24.5, 4.2, -15, 1.5), (29.6, 4.2, -14, 1.5))
    for teeth, reach in ((upper, down), (lower, y - 308.0)):
        for mid, half, long, blunt in teeth:
            k = reach / long
            wide = half * (1 - np.clip(k, 0, 1) ** blunt)
            off = abs(x - mid - 0.8 * np.sin(mid) * k)
            tooth = on & (k > 0) & (k < 1) & (off < wide)
            shade = (0.62 + 0.42 * np.clip(k * 2.2, 0, 1)) * (1 - 0.40 * step(0.55, 1.0, off / np.maximum(wide, 0.1)))
            c[tooth] = (np.array([212, 196, 150]) * shade[:, None])[tooth]
    return c


def head(where, facing, owner, colour):
    """The worker's face made this man's: greener and darker, a bloody cheek and chin, black sockets, auburn hair."""
    x, y, d = where.T
    m = np.isin(owner, ["head", "mane"])
    r, g, b = colour.T
    light = colour.mean(1)
    mop = m & (y < 275) & (r > g * 1.30) & (g > b * 0.95) & ~((d > 40) & (y > 165) & (abs(x) < 104))
    # The painted hairline runs unevenly: one straight row read as a cut fringe.
    brim = 160 + 9 * np.sin(x * 0.115 + 0.4) + 6 * np.sin(x * 0.24 - 0.05 * y)
    brim = np.where(abs(x) > 72, 190, brim)
    mop |= m & (d > 20) & (y < brim) & (abs(x) < 104) & (r > g * 1.25) & (y > 90)
    # Short hair runs down before the ears and fades out in points: the brim alone left a sharp green corner there.
    mop |= m & (abs(x) > 62) & (d > 16) & (d < 50 + 4 * np.sin(y * 0.30) - 0.35 * np.clip(y - 196, 0, None)) & (y < 226 + 7 * np.sin(d * 0.55)) & (y > 150)
    # His ears stand clear of the hair, as green as the face.
    ear = m & (d > 1) & (d < 34) & (y > 197) & (y < 251) & (abs(x) > 80)
    # Stray pale specks of the scan are hair as well.
    mop |= m & ((y < 140) | (d < 0) & (y < 262))
    mop &= ~ear
    # The scanned mop in the red of the new locks.
    colour[mop] = np.array([30, 11, 12.0]) + np.clip((light[mop, None] - 24) / 118, 0, 1.1) * [98, 43, 38]
    # Swept strands instead of an even mat.
    swept = np.sin((x + 0.55 * (y - 100)) * 0.17 + 1.5 * np.sin(y * 0.05))
    colour[mop] *= (1.0 + 0.18 * swept - 0.16 * step(-0.6, -0.95, swept))[mop, None]
    # The scalp shows behind the ears, and far off no lock lies over it at all: painted locks, or it is a dark hollow and a smooth ball.
    way = np.arctan2(x - 20, d + 22)
    lock = 0.5 + 0.34 * np.sin(way * 9 + 0.024 * y + 1.2 * np.sin(y * 0.03)) + 0.16 * np.sin(way * 31 + 0.05 * y)
    painted = np.array([34, 12, 12.0]) + lock[:, None] * np.array([112, 46, 37])
    share = 0.5 if "mane" in owner else 0.68
    colour[mop] += ((painted - colour) * share)[mop]
    shell = np.clip(light / 105, 0.30, 1.15)[:, None]
    colour[ear] = (sage(where, 154.0) * shell + (np.array([120, 40, 32]) - sage(where, 154.0)) * blot(where, 9, 167.0, 0.66, 0.84) * 0.5 * shell)[ear]
    skin = m & ~mop & ~ear & (g > r * 0.80) & (g > b * 1.08) & (light > 45)
    tone = sage(where, 151.0) * (np.clip(light / 112, 0.42, 1.30) ** 1.05)[:, None]
    colour[skin] += (tone[skin] - colour[skin]) * 0.62
    front = m & (d > 20)
    # Strands of the fringe over the bare half of the forehead.
    lane = (x - 52 + 0.10 * (y - 150)) / 27
    # Uneven points in twos and threes, with their shade on the skin below.
    tips = 166 - 14 * abs(lane) + 13 * np.sin(x * 0.14 + 0.06 * y + 0.6) + 5 * np.sin(x * 0.33 + 1.0)
    strand = np.clip(0.5 + 0.28 * np.sin(x * 0.62 + 0.05 * y) + 0.22 * np.sin(x * 1.3 - 0.03 * y), 0, 1)[:, None]
    fringe = step(1.05, 0.85, abs(lane)) * step(tips + 2, tips - 2, y) * front * np.where(mop, step(126, 142, y), 1)
    colour[:] += ([34, 12, 13] + strand * [80, 30, 30] - colour) * fringe[:, None]
    under = step(1.35, 0.9, abs(lane)) * step(tips + 20, tips + 2, y) * front * ~mop * (1 - fringe)
    # Shaded sockets.
    for k in (-1, 1):
        far = np.hypot((x - 11 - k * 40) / 36, (y - 206) / 26)
        shade = step(1.45, 0.75, far) * front * (light > 25) * (r < 215)
        colour[:] += (np.array([58, 34, 34]) - colour) * (shade * 0.62)[:, None]
    q = where
    # Both lie on the front of the cheek: along its side they would run on as camouflage.
    side = np.clip((78 - d) / 30, 0, None) ** 2
    cheek = np.hypot((x + 60) / 21, (y - 232) / 19) + 1.1 * (noise(q, 13, 153.0) - 0.5) + 0.7 * side
    chin = (y - 305) / 14 + 1.4 * (noise(q, 10, 155.0) - 0.5) - abs(x - 5) / 160
    streak = np.hypot((x - 66) / 15, (y - 246) / 30) + 1.0 * (noise(q, 12, 157.0) - 0.5) + side
    red = np.array([168, 38, 28]) * (0.72 + 0.5 * noise(q, 8, 158.0))[:, None]
    # Teeth, tongue and throat keep their paint.
    bite = np.hypot((x - 5) / 52, (y - 281) / 36) < 1
    colour[:] = fangs(x, y, d, colour, front & bite)
    # The scan is flushed and smeared all over: green skin first, then his own blood.
    r, g, b = colour.T
    glow = colour.mean(1)
    flushed = step(1.02, 1.22, r / np.maximum(g, 1)) * step(10, 24, glow) * (m & (d > 0)) * ~mop * ~ear * ~bite * (y > 176) * (abs(x) < 118)
    green = sage(where, 152.0) * (np.clip(0.74 + glow / 300, 0.74, 1.22))[:, None]
    colour[:] += (green - colour) * (flushed * step(-6, 10, y - 176))[:, None]
    # Knitted brows, dark and slanting to the root of the nose, and the creases between them.
    out = abs(x - 9)
    line = 197 - 0.42 * (out - 12) + 0.0042 * np.clip(out - 12, 0, None) ** 2
    thick = np.interp(out, (8, 16, 40, 64, 72), (6, 11, 9.5, 5.5, 1))
    brow = step(1.25, 0.75, abs(y - line) / thick) * (out > 7) * (out < 73) * (0.86 + 0.14 * np.sin(x * 0.55 + y * 0.9 + 4 * noise(where, 9, 163.0)))
    colour[:] += ([40, 20, 17] - colour) * (brow * front * ~mop * 0.96)[:, None]
    knit = np.exp(-(((abs(x - 9) - 5 - 0.10 * (y - 180)) / 1.8) ** 2)) * step(168, 178, y) * step(208, 200, y)
    colour[:] *= (1 - 0.62 * knit * front * ~mop)[:, None]
    # Wrinkles over the root of the nose, folds from its wings to the corners of the mouth.
    nose = np.sin((y + 0.35 * out) * 0.80) * step(17, 9, out) * step(203, 208, y) * step(228, 221, y)
    wing = 19 + 0.92 * (y - 236) + 2.5 * np.sin(y * 0.2)
    laugh = step(230, 238, y) * step(276, 262, y) * step(6, 12, out)
    fold = np.exp(-(((out - wing) / 2.4) ** 2)) * laugh
    lit = np.exp(-(((out - wing - 6) / 3.0) ** 2)) * laugh
    colour[:] *= (1 + (0.26 * nose - 0.52 * fold + 0.20 * lit) * front * ~mop * ~bite)[:, None]
    colour[:] *= (1 - 0.55 * under)[:, None]
    # Blood soaks in at its edge and runs down in drops.
    run = step(0.35, 0.10, np.hypot((x + 62 + 3 * np.sin(y * 0.09)) / 9, np.maximum(0, abs(y - 262) - 24) / 14))
    spread = np.maximum.reduce([step(1.10, 0.55, cheek), step(-0.2, 0.6, chin) * 0.9, step(1.0, 0.5, streak) * 0.5, run * 0.6, blot(q, 6, 159.0, 0.86, 0.92)[:, 0] * step(2.6, 1.2, cheek) * 0.7])
    colour[:] += (red - colour) * (spread * front * ~bite * ~mop * 0.86)[:, None]


def outside(points, faces, seen=9, views=70):
    """Faces that anyone can see. Skull and curls move as one, so what lies between them never shows."""
    count = np.zeros(len(faces), int)
    for i in range(views):
        up = 1 - 2 * (i + 0.5) / views
        turn = i * 2.39996
        axis = np.array([np.sqrt(1 - up * up) * np.cos(turn), up, np.sqrt(1 - up * up) * np.sin(turn)])
        right = np.cross(axis, [0.1, 1, 0.05])
        right /= np.linalg.norm(right)
        p = np.column_stack([points @ right, points @ np.cross(axis, right), points @ axis])
        # From the corner of these faces: with the whole body in the picture the head fell off its edge.
        p[:, :2] -= p[np.unique(faces), :2].min(0)
        shown, _, _ = tools.raster(p[faces], 640, 640)
        found, many = np.unique(shown[shown >= 0], return_counts=True)
        count[found] += many
    return count >= seen


def thin(points, faces, many):
    """Take `many` vertices out of a surface, always the one that changes its shape least. Its rim stays."""
    points, where = np.unique(points.round(3), axis=0, return_inverse=True)
    tris = [tuple(f) for f in where.ravel()[faces] if len(set(f)) == 3]
    edges = {}
    for t in tris:
        for i in range(3):
            edges[tuple(sorted((t[i], t[i - 1])))] = edges.get(tuple(sorted((t[i], t[i - 1]))), 0) + 1
    fixed = {v for e, n in edges.items() if n != 2 for v in e}
    around = [set() for _ in points]
    for i, t in enumerate(tris):
        for v in t:
            around[v].add(i)
    cross = lambda t: np.cross(points[t[1]] - points[t[0]], points[t[2]] - points[t[0]])

    def best(v):
        ring, found = [tris[i] for i in around[v]], (np.inf, -1)
        for w in {k for t in ring for k in t} - {v}:
            if len({k for i in around[v] for k in tris[i]} & {k for i in around[w] for k in tris[i]}) != 4:
                continue
            cost = 0.0
            for t in ring:
                if w in t:
                    continue
                old, new = cross(t), cross(tuple(w if k == v else k for k in t))
                if old @ new < 0.35 * np.linalg.norm(old) * np.linalg.norm(new):
                    cost = np.inf
                    break
                cost += abs(old @ (points[w] - points[v])) + 0.02 * np.linalg.norm(new) * np.linalg.norm(points[w] - points[v])
            found = min(found, (cost, w))
        return found

    price = {v: best(v) for v in range(len(points)) if v not in fixed and around[v]}
    for _ in range(min(many, len(price) - 20)):
        v = min(price, key=lambda k: price[k][0])
        cost, w = price.pop(v)
        if not np.isfinite(cost):
            break
        for i in list(around[v]):
            t = tris[i]
            if w in t:
                for k in t:
                    around[k].discard(i)
                tris[i] = None
            else:
                tris[i] = tuple(w if k == v else k for k in t)
                around[w].add(i)
        around[v] = set()
        for k in {k for i in around[w] for k in tris[i]}:
            if k in price:
                price[k] = best(k)
    return points, np.array([t for t in tris if t])


base_assemble = tools.assemble
MANE = {}


def assemble(lod):
    points, faces, part, tube, old, texture = base_assemble(lod)
    if lod:
        return points, faces, part, tube, old, texture
    owner, middle = part[faces[:, 0]], points[faces].mean(1)
    mine = np.isin(owner, ["head", "curl"])
    keep = np.ones(len(faces), bool)
    # Temples, cheeks and jaw stay whole up to under the locks: cut off, their edge stood out in jags.
    keep[mine] = outside(points, faces[mine], 16, 240) | (owner[mine] == "head") & (middle[mine, 2] > 20) & (middle[mine, 1] > 165)
    # The scanned hair is finer than it needs to be under new curls: thinner mesh, colours from the scan.
    back = (owner == "head") & keep & ((middle[:, 1] < 128) | (middle[:, 2] < 10))
    own = faces[back]
    size = np.linalg.norm(np.cross(points[own[:, 1]] - points[own[:, 0]], points[own[:, 2]] - points[own[:, 0]]), axis=1)
    rng = np.random.default_rng(2)
    pick, r = rng.choice(len(own), 250000, p=size / size.sum()), np.sqrt(rng.random((250000, 1)))
    k = rng.random((250000, 1))
    share = np.stack([1 - r, r * (1 - k), r * k], 1)
    st = (old[own[pick]] * share).sum(1)
    MANE["at"] = (points[own[pick]] * share).sum(1)
    MANE["rgb"] = np.stack([map_coordinates(texture[:, :, i], [st[:, 1] - 0.5, st[:, 0] - 0.5], order=1, mode="nearest") for i in range(3)], 1)
    mane, net = thin(points[np.unique(own)], np.unique(own, return_inverse=True)[1].reshape(-1, 3), 612)
    faces = np.vstack([faces[keep & ~back], net + len(points)])
    points, part = np.vstack([points, mane]), np.append(part, ["mane"] * len(mane))
    tube, old = np.vstack([tube, np.zeros((len(mane), 3))]), np.vstack([old, np.zeros((len(mane), 2))])
    # Once more for the thinned scalp: only what never shows, or daylight falls through between the locks.
    kind = part[faces[:, 0]]
    mine = np.isin(kind, ["head", "curl", "mane"])
    shown = np.ones(len(faces), bool)
    shown[mine] = outside(points, faces[mine], 1, 240)
    print("hidden scalp", (~shown).sum())
    faces = faces[shown | ~np.isin(kind, ["mane", "curl"]) | (points[faces, 1].max(1) > 205)]
    # The scanned head is open below: close it from the jaw to the nape, or a tipped head shows its inside.
    head_ = np.isin(part[faces[:, 0]], ["head", "mane"])
    _, first, same = np.unique(points.round(2), axis=0, return_index=True, return_inverse=True)
    tri = first[same.ravel()][faces[head_]]
    edges = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
    known = {tuple(e) for e in edges}
    rim = np.array([e for e in edges if (e[1], e[0]) not in known and points[e, 1].min() > 225 and e[0] != e[1]])
    loop, inside = np.unique(rim, return_inverse=True)
    # The scan ends in teeth along the jaw: an even edge instead.
    group = same.ravel()
    for _ in range(6):
        at = {v: points[v].copy() for v in loop}
        for v in loop:
            beside = [at[w] for e in rim if v in e for w in e if w != v]
            if len(beside) == 2:
                points[group == group[v]] = 0.4 * at[v] + 0.3 * (beside[0] + beside[1])
    middle = np.array([[0, points[loop, 1].mean() - 14, points[loop, 2].mean()]])
    new = len(points)
    points, part = np.vstack([points, points[loop], middle]), np.append(part, ["gullet"] * (len(loop) + 1))
    tube, old = (np.vstack([k, np.zeros((len(loop) + 1, k.shape[1]))]) for k in (tube, old))
    inside = inside.reshape(-1, 2) + new
    print("gullet", len(rim), "sides")
    faces = np.vstack([faces, np.column_stack([inside[:, 1], inside[:, 0], np.full(len(rim), len(points) - 1)])])
    used, faces = np.unique(faces, return_inverse=True)
    points = points[used]
    points[:, 1] = body.pressed(points[:, 1])
    MANE["at"][:, 1] = body.pressed(MANE["at"][:, 1])
    return points, faces.reshape(-1, 3), part[used], tube[used], old[used], texture


tools.assemble = assemble
tools.scan, tools.sculpt = scan, body.sculpt
tools.STANDS_FOR = {"head": ["head", "mane", "curl"], "shirt": ["linen", "vest", "bare", "revers"], "sleeve": ["sleeve", "cuff"], "leg": ["leg", "hem"], "hem": ["leg", "hem"], "foot": ["foot", "toe"], "fore": ["fore"], "palm": ["palm"], "finger": ["finger", "palm"]}


def unwrap(points, faces, part, size, base=tools.unwrap):
    """The worker's atlas; hidden pieces get little of it, the woven cloth as much as his tie."""
    names = {"mane": "mane", "fore": "fore", "palm": "palm", "foot": "boot", "toe": "boot", "chest": "shirt", "throat": "neck", "gullet": "neck", "chain": "belt", **dict.fromkeys(("shirt", "vest", "rag", "leg", "hem", "sleeve", "cuff"), "tie")}
    return base(points, faces, np.array([names.get(k, k) for k in part], dtype=object), size)


tools.unwrap = unwrap


def project(where, facing, owner, points, faces, part, label):
    """No registered pictures: all cloth is painted in tools.cloth's place."""
    return np.full((len(where), 3), 90.0), np.ones(len(where), bool)


tools.project = project
tools.cloth = lambda where, facing, owner, tube, colour, seen: paint_all(where, facing, owner, tube, colour)
tools.scanned = lambda where, facing, owner, colour: head(where, facing, owner, colour)
tools.skin = tools.strands = lambda *a: None


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    near = None
    for lod in range(3):
        points, faces, part, mapping, indices, uv, sheet, near = tools.bake(lod, near)
        names, count = np.unique(part[faces[:, 0]].astype(str), return_counts=True)
        print("lod", lod, len(faces), dict(zip(names.tolist(), count.tolist())))
        if not lod:
            # The distant tiers take the trunk from what shows: the worker's rules for his own shirt do not apply.
            owner, ahead = near[2].astype(object), near[0][:, 2] > SPINE + 0.05 * M
            for old, new in (("shirt", "linen"), ("collar", "revers"), ("chest", "bare")):
                owner[(owner == old) & (ahead | (old != "chest"))] = new
            near = near[0], near[1], owner, near[3]
        if "--look" in sys.argv and lod == int(sys.argv[-1]):
            tools.look(sys.argv[-2], points[mapping], indices.astype(int), uv, sheet)
        material = trimesh.visual.material.PBRMaterial(baseColorTexture=Image.fromarray(sheet), metallicFactor=0)
        flipped = np.column_stack([uv[:, 0], 1 - uv[:, 1]])
        mesh = trimesh.Trimesh(body.to_scan(points)[mapping], indices, process=False, visual=trimesh.visual.TextureVisuals(uv=flipped, material=material))
        mesh.export(OUT / f"lod{lod}.glb")
        if not lod:
            mesh.export(OUT / "near.glb")
        space = body.to_scan(points)[:, [2, 1, 0]] * [1, 1, -1]
        space[:, 1] -= space[:, 1].min()
        np.savez(OUT / f"lod{lod}.pieces.npz", points=space / space[:, 1].max(), part=part.astype(str))
        np.savez(OUT / "near.pieces.npz", points=space / space[:, 1].max(), part=part.astype(str)) if not lod else None
