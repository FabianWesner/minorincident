"""Paint the shared flamingo atlas: overlapping plumage, quilled blades, scaled legs, horn bill and eye.

Run with the 3dpipeline Python: flamingo_atlas.py inf.flamingo|amb.flamingo. Alpha is a label, not transparency:
opaque marks the glowing iris (viewTraits irisMask).
"""

from pathlib import Path
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

sys.path.insert(0, str(Path(__file__).parent))
import flamingo as bird

ROOT = Path(__file__).resolve().parents[3]
W, H = bird.ATLAS
rng = np.random.default_rng(41)


def rgb(*v):
    return np.array(v, np.float32) / 255


def mix(a, b, t):
    t = np.asarray(t, np.float32)[..., None]
    return a * (1 - t) + b * t


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def noise(h, w, sy, sx, seed):
    n = gaussian_filter(np.random.default_rng(seed).standard_normal((h, w)), (sy, sx), mode="wrap")
    return (n / (n.std() + 1e-6)).astype(np.float32)


LOOKS = {
    "inf": dict(
        deep=rgb(118, 36, 44), mid=rgb(204, 80, 84), light=rgb(238, 128, 122), tip=rgb(246, 170, 142),
        quill=rgb(250, 190, 160), black=rgb(28, 22, 22), grime=0.5,
        leg=rgb(196, 112, 112), leg_dark=rgb(120, 52, 56), horn=rgb(226, 164, 156), horn_dark=rgb(36, 30, 31),
    ),
    "amb": dict(
        deep=rgb(146, 42, 48), mid=rgb(228, 92, 94), light=rgb(248, 134, 120), tip=rgb(255, 180, 146),
        quill=rgb(255, 214, 196), black=rgb(48, 23, 29), grime=0.0,
        leg=rgb(226, 112, 102), leg_dark=rgb(150, 58, 58), horn=rgb(244, 178, 152), horn_dark=rgb(38, 33, 36),
    ),
}


def vane(s, t, look, tone=0.0, seed=0, split=0.0, root=0.36):
    """Colour of a feather at quill position s (0..1) and signed vane position t (-1..1)."""
    # Barbs sweep from the quill toward the tip, in uneven locks.
    lock = s * 9 - abs(t) * 1.9 + 0.12 * np.sin(s * 17 + seed)
    barb = np.sin(lock * 13 + seed) * np.sin(lock * 5.3 + 2 * seed) + 0.6 * np.sin(lock * 47 + seed * 3)
    value = 0.60 + 0.26 * step(0.05, 0.85, s) + 0.06 * barb * step(0, 0.3, abs(t)) + tone
    value += np.where(t < 0, 0.05, -0.03) - 0.30 * step(0.55, 1.0, abs(t)) * (1 - s * 0.7)
    value -= root * (1 - step(0.0, 0.42, s))
    c = mix(look["deep"], look["mid"], np.clip(value * 2, 0, 1))
    c = mix(c, look["light"], np.clip(value * 2 - 1, 0, 1))
    edge = step(0.80, 1.0, abs(t)) * 0.45 + step(0.72, 1.0, s) * 0.65
    c = mix(c, look["tip"], np.clip(edge * step(0.35, 0.8, s), 0, 1))
    quill = np.exp(-((t / (0.055 * (1.15 - s))) ** 2)) * (1 - s**3)
    c = mix(c * (1 - 0.30 * np.exp(-(((t - 0.12) / 0.09) ** 2)) * (1 - s))[..., None], look["quill"], quill * 0.42)
    # Fine hooked barbs, and a pale worn rim along the vane.
    hair = np.sin((s * 58 - abs(t) * 13) * 2 * np.pi / 2.2 + 2 * np.sin(s * 9 + seed))
    c = c * (1 + 0.065 * hair * step(0.08, 0.3, abs(t)))[..., None]
    c = mix(c, look["tip"], 0.42 * step(0.86, 0.97, abs(t)) * step(0.2, 0.5, s))
    if split:
        # Torn barbs open wedges into the shadow below.
        for k in range(5):
            at = 0.40 + 0.115 * k + 0.03 * np.sin(k * 7 + seed)
            side = 1 if (k * 5 + int(seed)) % 3 else -1
            q = t * side
            u = s - at - 0.10 * q
            gash = step(0.0, 0.012, (0.030 + 0.012 * np.sin(k * 3 + seed)) * step(0.30, 1.0, q) - abs(u)) * (q > 0.3)
            c = mix(c, look["deep"] * 0.42, gash * split)
    return c


