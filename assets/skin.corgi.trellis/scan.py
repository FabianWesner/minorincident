"""The companion's coat, painted on his own scan (tools/blender/figures/scan_coat.py). Run before build.py:

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.corgi.trellis/scan.py
"""

from pathlib import Path
import sys

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from scan_coat import Coat, deliver, mix, noise, smooth, unit  # noqa: E402

BELL = (0.462, 0.345, -0.07)
# Centre, reach and gain: where the reducer spends its triangles and the unwrapper its texels.
FOCUS = [((0.50, 0.66, 0), 0.22, 1.7), ((0.62, 0.56, 0), 0.10, 1.4), (BELL, 0.07, 2.2)]


def flow(p):
    """The way his hair lies: back from the nose, down over the flanks and legs, up the tail."""
    x, y, z = p.T
    side = np.sign(z) * np.minimum(abs(z) / 0.2, 1)
    way = np.column_stack([np.full(len(p), -0.75), np.full(len(p), -0.55), 0.12 * side])
    leg = smooth(0.34, 0.20, y)
    mix(way, [-0.12, -1.0, 0.0], leg)
    chest = smooth(0.30, 0.42, x) * smooth(0.50, 0.42, y)
    mix(way, [-0.15, -1.0, 0.0], chest)
    head = smooth(0.24, 0.33, x) * smooth(0.47, 0.53, y)
    out = p - [0.70, 0.555, 0]
    out[:, 1] *= 0.9
    way += (unit(out) - way) * head[:, None]
    ear = smooth(0.70, 0.76, y) * smooth(0.10, 0.14, abs(z)) * smooth(0.1, 0.16, x)
    way += (np.column_stack([np.full(len(p), -0.1), np.ones(len(p)), side * 0.25]) - way) * ear[:, None]
    tail = smooth(-0.40, -0.45, x) * smooth(0.40, 0.46, y)
    mix(way, [-0.25, 1.0, 0.0], tail)
    return unit(way)


def paint(coat, rgb):
    p, n = coat.p, coat.n
    x, y, z = p.T
    a = abs(z)
    red, green, blue = rgb.T
    warm = red - blue
    orange = smooth(0.20, 0.42, warm) * smooth(0.0, 0.10, green - blue) * smooth(1.05, 0.86, y + 0)
    collar = smooth(0.25, 0.40, red - green) * smooth(0.10, 0.02, abs(green - blue)) * (y < 0.60)
    ear = (y > 0.68) & (a > 0.09) & (x > 0.05) & (x < 0.48)
    pack = ~ear & (x > -0.34) & (x < 0.16) & (y > 0.355) & ((a > 0.17) | (y > 0.60))
    cloth = pack & (blue > red * 0.95)
    kit = pack & ~cloth & (warm > 0.18) & (((a > 0.235) & (y > 0.40)) | (y > 0.655))
    fur = ~(cloth | kit) & (collar < 0.3)
    dark = rgb.max(1) < 0.30
    light = rgb @ [0.3, 0.6, 0.1]
    cream = fur & ~dark & (orange < 0.5) & (warm < 0.22) & (light > 0.55)
    bell = (np.linalg.norm(p - BELL, axis=1) < 0.075) & (warm > 0.25) & (green > red * 0.50)
    # The scan left bald cream patches on the backs of the ears.
    inner = ear & (red > green * 1.35) & (green < blue * 1.25)
    back = ear & ~inner & (orange < 0.95) & ((n[:, 0] < 0.25) | (y > 0.78))
    c = rgb.copy()
    ginger = [0.80, 0.405, 0.110]
    o = fur & ~dark & ~inner & ~bell
    amount = np.where(o, np.where(back, 1.0, orange), 0.0)
    shade = np.clip(light / 0.50, 0.75, 1.2)
    shade[back] = 1
    mix(c, ginger, amount)
    c *= (1 + amount * (shade - 1) * 0.7)[:, None]
    # Darker saddle and brow, golden cheeks and shins.
    mix(c, [0.66, 0.290, 0.070], amount * 0.55 * smooth(0.52, 0.70, y) * smooth(0.36, 0.1, x))
    mix(c, [0.90, 0.53, 0.20], amount * 0.45 * smooth(0.50, 0.34, y))
    white = np.where(cream & ~back, 1.0, 0.0) * smooth(0.5, 0.2, orange)
    mix(c, [0.95, 0.885, 0.80], white * 0.8)
    mix(c, [0.88, 0.71, 0.54], white * 0.35 * smooth(0.30, 0.05, y) * smooth(-0.1, 0.5, noise(p, 9) - 0.2))
    # Inner ears: rosy, darker at the bottom, cream hair along the front edge.
    k = inner.astype(float)
    mix(c, [0.80, 0.42, 0.36], k)
    mix(c, [0.50, 0.20, 0.17], k * smooth(0.86, 0.72, y) * 0.65)
    # The smile, the bell, and the dark saddle blanket between the bags.
    mix(c, [0.16, 0.07, 0.06], ((x > 0.50) & (y > 0.44) & (y < 0.60) & (light < 0.5) & (warm < 0.25)) * 0.8)
    mix(c, np.array([0.93, 0.60, 0.13]) * np.clip(light / 0.55, 0.4, 1.3)[:, None], bell * 0.9)
    under = (x > -0.31) & (x < 0.07) & (y > 0.52) & (y < np.where(x > -0.02, 0.62, 0.80)) & ~ear & (a < 0.24) & (cream | dark | (orange > 0.5)) & ~cloth & ~kit
    mix(c, [0.24, 0.15, 0.10], under * 0.9)
    # Red leather and blue canvas in the tones of the picture.
    red_leather = (collar > 0.4) & (y < 0.62)
    mix(c, [0.55, 0.045, 0.05], 0.85 * red_leather)
    canvas = cloth.astype(float)
    mix(c, np.array([0.30, 0.32, 0.43]) * np.clip(light / 0.24, 0.55, 1.35)[:, None], canvas * 0.85)
    weave = 0.5 * np.sin((x + y * 0.3) * 700) + 0.5 * np.sin((y - x * 0.2) * 700)
    c *= (1 + canvas * (0.05 * weave + 0.10 * (noise(p, 60) - 0.5)))[:, None]
    coat.shade(c, np.where(fur, 1.0, 0.55), 1.25)
    # Hair.
    strands = fur & ~dark & ~bell & ~under & (x < 0.655)
    thin = np.where(inner, 0.35, 1.0) * np.where((x > 0.5) & (y > 0.45), 0.45, 1.0) * strands
    coarse = coat.comb(c, thin * np.where(cream, 0.6, 1.0))
    tips = thin * smooth(0.9, 2.2, coarse) * amount
    mix(c, [0.97, 0.62, 0.27], tips * 0.45)
    return c


if __name__ == "__main__":
    deliver(Coat("astra-live-corgi", flow, paint), 1536, 5850, FOCUS)