def paint_feathers(img, look, healthy):
    for name, _ in bird.BLADES.items():
        x, y, w, h = (int(round(v)) for v in bird.blade_rect(name))
        v, u = np.mgrid[0:h, 0:w].astype(np.float32)
        s = np.clip((u - 3) / (w - 6), 0, 1)
        t = (v - h / 2) / (h / 2 - 3)
        half = np.interp(s, *bird.VANE.T)
        t = np.clip(t / np.maximum(half, 0.06), -1.15, 1.15)
        i = bird.BLADES[name]
        if name in ("black", "flight"):
            c = vane(s, t, dict(look, deep=rgb(9, 7, 8), mid=look["black"], light=rgb(74, 38, 42) if healthy else rgb(62, 50, 48), tip=rgb(86, 66, 60), quill=rgb(84, 68, 62)), -0.02 if healthy else -0.36, i)
            if name == "black" and not healthy:
                # Burnt through: a black hollow at the root, then scorched barbs that survive toward the tip. The night fill
                # lifts everything darker than 0.12 to one flat tone, so the barbs must be lighter than that to show.
                streak = noise(h, w, 1.6, 26, 5) + 0.5 * noise(h, w, 5, 40, 6)
                c = mix(c, rgb(104, 88, 80), np.clip(streak - 0.9, 0, 0.55))
                c = mix(c, rgb(6, 4, 5), step(0.35, 0.9, noise(h, w, 5, 18, 8)) * 0.85)
                scorched = vane(s, t, look, -0.10, i) * mix(rgb(150, 112, 104), rgb(236, 206, 196), step(0.45, 1.0, s + 0.12 * np.sin(t * 23)))
                strand = np.sin((s * 7 - abs(t) * 5.5) * 5 + 2.2 * np.sin(t * 6)) + 0.7 * noise(h, w, 1.6, 30, 9)
                c = mix(c, scorched, step(-0.25, 0.35, strand - 2.3 + 2.7 * s) * 0.95)
                c = mix(c, scorched, 0.8 * np.exp(-((t / 0.05) ** 2)) * step(0.15, 0.4, s))
            if name == "flight":
                coral = vane(s, t, look, 0.0, i)
                c = mix(coral, c, step(0.42, 0.58, s + 0.05 * np.sin(t * 9) + 0.02 * np.sin(t * 41)))
        elif name == "burnt":
            # The scorched underside of a charred feather: deep red barbs with burnt gaps. Its darkest red stays above the
            # tone the night fill flattens to olive.
            c = vane(s, t, dict(look, deep=rgb(112, 22, 30), mid=rgb(168, 50, 54), light=rgb(212, 92, 84), tip=rgb(226, 120, 100), quill=rgb(240, 150, 128)), 0.0, i, 0.9 if not healthy else 0, 0.2)
            gap = np.sin((s * 9 - abs(t) * 5) * 5 + 2 * np.sin(t * 6)) + 0.7 * noise(h, w, 1.8, 30, 10)
            c = mix(c, rgb(104, 18, 26), step(0.35, 0.9, gap) * step(0.1, 0.3, abs(t)) * 0.8)
        else:
            tone = {"covert": 0.04, "short": 0.0, "pale": 0.16, "worn": 0.02, "split": -0.03}.get(name, 0.0)
            c = vane(s, t, look, tone, i * 1.7, {"split": 0.8, "worn": 0.7, "pale": 0.55, "covert": 0.4, "long": 0.4, "short": 0.25}.get(name, 0) if not healthy else 0)
            if name == "worn" and not healthy:
                # The inner half is burnt through to charcoal along the barbs.
                edge = 0.50 + 0.10 * np.sin(t * 11 + 1) + 0.05 * np.sin(t * 37) - 0.16 * abs(t)
                c = mix(c, look["black"] * 1.15, step(0.02, -0.02, s - edge) * 0.94)
            if name == "pale" and not healthy:
                c = mix(c, rgb(214, 140, 104), 0.35 * step(0.2, 0.7, s))
        img[y : y + h, x : x + w] = c


def paint_body(img, look, healthy):
    x0, y0, w, h = bird.BODY
    sections, arc = bird.outline(400)
    total = arc[-1]
    girth = np.interp(np.arange(w) / w * total, arc, _half_girth(sections))
    canvas = np.empty((h, w, 3), np.float32)
    canvas[:] = look["mid"] * 0.8
    vv, uu = np.mgrid[0:h, 0:w].astype(np.float32)
    px = w / total  # pixels per metre along the bird
    # Shingle the feathers from tail to crown so each tip covers the one behind it.
    s = 0.02
    row = 0
    while s < total - 0.13:
        along = np.interp(s, [0, 0.35, 0.72, 0.95, 1.25, 1.42, total], [0.115, 0.130, 0.110, 0.072, 0.050, 0.026, 0.020])
        width = along * np.interp(s, [0, 0.7, 1.0, 1.4], [0.34, 0.34, 0.34, 0.40])
        around = np.interp(s, arc, _half_girth(sections))
        count = max(3, int(round(around / (width * 0.92))))
        for i in range(-1, count + 1):
            cu = (i + (0.5 if row % 2 else 0) + rng.uniform(-0.16, 0.16)) / count
            cs = s + rng.uniform(-0.18, 0.18) * along
            lx, ly = along * px * rng.uniform(1.3, 1.9), width / around * h * rng.uniform(0.62, 0.76)
            # Origin toward the head, tip toward the tail.
            ox, oy = (cs + along * 0.75) * px, cu * h
            slant = rng.uniform(-0.10, 0.10)
            a0, a1 = int(max(0, ox - lx - 4)), int(min(w, ox + 4))
            b0, b1 = int(max(0, oy - ly * 1.5 - abs(slant) * lx)), int(min(h, oy + ly * 1.5 + abs(slant) * lx))
            if a1 <= a0 or b1 <= b0:
                continue
            u, v = uu[b0:b1, a0:a1], vv[b0:b1, a0:a1]
            q = (ox - u) / lx
            half = np.interp(np.clip(q, 0, 1), [0, 0.2, 0.45, 0.7, 0.87, 1], [0.6, 0.95, 1.0, 0.72, 0.38, 0.0])
            t = (v - oy - slant * (ox - u)) / ly
            tt = t / np.maximum(half, 0.05)
            inside = (q > 0) & (q < 1) & (abs(tt) < 1)
            tone = rng.uniform(-0.10, 0.12) - (0.10 if s > 1.35 else 0)
            c = vane(np.clip(q * 0.72 + 0.28, 0, 1), np.clip(tt, -1, 1), look, tone, rng.uniform(0, 6))
            patch = canvas[b0:b1, a0:a1]
            shadow = np.exp(-np.maximum(0, abs(tt) - 1) * 5) * np.exp(-np.maximum(0, q - 1) * 11) * (q > 0.15)
            patch *= 1 - 0.27 * (shadow * ~inside)[..., None]
            soft = np.clip((1 - abs(tt)) * 9, 0, 1) * step(0.0, 0.42, q)
            canvas[b0:b1, a0:a1] = np.where(inside[..., None], mix(patch, c, soft), patch)
        s += along * 0.52
        row += 1
    s = uu / px
    u = vv / h
    # The skull grades into short velvet, like the target's smooth crown.
    head = step(1.36, 1.52, s)
    fuzz = 0.5 + 0.17 * noise(h, w, 1.3, 9, 3) + 0.12 * noise(h, w, 9, 26, 4)
    velvet = mix(look["mid"] * 0.93, look["light"], np.clip(fuzz + 0.30 * (1 - u * 1.6), 0, 1))
    canvas = mix(canvas, velvet, head * 0.62)
    # Broad shade under the belly and jaw, a warm crest along the back.
    shade = 1.06 - 0.36 * step(0.55, 1.0, u) * (1 - step(0.80, 1.05, s)) - 0.12 * step(0.6, 1.0, u) * step(1.2, 1.4, s)
    canvas *= shade[..., None]
    if look["grime"]:
        # Creases and a bruise run from the socket to the nape.
        ex = (s - 1.545) / 0.075
        ey = (u - 0.42) / 0.30
        ring = np.hypot(ex, ey)
        canvas = mix(canvas, rgb(112, 40, 42), 0.30 * np.exp(-(((ring - 1.05) / 0.35) ** 2)))
    img[y0 : y0 + h, x0 : x0 + w] = canvas


def _half_girth(sections):
    a = np.hypot(sections[:, 0] - sections[:, 2], sections[:, 1] - sections[:, 3]) / 2
    b = sections[:, 4]
    return np.maximum(0.02, np.pi * (3 * (a + b) - np.sqrt((3 * a + b) * (a + 3 * b))) / 2)


def cells(h, w, nx, ny, seed):
    """Rounded shields: distance to the border between the two nearest jittered seeds."""
    r = np.random.default_rng(seed)
    pts = [((i + 0.5 * (j % 2) + r.uniform(-0.25, 0.25)) * w / nx, (j + 0.5 + r.uniform(-0.2, 0.2)) * h / ny)
           for j in range(-1, ny + 1) for i in range(-1, nx + 1)]
    v, u = np.mgrid[0:h, 0:w].astype(np.float32)
    best, second, tone = np.full((h, w), 1e9, np.float32), np.full((h, w), 1e9, np.float32), np.zeros((h, w), np.float32)
    for x, y in pts:
        d = np.hypot((u - x) / (w / nx), (v - y) / (h / ny))
        near = d < best
        second = np.where(near, best, np.minimum(second, d))
        tone = np.where(near, r.uniform(-1, 1), tone)
        best = np.where(near, d, best)
    return second - best, tone


def paint_leg(img, look):
    x, y, w, h = bird.LEG
    border, tone = cells(h, w, 34, 5, 21)
    v, u = np.mgrid[0:h, 0:w].astype(np.float32)
    height = 0.82 - bird.LEG_SPAN * u / w
    c = mix(look["leg_dark"], look["leg"], np.clip(0.52 + 0.40 * step(0.0, 0.24, border) + 0.11 * tone, 0, 1))
    c = mix(c, look["tip"], 0.30 * step(0.25, 0.8, border))
    knee = np.exp(-(((height - 0.47) / 0.045) ** 2)) + 0.8 * np.exp(-(((height - 0.085) / 0.035) ** 2))
    c = mix(c, look["deep"] * 1.15, 0.38 * knee)
    # Plumage runs down the thigh and breaks into points.
    barb = 0.5 + 0.5 * np.sin(v / h * 2 * np.pi * 7 + 1.4 * np.sin(v / h * 2 * np.pi * 3))
    plume = 1 - step(0.0, 0.03, 0.675 + 0.0 * u - height - 0.05 * barb)
    q = vane(np.clip((0.82 - height) / 0.17, 0, 1), (v / h * 7 % 1) * 2 - 1, look, 0.0, 2)
    c = mix(c, q, plume)
    img[y : y + h, x : x + w] = c


def paint_toe(img, look):
    x, y, w, h = bird.TOE
    v, u = np.mgrid[0:h, 0:w].astype(np.float32)
    s, t = u / w, v / h
    plate = np.sin((s * 11 + 0.25 * np.sin(t * 5)) * 2 * np.pi)
    border, tone = cells(h, w, 18, 6, 8)
    c = mix(look["leg_dark"], look["leg"], np.clip(0.55 + 0.10 * step(-0.95, -0.3, plate) + 0.12 * tone - 0.20 * (1 - step(0.02, 0.16, border)) - 0.35 * step(0.6, 1, t), 0, 1))
    c = mix(c, look["leg_dark"], 0.55 * np.exp(-(((s - 0.25) / 0.03) ** 2)) + 0.55 * np.exp(-(((s - 0.52) / 0.03) ** 2)))
    c = mix(c, look["tip"], 0.20 * step(0.0, 0.9, plate) * (1 - t))
    claw = step(0.745, 0.765, s + 0.012 * np.sin(t * 9))
    horn = mix(rgb(66, 52, 47), rgb(142, 120, 108), np.clip(0.75 - t * 0.8 + 0.10 * np.sin(t * 60 + s * 9), 0, 1))
    horn = horn * (1 - 0.35 * step(0.85, 1.0, s))[..., None]
    c = mix(c, look["leg_dark"] * 0.7, np.exp(-(((s - 0.745) / 0.012) ** 2)) * 0.8)
    img[y : y + h, x : x + w] = mix(c, horn, claw)


def paint_bill(img, look, healthy):
    for rect, black_at, lower in ((bird.BILL, 0.575, False), (bird.JAW, 0.50 if healthy else 0.36, True)):
        x, y, w, h = rect
        v, u = np.mgrid[0:h, 0:w].astype(np.float32)
        s, t = u / w, v / h  # root to tip, culmen to biting edge
        grain = 0.5 + 0.045 * noise(h, w, 2, 12, 31) + 0.09 * noise(h, w, 14, 20, 32)
        c = mix(look["horn"] * 0.80, look["horn"] * 1.08, np.clip(grain + 0.25 * (1 - t), 0, 1))
        if lower:
            c = mix(c, look["mid"] * 0.86, 1 - step(0.02, 0.26, s + 0.05 * np.sin(t * 7)))
        else:
            # The skull's skin runs past the join and thins out over the horn.
            rim = s - 0.205 - 0.05 * np.sin(t * 3.2 + 0.4) - 0.016 * noise(h, w, 3, 60, 35)
            c = mix(c, look["mid"] * 0.80, 1 - step(-0.045, 0.045, rim))
            c = mix(c, look["deep"], 0.16 * np.exp(-(((rim - 0.02) / 0.03) ** 2)))
        crack = 0.013 * noise(h, w, 2.2, 400, 33) + 0.018 * np.sin(t * 17 + 1) + 0.010 * np.sin(t * 53)
        dark = step(-0.006, 0.010, s - black_at - crack - (0.05 * t if not lower else 0.18 * (t - 0.5)))
        ink = mix(look["horn_dark"], rgb(92, 82, 80), np.clip(0.18 + 0.12 * noise(h, w, 1.4, 22, 34) + 0.40 * np.exp(-(((t - 0.22) / 0.13) ** 2)), 0, 0.8))
        fringe = np.exp(-(((s - black_at - crack + 0.012 - (0.05 * t if not lower else 0.18 * (t - 0.5))) / 0.02) ** 2))
        c = mix(c, look["deep"], fringe * 0.30)
        c = mix(c, ink, dark)
        if not lower:
            # Nostril, then the shaded biting edge.
            if healthy:
                # A calm bird's nostril is a narrow slit along the horn.
                slit = np.hypot((s - 0.375) * w / 34, ((t - 0.42) * h + 0.25 * (s - 0.375) * w) / 9)
                c = mix(c, look["tip"], 0.35 * step(1.9, 1.3, slit))
                c = mix(c, look["deep"] * 0.45, step(1.15, 0.8, slit))
            else:
                r = np.hypot((s - 0.385) * w, (t - 0.40) * h * 0.80)
                c = mix(c, look["tip"], 0.6 * step(34, 27, np.hypot((s - 0.392) * w, (t - 0.42) * h * 0.80)))
                c = mix(c, look["deep"] * 0.8, step(28, 21, r))
                c = mix(c, look["deep"] * 0.35, step(19, 8, np.hypot((s - 0.380) * w, (t - 0.385) * h * 0.80)))
            lip = step(0.80, 0.86, t)
            c = mix(c, look["deep"] * 0.55, np.exp(-(((t - 0.79) / 0.013) ** 2)) * (1 - dark * 0.6))
            c = mix(c, mix(look["horn"] * 0.72, look["horn_dark"], dark), lip * 0.8)
        elif not healthy:
            # The culmen side of the lower horn is the open mouth.
            mouth = 1 - step(0.34, 0.42, t + 0.015 * np.sin(s * 40))
            throat = mix(rgb(74, 16, 20), rgb(176, 84, 74), np.clip(1.5 * abs(t - 0.05) * 2 + 0.3 * s, 0, 1))
            c = mix(c, throat, mouth * (1 - 0.35 * dark))
            c = mix(c, rgb(24, 14, 15), np.exp(-(((t - 0.39) / 0.02) ** 2)) * 0.7)
        img[y : y + h, x : x + w] = c


def paint_eye(img, alpha, look, healthy):
    x, y, w, h = bird.EYE
    v, u = np.mgrid[0:h, 0:w].astype(np.float32)
    dx, dy = (u / w - 0.5) * 2, (v / h - 0.5) * 2
    r = np.hypot(dx, dy) * 0.083 / 0.0625 * (278 / 268)
    if healthy:
        c = np.empty((h, w, 3), np.float32)
        turn = np.arctan2(dy, dx)
        # Downy lids, a dark waterline, then a brown iris that nearly fills the lens.
        c[:] = look["mid"] * 0.80
        c = mix(c, look["deep"] * 0.9, 0.7 * step(1.34, 1.12, r))
        lash = step(0.55, 0.8, np.sin(turn * 26)) * step(-0.25, -0.5, dy) * step(1.34, 1.22, r)
        c = mix(c, rgb(40, 18, 20), 0.85 * lash)
        c = mix(c, rgb(34, 16, 18), step(1.10, 1.02, r))
        c = mix(c, rgb(226, 204, 184), step(0.97, 0.92, r))
        iris = mix(rgb(206, 138, 58), rgb(104, 54, 22), step(0.42, 0.86, r) + 0.14 * np.sin(turn * 34))
        iris = iris * (1 - 0.35 * step(0.1, -0.6, dy))[..., None]
        c = mix(c, iris, step(0.90, 0.85, r))
        c = mix(c, rgb(30, 14, 12), np.exp(-(((r - 0.87) / 0.045) ** 2)) * 0.8)
        c = mix(c, rgb(12, 9, 11), step(0.55, 0.50, r))
        c = mix(c, rgb(255, 255, 255), step(0.17, 0.12, np.hypot(dx - 0.16, dy + 0.20)))
        c = mix(c, rgb(214, 170, 130), 0.6 * step(0.12, 0.05, np.hypot(dx + 0.24, dy - 0.30)))
        # The upper lid rests on the iris, so the bird looks calm instead of startled.
        lid = -0.50 + 0.22 * dx**2
        c = mix(c, rgb(30, 14, 16), step(0.03, -0.01, dy - lid) * step(1.10, 1.02, r))
        c = mix(c, look["mid"] * 0.72, step(0.0, -0.05, dy - lid + 0.07) * step(1.02, 0.96, r))
        a = np.full((h, w), 0.5, np.float32)
    else:
        rim = mix(rgb(30, 18, 19), rgb(86, 52, 50), np.clip(0.5 - 0.6 * dy + 0.05 * noise(h, w, 3, 3, 51), 0, 1) * np.exp(-(((r - 1.20) / 0.10) ** 2)))
        c = rim
        mottled = noise(h, w, 5, 5, 52) * 0.5 + noise(h, w, 1.6, 1.6, 53) * 0.5
        heat = np.clip(1.02 - 1.0 * r**1.6 + 0.12 * mottled + 0.16 * dy, 0, 1)
        ember = mix(rgb(118, 6, 10), rgb(255, 52, 26), np.clip(heat * 1.7, 0, 1))
        ember = mix(ember, rgb(255, 156, 60), np.clip(heat * 2.2 - 1.0, 0, 1))
        c = mix(c, ember, step(1.02, 0.97, r))
        # The iris label sets how much of the lens burns red. The hot core keeps some of its painted orange.
        burn = 0.90 * step(0.05, 0.62, heat) - 0.62 * step(0.62, 0.97, heat)
        a = np.where(r < 1.0, 0.91 + 0.08 * np.clip(0.18 + 0.64 * burn, 0, 1), 0.5).astype(np.float32)
    img[y : y + h, x : x + w] = c
    alpha[y : y + h, x : x + w] = a


def main(name):
    healthy = name.startswith("amb.")
    look = LOOKS["amb" if healthy else "inf"]
    img = np.empty((H, W, 3), np.float32)
    img[:] = look["mid"]
    alpha = np.full((H, W), 0.5, np.float32)
    paint_body(img, look, healthy)
    paint_feathers(img, look, healthy)
    paint_leg(img, look)
    paint_toe(img, look)
    paint_bill(img, look, healthy)
    paint_eye(img, alpha, look, healthy)
    data = np.dstack([img, alpha] if not healthy else [img])
    full = Image.fromarray((np.clip(data, 0, 1) * 255 + 0.5).astype(np.uint8))
    folder = ROOT / "public/assets/models/skinned"
    for lod in range(3):
        # Every distance reads the same drawing.
        size = (W >> lod, H >> lod)
        bands = [b.resize(size, Image.Resampling.BOX) for b in full.split()]
        Image.merge(full.mode, bands).save(folder / f"skin.{name}.lod{lod}.webp", quality=92, method=6)


if __name__ == "__main__":
    for name in sys.argv[1:]:
        main(name)
