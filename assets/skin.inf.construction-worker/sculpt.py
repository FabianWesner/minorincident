"""Clean body of the construction worker, lofted piece by piece over the fitted scan.

    ~/.venvs/3dpipeline/bin/python assets/skin.inf.construction-worker/sculpt.py

The decimated scan tore at the armpits, bent each knee over one edge and carried loose shards. Here
each garment is its own closed tube with its own joint weights, so a raised arm slides in the vest
instead of pulling it along. Coordinates are the crowd's bind space: X ahead, Y up, Z to his right.
Rewrites the infected bakes. It always reads them from BASE (a git revision) and can be run
repeatedly. Run after bake-civilians and portrait_atlas.py, before paint.py.
"""

import gzip
import hashlib
import json
import subprocess
from pathlib import Path

import numpy as np
from scipy.interpolate import PchipInterpolator, RBFInterpolator
from scipy.ndimage import gaussian_filter1d, median_filter
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
INDEX = ROOT / "src/assets/civilianBakes.json"
BASE = "fc9c6fc17"
PARTS = ["root", "hip", "torso", "head", "armL", "armR", "foreArmL", "foreArmR", "handL", "handR",
         "legL", "legR", "shinL", "shinR", "footL", "footR"]
P = {name: i for i, name in enumerate(PARTS)}
LIMBS = [("armL", "foreArmL", "handL"), ("armR", "foreArmR", "handR"), ("legL", "shinL", "footL"), ("legR", "shinR", "footR"), ("head",)]


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def git(path):
    return subprocess.run(["git", "show", f"{BASE}:{path}"], cwd=ROOT, check=True, capture_output=True).stdout


def read(lod):
    """Header and named arrays of the scan's own bake."""
    path = json.loads(git("src/assets/civilianBakes.json"))[f"inf.construction-worker:lod{lod}:infected"]
    data = gzip.decompress(git("public" + path))
    length = int.from_bytes(data[:4], "little")
    header = json.loads(data[4 : 4 + length])
    offset, arrays = (length + 7) // 4 * 4, {}
    for item in header["arrays"]:
        a = np.frombuffer(data, "<u4" if item.get("uint") else "<f4", item["length"], offset)
        arrays[item["name"]] = a.reshape(-1, item["size"])
        offset += a.nbytes
    return header, arrays


class Scan:
    """The fitted scan as a surface to measure."""

    def __init__(self):
        _, a = read(0)
        self.p, self.f = a["position"].astype(float), a["index"].reshape(-1, 3).astype(int)
        self.part = a["_part_index"][:, 0].astype(int)
        self.plain = (a["_vein"][:, 0] < 1024) & (a["_emissive"][:, 0] < 1)

    def rays(self, origin, way, parts, reach=0.7):
        """Farthest hit along each ray on the given parts. NaN where it misses."""
        keep = np.isin(self.part[self.f], [P[k] for k in parts]).all(1) & self.plain[self.f].all(1)
        tri = self.p[self.f[keep]]
        a, u, v = tri[:, 0], tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]
        out = np.full(len(way), np.nan)
        for i, (o, d) in enumerate(zip(np.broadcast_to(origin, way.shape), way)):
            h = np.cross(d, v)
            det = (u * h).sum(1)
            det = np.where(abs(det) < 1e-12, np.inf, det)
            s = o - a
            x = (s * h).sum(1) / det
            q = np.cross(s, u)
            y = (d * q).sum(1) / det
            t = (v * q).sum(1) / det
            hit = (x >= -1e-6) & (y >= -1e-6) & (x + y <= 1 + 1e-6) & (t > 0.01) & (t < reach)
            if hit.any():
                out[i] = t[hit].max()
        return out


def median(r, size):
    """Median over rows and, round the body, columns."""
    k = size[1]
    return median_filter(np.concatenate([r[:, -k:], r, r[:, :k]], 1), size, mode="nearest")[:, k:-k]


def heal(r):
    """Fill misses along each row of a radius map, then drop its outliers."""
    r = r.copy()
    n = r.shape[1]
    for row in r:
        ok = np.isfinite(row)
        if ok.sum() < 3:
            row[:] = np.nan
            continue
        at = np.flatnonzero(ok)
        row[~ok] = np.interp(np.flatnonzero(~ok), np.r_[at - n, at, at + n], np.tile(row[ok], 3))
    for j in range(n):
        ok = np.isfinite(r[:, j])
        r[~ok, j] = np.interp(np.flatnonzero(~ok), np.flatnonzero(ok), r[ok, j])
    return median(r, (3, 3))


class Body:
    def __init__(self):
        self.pieces = []

    def add(self, name, grid, weights, closed=True):
        """A grid of rows by columns. Columns run so that rows x columns faces outward.
        `weights` maps joint to a value per row, or per vertex."""
        grid = np.asarray(grid, float)
        if closed:
            grid = np.concatenate([grid, grid[:, :1]], 1)
        m, n = grid.shape[:2]
        w = np.zeros((m, n, 19))
        for joint, value in weights.items():
            value = np.broadcast_to(np.asarray(value, float).reshape(-1, 1) if np.ndim(value) == 1 else value, (m, n) if not (closed and np.ndim(value) == 2) else (m, n - 1))
            if value.shape[1] != n:
                value = np.concatenate([value, value[:, :1]], 1)
            w[:, :, P[joint]] = value
        w /= w.sum(2, keepdims=True)
        faces = []
        for j in range(m - 1):
            for i in range(n - 1):
                a, b, c, d = j * n + i, j * n + i + 1, (j + 1) * n + i, (j + 1) * n + i + 1
                faces += [(a, b, d), (a, d, c)]
        p = grid.reshape(-1, 3)
        faces = np.array(faces)
        area = np.linalg.norm(np.cross(p[faces[:, 1]] - p[faces[:, 0]], p[faces[:, 2]] - p[faces[:, 0]]), axis=1)
        faces = faces[area > 1e-7]
        centre = p.mean(0)
        if closed and np.einsum("ij,ij->", p[faces[:, 0]] - centre, np.cross(p[faces[:, 1]] - centre, p[faces[:, 2]] - centre)) < 0:
            faces = faces[:, ::-1]
        self.pieces.append(dict(name=name, grid=grid, faces=faces, weights=w.reshape(-1, 19)))
        return self.pieces[-1]


def oval(n, power=2.0, start=0.0):
    t = start + np.arange(n) * 2 * np.pi / n
    s, c = np.sin(t), np.cos(t)
    return np.sign(c) * abs(c) ** (2 / power), np.sign(s) * abs(s) ** (2 / power)


def spline(points, steps):
    p = np.asarray(points, float)
    q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for t in np.linspace(0, len(p) - 1, steps):
        i = min(int(t), len(p) - 2)
        u = t - i
        a, b, c, d = q[i : i + 4]
        out.append(0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u**2 + (3 * b - a - 3 * c + d) * u**3))
    return np.array(out)


def tube(rows, n, across, start=0.0, power=2.0):
    """Tube along a path. Rows: x, y, z, half width along `across`, half depth beside it."""
    rows = np.asarray(rows, float)
    c, s = oval(n, power, start)
    rings = []
    for i, (x, y, z, w, h) in enumerate(rows):
        t = rows[min(i + 1, len(rows) - 1), :3] - rows[max(i - 1, 0), :3]
        t /= np.linalg.norm(t)
        side = np.asarray(across, float) - t * np.dot(across, t)
        side /= np.linalg.norm(side)
        out = np.cross(t, side)
        rings.append(np.array([x, y, z]) + c[:, None] * side * w + s[:, None] * out * h)
    return np.array(rings)


def ends(grid, first=True, last=True):
    """Close a tube's ends in a point."""
    rows = [*([np.repeat(grid[0].mean(0)[None], grid.shape[1], 0)] if first else []), *grid,
            *([np.repeat(grid[-1].mean(0)[None], grid.shape[1], 0)] if last else [])]
    return np.array(rows)


# ---------------------------------------------------------------- helmet

TILT = np.radians(31)
HAT = np.array([-0.252, 1.408, -0.008])
AHEAD, UPWARD = np.array([np.cos(TILT), np.sin(TILT), 0]), np.array([-np.sin(TILT), np.cos(TILT), 0])


def hat(x, y, z):
    return HAT + np.multiply.outer(x, AHEAD) + np.multiply.outer(y, UPWARD) + np.multiply.outer(z, [0, 0, 1.0])


def dome(angle, rise, swell=0.0):
    """Point of the shell: angle round the head (0 ahead), rise 0 at the brim to 1 on top."""
    a = rise * np.pi / 2
    flat = np.cos(a) ** 0.82
    return hat((0.253 + swell) * np.cos(angle) * flat - 0.012, (0.262 + swell) * np.sin(a), (0.213 + swell) * np.sin(angle) * flat)


def helmet(g, lod):
    n, m = ((26, 6), (9, 3), (7, 2))[lod]
    t = np.arange(n) * 2 * np.pi / n
    peak = lambda a: 0.052 + 0.014 * np.clip(np.cos(a), 0, 1) ** 2 + 0.008 * np.clip(-np.cos(a), 0, 1)

    def rim(out, y):
        c, s = np.cos(t), np.sin(t)
        w = peak(t) * out
        return hat((0.253 + w) * c - 0.012, np.full(n, y) - 0.012 * np.clip(c, 0, 1) * out, (0.213 + w) * s)

    inside = hat(0.2 * np.cos(t) - 0.012, np.full(n, 0.035), 0.17 * np.sin(t))
    # Underside, thick lip, top of the brim, then the shell.
    rows = [inside, rim(0.93, -0.02), rim(1, -0.01), rim(0.94, 0.004), rim(0.16, 0.014)]
    if lod == 1:
        rows = [inside, rim(1, -0.016), rim(0.1, 0.012)]
    if lod == 2:
        rows = [inside, rim(1, -0.016)]
    rows += [dome(t, np.full(n, r)) for r in np.linspace(0.07 if not lod else 0.1 if lod == 1 else 0.3, 0.86 if not lod else 0.7, m)]
    rows.append(dome(t, np.full(n, 1.0)))
    g.add("helmet", rows, {"head": 1})
    if lod:
        return
    ridge(g, 10, 0.056)
    # Clips where the harness meets the brim.
    for a in np.radians([30, 67, 113, -79, -125]):
        base = dome(a, 0.1)
        out = hat(np.cos(a), 0.0, np.sin(a)) - HAT
        side = np.cross(UPWARD, out)
        up = UPWARD - out * 0.25
        box = lambda w, h, d: np.array([base + side * (x * w) + up * (y * h) + out * d for x, y in ((-1, -1), (-1, 1), (1, 1), (1, -1))])
        g.add("clip", [box(0.034, 0.026, -0.02), box(0.031, 0.023, 0.022), box(0.021, 0.014, 0.028), box(0, 0, 0.028)], {"head": 1})


def ridge(g, m, half):
    """The raised band from brow to nape."""
    rows = []
    for a in np.linspace(0.13, np.pi - 0.13, m):
        # Round the crown in the middle plane.
        rise = 1 - abs(a / (np.pi / 2) - 1)
        way = 0.0 if a < np.pi / 2 else np.pi
        low, high = dome(np.array(way), np.array(rise), -0.014), dome(np.array(way), np.array(rise), 0.018)
        z = np.array([0, 0, 1.0])
        wide = half * (0.82 + 0.18 * np.sin(a))
        rows.append([low - z * wide, high - z * wide * 0.8, high + (high - low) * 0.1, high + z * wide * 0.8, low + z * wide])
    p = g.add("ridge", np.array(rows), {"head": 1}, closed=False)
    orient(p, HAT)


def orient(piece, centre):
    """Face an open strip away from a point."""
    p, f = piece["grid"].reshape(-1, 3), piece["faces"]
    n = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
    if (n * (p[f].mean(1) - centre)).sum() < 0:
        piece["faces"] = f[:, ::-1]


# ---------------------------------------------------------------- head

SKULL = np.array([-0.2, 0, 0])
MOUTH = (1.216, 0.0)


def head(g, scan, lod):
    if lod == 0:
        angles = np.radians([0, 7, 15, 24, 34, 45, 57, 71, 88, 112, 146, 180])
        ys = np.r_[1.098, 1.12, np.arange(1.145, 1.46, 0.0245), 1.488, 1.52, 1.545]
    elif lod == 1:
        angles, ys = np.radians([0, 30, 75, 180]), np.array([1.12, 1.19, 1.3, 1.53])
    else:
        angles, ys = np.radians([0, 45, 110, 180]), np.array([1.12, 1.24, 1.53])
    fine = np.radians(np.arange(0, 360, 5))
    levels = np.arange(1.09, 1.5, 0.0107)
    way = np.column_stack([np.cos(fine), np.zeros(len(fine)), np.sin(fine)])
    r = np.array([scan.rays(SKULL + [0, y, 0], way, ["head", "torso"]) for y in levels])
    front = np.minimum(fine, 2 * np.pi - fine)
    limit = np.interp(front, np.radians([0, 45, 62, 80, 100, 130, 180]), [0.27, 0.25, 0.222, 0.198, 0.19, 0.195, 0.2])
    r = np.minimum(np.where(np.isfinite(r), r, limit), limit)
    r = median(r, (3, 3))
    r = gaussian_filter1d(gaussian_filter1d(r, 0.7, 1, mode="wrap"), 0.8, 0)
    # Even the sides: the scan's skull leans.
    r = 0.65 * r + 0.35 * r[:, (-np.arange(len(fine))) % len(fine)]
    turn = np.r_[angles, 2 * np.pi - angles[-2:0:-1]]
    rows = []
    for y in ys:
        line = np.array([np.interp(y, levels, r[:, k]) for k in range(len(fine))])
        q = np.interp(turn, np.r_[fine, 2 * np.pi], np.r_[line, line[0]])
        # The jaw narrows into the neck.
        q *= 1 - 0.1 * smooth(1.135, 1.09, y) - 0.2 * smooth(1.22, 1.13, y) * smooth(0.1, -0.7, np.cos(turn)) - (0.12 * smooth(1.42, 1.5, y) + 0.3 * smooth(1.49, 1.55, y)) * (1 if lod == 0 else 0.4)
        x, z = q * np.cos(turn), q * np.sin(turn)
        u, v = z / 0.075, (y - MOUTH[0]) / 0.058
        hollow = np.where(np.cos(turn) > 0.5, np.exp(-((u**2 + v**2) ** 2)), 0)
        # Nose, brow, cheekbones and sockets, too fine for the scan.
        bump = lambda cz, cy, sz, sy: np.exp(-(((abs(z) - cz) / sz) ** 2) - ((y - cy) / sy) ** 2) * (np.cos(turn) > 0.3)
        relief = 0.022 * bump(0, 1.334, 0.026, 0.02) + 0.01 * bump(0, 1.37, 0.018, 0.035) + 0.012 * bump(0.05, 1.418, 0.05, 0.016)
        relief += 0.01 * bump(0.1, 1.318, 0.035, 0.025) - 0.01 * bump(0.075, 1.374, 0.035, 0.018)
        x = x + (relief - 0.03 * hollow if lod == 0 else 0)
        rows.append(np.column_stack([SKULL[0] + x, np.full(len(turn), y), z]))
    under = rows[0] * [1, 0, 1]
    under = SKULL * [1, 0, 1] + (under - SKULL * [1, 0, 1]) * 0.5 + [0, 1.09, 0]
    g.add("head", [under, *rows], {"head": 1})
    if lod:
        return
    # Ears.
    for s in (-1, 1):
        c = np.array([-0.205, 1.262, s * 0.197])
        a = np.arange(8) * np.pi / 4
        ring = lambda k, d: c + np.column_stack([np.cos(a) * 0.036 * k - 0.35 * d, np.sin(a) * 0.052 * k + 0.1 * d, np.full(8, s * d)])
        g.add("ear", ends(np.array([ring(0.8, -0.02), ring(1, 0.02), ring(0.6, 0.024)]), False), {"head": 1})
    # The torn flap that hangs off the chin.
    flap = [(-0.005, 1.175, -0.012, 0.05, 0.02), (0.018, 1.15, -0.018, 0.044, 0.018), (0.03, 1.125, -0.03, 0.03, 0.013), (0.034, 1.1, -0.04, 0.015, 0.009), (0.034, 1.075, -0.046, 0.003, 0.003)]
    g.add("flap", ends(tube(flap, 5, (0, 0, 1))), {"head": 1})
    # Ragged hair under the brim: root, middle, tip, width.
    locks = []
    for s in (-1, 1):
        locks += [
            [(-0.12, 1.42, s * 0.185), (-0.115, 1.355, s * 0.178), (-0.13, 1.295, s * 0.172), 0.026],
            [(-0.25, 1.36, s * 0.19), (-0.262, 1.28, s * 0.208), (-0.275, 1.205, s * 0.205), 0.034],
            [(-0.32, 1.32, s * 0.16), (-0.345, 1.235, s * 0.172), (-0.365, 1.165, s * 0.172), 0.038],
            [(-0.38, 1.3, s * 0.08), (-0.412, 1.2, s * 0.09), (-0.425, 1.14, s * 0.098), 0.044],
        ]
    locks += [[(-0.39, 1.29, 0.0), (-0.42, 1.19, 0.004), (-0.43, 1.12, -0.012), 0.046]]
    for a, b, c, w in locks:
        a, b, c = map(np.array, (a, b, c))
        a = a + [0, 0.05, 0]
        out = (b - SKULL) * [1, 0, 1]
        across = np.cross([0, 1, 0], out)
        rows = [(*a, w, w * 0.5), (*b, w * 0.95, w * 0.45), (*c, w * 0.12, w * 0.1)]
        g.add("hair", ends(tube(rows, 3, across), False), {"head": 1})


# ---------------------------------------------------------------- torso

TRUNK = np.array([-0.2, 0, 0])


def torso(g, scan, lod):
    n, m = ((34, 12), (8, 4), (6, 3))[lod]
    fine = np.radians(np.arange(0, 360, 5))
    way = np.column_stack([np.cos(fine), np.zeros(72), np.sin(fine)])
    levels = np.arange(0.47, 0.9, 0.02)
    trunk = ["hip", "torso", "head"]
    r = heal(np.array([scan.rays(TRUNK + [0, y, 0], way, trunk) for y in levels]))
    # The side under the arm is not on the scan: a flat flank.
    flank = 0.352 / np.maximum(abs(np.sin(fine)), 0.3)
    r = np.minimum(r, flank)
    # A boxy vest: hold the flanks and the flat back the scan has above the hem.
    square = 1 / (abs(np.sin(fine) / 0.352) ** 3.2 + abs(np.cos(fine) / np.where(np.cos(fine) > 0, 0.215, 0.25)) ** 3.2) ** (1 / 3.2)
    ahead = smooth(-0.1, 0.35, np.cos(fine))
    r = r * ahead + square * (1 - ahead)
    r = gaussian_filter1d(gaussian_filter1d(r, 1.0, 1, mode="wrap"), 1.6, 0)
    # Above the chest the shoulders round in to the collar.
    heights = np.radians([0, 12, 24, 35, 45, 54, 60])
    upper = []
    for e in heights:
        lift = np.column_stack([np.cos(fine) * np.cos(e), np.full(72, np.sin(e)), np.sin(fine) * np.cos(e)])
        upper.append(scan.rays(TRUNK + [0, 0.88, 0], lift, trunk))
    upper = np.array(upper)
    round_ = 2.7
    shell = (abs(np.cos(heights)[:, None] * np.sin(fine) / 0.355) ** round_ + abs(np.cos(heights)[:, None] * np.cos(fine) / 0.24) ** round_ + abs(np.sin(heights)[:, None] / 0.238) ** round_) ** (-1 / round_)
    upper = np.where(np.isfinite(upper), np.clip(upper, 0.85 * shell, 1.1 * shell), shell)
    upper = 0.4 * gaussian_filter1d(median(upper, (3, 5)), 2, 1, mode="wrap") + 0.6 * shell
    rows = [np.column_stack([TRUNK[0] + q * np.cos(fine), np.full(72, y), q * np.sin(fine)]) for y, q in zip(levels, r)]
    rows += [TRUNK + [0, 0.88, 0] + q[:, None] * np.column_stack([np.cos(fine) * np.cos(e), np.full(72, np.sin(e)), np.sin(fine) * np.cos(e)]) for e, q in zip(heights[1:], upper[1:])]
    rows = np.array(rows)
    rows[:, :, :] = gaussian_filter1d(rows, 0.8, 0, mode="nearest")
    # More columns ahead, where shirt and vest meet.
    even = np.arange(n) / n * 2 * np.pi + (np.pi / n if lod else 0)
    turn = even - 0.22 * np.sin(even) if not lod else even
    pick = np.concatenate([rows, rows[:, :1]], 1)
    full = np.r_[fine, 2 * np.pi]
    rows = np.stack([[np.interp(turn, full, line[:, k]) for k in range(3)] for line in pick]).transpose(0, 2, 1)
    # Front of the hem ends at the belt, the vest hangs lower beside it, ragged.
    ahead = np.clip(np.cos(turn), 0, 1)
    middle = smooth(0.13, 0.1, abs(rows[4, :, 2])) * (ahead > 0)
    hem = 0.478 + 0.095 * middle + 0.012 * np.sin(turn * 7 + 1) * (1 - middle) * (lod == 0) - 0.012 * smooth(0.3, 1, -np.cos(turn))
    out = []
    along = np.linspace(0, 1, m)
    track = rows[:, :, 1]
    # Walk each column by length from its hem to the collar.
    for j in range(n):
        y = np.r_[np.full(1, hem[j]), track[track[:, j] > hem[j] + 0.004, j]]
        col = np.array([[np.interp(v, track[:, j], rows[:, j, k]) for k in range(3)] for v in y])
        gone = np.r_[0, np.cumsum(np.linalg.norm(np.diff(col, axis=0), axis=1))]
        out.append(np.array([np.interp(along * gone[-1], gone, col[:, k]) for k in range(3)]).T)
    out = np.array(out).transpose(1, 0, 2)
    if lod == 0:
        # The vest is a thick layer on the shirt.
        rise = smooth(0.115, 0.135, abs(out[:, :, 2]) - 0.05 * smooth(0.95, 1.08, out[:, :, 1])) * (out[:, :, 0] > -0.2)
        out[:, :, 0] += 0.011 * (rise * 2 - 1) * (out[:, :, 0] > -0.12)
        flare = smooth(0.62, 0.5, out[:, :, 1]) * (1 - middle)
        out[:, :, 0] += 0.034 * flare * np.cos(turn)
        out[:, :, 2] += 0.022 * flare * np.sin(turn)
    fold = TRUNK + (out[0] - TRUNK) * [0.86, 1, 0.86] + [0, 0.03, 0]
    neck = (out[-1] - TRUNK) * [0.75, 1, 0.75] + TRUNK - [0, 0.03, 0]
    shut = TRUNK + (out[0] - TRUNK) * [0.5, 1, 0.5] + [0, 0.05, 0]
    grid = np.array([*([shut] if not lod else []), fold, *out, neck]) if lod < 2 else np.array([fold, *out])
    y = grid[:, :, 1]
    chest = smooth(0.5, 0.74, y) * 0.75 + 0.25
    g.add("vest", grid, {"torso": chest, "hip": 1 - chest})
    pelvis(g, lod)
    if lod == 0:
        # The torn shirt tail hangs out below the vest.
        j = np.arange(n)
        drop = (0.03 + 0.022 * np.sin(j * 2.6) + 0.014 * np.sin(j * 4.1 + 1)) * (1 - middle)
        top = TRUNK + (out[0] - TRUNK) * [0.95, 1, 0.95]
        tail = np.array([top + [0, 0.012, 0], top * [1, 1, 1] - np.multiply.outer(drop, [0, 1, 0])])
        chest = smooth(0.5, 0.74, tail[:, :, 1]) * 0.75 + 0.25
        g.add("tail", tail, {"torso": chest, "hip": 1 - chest})
    if lod == 2:
        return
    # A stump of a neck: all that stays when the head goes.
    if lod:
        return
    k = 8
    c, s = oval(k)
    rings = [np.column_stack([-0.17 + c * a, np.full(k, h), s * b]) for a, b, h in ((0.12, 0.125, 1.03), (0.1, 0.105, 1.09), (0.098, 0.1, 1.14))]
    g.add("neck", ends(np.array(rings), False), {"torso": 1})
    # The skin over it stretches between collar and skull, and goes with the head.
    rings = [np.column_stack([x + c * a, np.full(k, h), s * a]) for x, a, h in ((-0.18, 0.138, 1.02), (-0.18, 0.128, 1.08), (-0.18, 0.12, 1.15), (-0.19, 0.115, 1.24))]
    g.add("head", np.array(rings), {"torso": np.array([1, 0.7, 0.2, 0]), "head": np.array([0, 0.3, 0.8, 1])})
    collar(g)


def collar(g):
    """Shirt collar: stands round the neck, folds over, two points in front."""
    a = np.radians(np.linspace(24, 336, 17))
    tip = np.exp(-((np.minimum(a, 2 * np.pi - a) - np.radians(30)) / 0.3) ** 2)
    c, s = np.cos(a), np.sin(a)
    ring = lambda r, y, lean=0.0: np.column_stack([-0.185 + c * (r + 0.025 * tip) + lean * tip, y, s * (r + 0.005)])
    rows = [ring(0.14, np.full(17, 1.05)), ring(0.165, np.full(17, 1.142)), ring(0.165, np.full(17, 1.142)), ring(0.212 - 0.03 * tip, 1.076 - 0.085 * tip)]
    # Two layers, so the edges stay crisp and catch no light along the top.
    for layer in (rows[:2], rows[2:4]):
        facing(g.add("collar", layer, {"torso": 1}, closed=False), layer is not rows[0] and layer[0] is rows[2])


def facing(piece, out):
    """Turn an upright strip round the neck outward or inward."""
    f, q = piece["faces"], piece["grid"].reshape(-1, 3)
    n = np.cross(q[f[:, 1]] - q[f[:, 0]], q[f[:, 2]] - q[f[:, 0]])
    if ((n * (q[f].mean(1) - [-0.185, 0, 0]) * [1, 0, 1]).sum() > 0) != out:
        piece["faces"] = f[:, ::-1]


def pelvis(g, lod):
    n = (14, 6, 4)[lod]
    c, s = oval(n, 2.3, 0 if not lod else np.pi / n)
    rows = [(0.355, 0.05, 0.06, -0.12), (0.375, 0.13, 0.13, -0.12), (0.42, 0.2, 0.2, -0.13), (0.48, 0.235, 0.265, -0.145), (0.55, 0.24, 0.29, -0.155), (0.62, 0.23, 0.29, -0.165)]
    if lod:
        rows = [rows[0], rows[2], rows[4]] if lod == 1 else [rows[1], rows[4]]
    grid = ends(np.array([np.column_stack([m + c * a, np.full(n, y), s * b]) for y, a, b, m in rows]), True, False)
    g.add("trousers", grid, {"hip": 1})


# ---------------------------------------------------------------- arms

def arm(g, s, lod, hands):
    """Sleeve with its rolled cuff, then forearm and glove as one skin."""
    side = "R" if s > 0 else "L"
    sleeve = [
        (-0.145, 1.0, 0.2, 0.1, 0.08), (-0.14, 1.015, 0.29, 0.135, 0.1), (-0.134, 0.99, 0.36, 0.148, 0.115), (-0.124, 0.93, 0.402, 0.142, 0.112),
        (-0.114, 0.862, 0.43, 0.125, 0.1), (-0.105, 0.815, 0.455, 0.112, 0.09), (-0.098, 0.808, 0.46, 0.146, 0.12), (-0.084, 0.752, 0.49, 0.126, 0.104),
    ]
    if lod == 0:
        sleeve = sleeve[:6]
    if lod == 1:
        sleeve = [sleeve[1], sleeve[3], sleeve[6], sleeve[7]]
    if lod == 2:
        sleeve = [sleeve[1], sleeve[7]]
    rows = np.array(sleeve) * [1, 1, s, 1, 1]
    n = (12, 5, 4)[lod]
    if lod:
        rows[0, :3] = (-0.14, 0.93, s * 0.24)
    grid = tube(rows, n, (1, 0, 0), np.pi / n if lod else 0)
    if lod == 0:
        # Cloth hangs in folds.
        t = np.arange(n) * 2 * np.pi / n
        for i in range(2, 5):
            grid[i] += (grid[i] - rows[i, :3]) * (0.05 * np.sin(2 * t + 1.9 * i))[:, None]
    y = rows[:, 1]
    fore = smooth(0.88, 0.77, y) * (0.95 if lod else 0.2)
    chest = smooth(0.85, 1.04, y) * 0.62
    g.add("sleeve", grid, {"torso": chest, "arm" + side: 1 - chest - fore, "foreArm" + side: fore})
    if not lod:
        roll(g, s, side)
    hand = hands[side]
    wrist, palm = hand["wrist"], hand["palm"]
    start = np.array([-0.092, 0.79, 0.468 * s])
    a = np.asarray(hand["across"])
    skin = [(*start, 0.092, 0.08), (*(start * 0.6 + wrist * 0.4), 0.079, 0.068), (*(start * 0.25 + wrist * 0.75), 0.068, 0.056), (*wrist, 0.063, 0.05), *palm]
    if lod:
        skin = [skin[0], skin[3], palm[1], palm[-1]] if lod == 1 else [skin[0], palm[0], palm[-1]]
    n = (10, 4, 4)[lod]
    grid = tube(skin, n, a, np.pi / n if lod else 0, 2.3)
    m = len(skin)
    grip = np.r_[0, 0, 0.02, 0.3, 0.75, np.ones(m - 3)] if lod == 0 else np.r_[0, 0.8, np.ones(m - 1)] if lod == 1 else np.array([0, 1, 1.0, 1])
    # The elbow end stays with the upper arm, or a sharp bend swings it out of the sleeve.
    hold = np.zeros(len(grip))
    if not lod:
        hold[:3] = 0.95, 0.95, 0.5
    g.add("glove", ends(grid, not lod), {"arm" + side: hold, "foreArm" + side: 1 - grip - hold, "hand" + side: grip})
    if lod == 2:
        return
    for name, path in hand["fingers"].items():
        if lod == 1 and name != "thumb":
            continue
        path = np.array(path)
        k = 5 if lod == 0 else 3
        rows = spline(path, 5 if lod == 0 else 2)
        if lod == 0:
            tip = rows[-1].copy()
            tip[:3] += (rows[-1, :3] - rows[-2, :3]) * 0.4
            tip[3:] *= 0.55
            rows = np.vstack([rows, tip])
        g.add("finger", ends(tube(rows, k, a), False), {"hand" + side: 1})


def roll(g, s, side):
    """The sleeve rolled up over the elbow: two thick folds and an open lower end."""
    n = 12
    t = np.arange(n) * 2 * np.pi / n
    down = np.array([0.28, -0.8, 0.53 * s])
    down /= np.linalg.norm(down)
    across = np.array([1.0, 0, 0]) - down * down[0]
    across /= np.linalg.norm(across)
    beside = np.cross(down, across)
    top = np.array([-0.114, 0.862, 0.43 * s])
    rings = []
    # Distance down the arm, radius, and how far the fold sags to one side.
    for along, r, sag in ((0.004, 0.112, 0), (-0.004, 0.139, 0.006), (0.016, 0.157, 0.01), (0.038, 0.155, 0.01), (0.051, 0.14, 0.008), (0.063, 0.155, -0.004), (0.084, 0.152, -0.007), (0.096, 0.134, -0.007), (0.086, 0.094, -0.004), (0.074, 0.0, 0)):
        k = r * (1 + 0.035 * np.sin(2 * t + along * 45))
        rings.append(top + np.multiply.outer(along + sag * np.sin(t + 0.6), down) + np.multiply.outer(k * np.cos(t), across) + np.multiply.outer(k * 0.83 * np.sin(t), beside))
    # It rides on the upper arm, so a bent elbow does not press it flat.
    fore = np.array([0, 0, 0, 0.04, 0.08, 0.14, 0.2, 0.24, 0.24, 0.24])
    g.add("cuff", rings, {"arm" + side: 1 - fore, "foreArm" + side: fore})


class Eye:
    """The bench camera and the pose it drew, to place the hands where the picture has them."""

    def __init__(self, scan):
        from paint import MARKS

        v = np.load(HERE / "paint/view.npz")
        self.matrix = v["view"].reshape(4, 4).T
        self.eye = v["eye"].astype(float)
        marks = np.array(MARKS, float)
        self.warp = RBFInterpolator(marks[:, 1], marks[:, 0], kernel="thin_plate_spline", smoothing=2.0)
        _, a = read(0)
        self.bind, self.posed = v["bind"].astype(float), v["posed"].astype(float)
        _, at = cKDTree(self.bind).query(a["position"].astype(float))
        self.at, self.skin, self.part = at, a["_skin"], a["_part_index"][:, 0].astype(int)

    def joint(self, name):
        """Rigid move (and scale) of one joint from bind to the drawn pose."""
        rest = self.skin[:, 1:3].sum(1) + self.skin[:, 3] % 1 + (self.part != P[name])
        sure = np.argsort(rest)[:60]
        a, b = self.bind[self.at[sure]], self.posed[self.at[sure]]
        ma, mb = a.mean(0), b.mean(0)
        u, d, vt = np.linalg.svd((a - ma).T @ (b - mb))
        flip = np.diag([1, 1, np.sign(np.linalg.det(vt.T @ u.T))])
        turn = vt.T @ flip @ u.T
        scale = (d * np.diag(flip)).sum() / ((a - ma) ** 2).sum()
        return lambda q: (np.asarray(q) - mb) @ turn / scale + ma, lambda q: (np.asarray(q) - ma) @ turn.T * scale + mb

    def lift(self, picture, depth):
        """World point behind a picture pixel (full reference size), `depth` metres from the eye."""
        px = self.warp(np.atleast_2d(np.asarray(picture, float)) * 787 / 1063)[0]
        ndc = np.array([px[0] / 787 * 2 - 1, 1 - px[1] / 1096 * 2])
        near, far = (np.linalg.solve(self.matrix, [*ndc, z, 1]) for z in (0.2, 0.9))
        near, far = near[:3] / near[3], far[:3] / far[3]
        way = (far - near) * np.sign(np.dot(far - near, self.posed.mean(0) - self.eye))
        return self.eye + way / np.linalg.norm(way) * depth


# Picture pixels, depth against the wrist and radius in pixels.
HANDS = {
    "R": dict(
        wrist=(205, 862), palm=[(214, 905, 0.0, 66, 46), (226, 950, 0.0, 70, 46), (238, 990, 0.004, 62, 42), (246, 1012, 0.008, 46, 34)],
        across=((165, 960), (285, 930)),
        thumb=[(238, 915, -0.02, 30), (282, 928, -0.05, 28), (318, 948, -0.055, 25), (343, 968, -0.045, 21)],
        index=[(262, 965, -0.01, 27), (284, 1005, -0.022, 25), (288, 1035, -0.005, 24), (272, 1052, 0.02, 20)],
        middle=[(240, 985, 0.0, 28), (266, 1035, -0.008, 26), (276, 1066, 0.012, 24), (262, 1080, 0.035, 20)],
        ring=[(212, 990, 0.012, 27), (232, 1048, 0.012, 25), (242, 1076, 0.03, 23), (238, 1082, 0.052, 19)],
        pinky=[(184, 978, 0.028, 24), (196, 1032, 0.032, 22), (206, 1058, 0.046, 20), (212, 1062, 0.064, 17)],
    ),
    "L": dict(
        wrist=(812, 712), palm=[(840, 748, 0.0, 56, 42), (868, 780, 0.0, 58, 42), (893, 812, 0.0, 50, 38), (904, 828, 0.004, 38, 30)],
        across=((835, 815), (925, 775)),
        thumb=[(822, 752, -0.02, 27), (812, 785, -0.045, 26), (822, 812, -0.05, 24), (832, 832, -0.045, 20)],
        index=[(866, 808, -0.02, 24), (872, 838, -0.035, 22), (872, 864, -0.03, 21), (870, 878, -0.012, 17)],
        middle=[(888, 818, -0.006, 25), (902, 856, -0.02, 23), (896, 884, -0.012, 22), (890, 894, 0.008, 18)],
        ring=[(908, 812, 0.01, 25), (930, 848, 0.0, 24), (926, 876, 0.008, 22), (914, 886, 0.026, 18)],
        pinky=[(920, 796, 0.03, 22), (944, 824, 0.026, 21), (944, 848, 0.032, 19), (934, 858, 0.046, 16)],
    ),
}
PIXEL = 0.00128


def hands(scan):
    eye = Eye(scan)
    out = {}
    for side, spec in HANDS.items():
        back, ahead = eye.joint("hand" + side)
        sure = scan.part == P["hand" + side]
        depth = np.linalg.norm(ahead(scan.p[sure]) - eye.eye, axis=1).mean()
        place = lambda x, y, d=0.0: back(eye.lift((x, y), depth + d))
        a, b = (place(*q) for q in spec["across"])
        across = (b - a) / np.linalg.norm(b - a)
        size = lambda px: px * PIXEL
        fingers = {k: [(*place(x, y, d), size(r), size(r) * 0.95) for x, y, d, r in spec[k]] for k in ("thumb", "index", "middle", "ring", "pinky")}
        out[side] = dict(wrist=place(*spec["wrist"]), palm=[(*place(x, y, d), size(w), size(h)) for x, y, d, w, h in spec["palm"]], across=across, fingers=fingers)
    return out


# ---------------------------------------------------------------- legs

def leg(g, scan, s, lod):
    side = "R" if s > 0 else "L"
    # y, back, front, inner and outer z, all from the scan with the folds evened.
    rows = np.array([
        (0.6, -0.22, -0.08, 0.17, 0.27), (0.585, -0.28, -0.03, 0.125, 0.305), (0.545, -0.33, 0.035, 0.1, 0.33), (0.505, -0.33, 0.07, 0.085, 0.342), (0.465, -0.32, 0.086, 0.08, 0.352), (0.42, -0.31, 0.09, 0.08, 0.367),
        (0.38, -0.302, 0.087, 0.08, 0.378), (0.345, -0.3, 0.083, 0.078, 0.392), (0.31, -0.312, 0.075, 0.08, 0.404), (0.28, -0.322, 0.062, 0.084, 0.405), (0.255, -0.322, 0.036, 0.09, 0.396),
        (0.232, -0.314, 0.014, 0.098, 0.384), (0.226, -0.29, 0.0, 0.115, 0.37), (0.24, -0.26, -0.03, 0.15, 0.335),
    ])
    if lod:
        rows = rows[[2, 8, 12]] if lod == 1 else rows[[2, 12]]
    n = (12, 5, 4)[lod]
    c, z = oval(n, 2.25, np.pi / n if lod else 0)
    grid = np.array([np.column_stack([(b + f) / 2 + c * (f - b) / 2, np.full(n, y), s * ((i + o) / 2 + z * (o - i) / 2)]) for y, b, f, i, o in rows])
    if lod == 0:
        t = np.arange(n) * 2 * np.pi / n
        mid = grid.mean(1, keepdims=True)
        for j in range(4, 11):
            grid[j] += (grid[j] - mid[j]) * (0.045 * np.sin(2 * t + 2.1 * j + s) + 0.03 * np.sin(3 * t - 1.3 * j))[:, None] * [1, 0, 1]
            grid[j, :, 1] += 0.012 * np.sin(t * 2 + j)
        # A torn, uneven cuff.
        grid[11:13, :, 1] += 0.012 * np.sin(np.arange(n) * 2.4)
    y = rows[:, 0] if lod else np.r_[rows[0, 0], rows[:, 0]]
    hip = smooth(0.47, 0.62, y) * 0.7
    low = smooth(0.38, 0.2, y) * 0.68
    foot = low * smooth(0.27, 0.17, y)
    g.add("trousers", ends(grid, True, False) if not lod else grid, {"hip": hip, "leg" + side: (1 - hip) * (1 - low), "shin" + side: low - foot, "foot" + side: foot})
    boot(g, s, side, lod)


def boot(g, s, side, lod):
    centre = np.array([-0.092, 0, s * 0.282])
    ahead = np.array([0.962, 0, s * 0.273])
    across = np.array([-s * 0.273, 0, 0.962])

    def ring(n, y, back, front, half, lift=0.0, tread=0.0, start=0.0):
        t = start + np.arange(n) * 2 * np.pi / n
        c, z = oval(n, 2.6, start)
        along = (front + back) / 2 + c * (front - back) / 2
        # The ball is wider than the heel.
        width = half * (0.86 + 0.16 * smooth(-0.2, 0.12, along) - 0.05 * smooth(-0.1, -0.02, along) * smooth(0.06, -0.02, along))
        k = 1 + tread * (np.arange(n) % 2)
        q = centre + np.multiply.outer(along * k, ahead) + np.multiply.outer(z * width * k, across)
        # The right ankle rests lower in this rig, and the game plants both at one height.
        q[:, 1] = y + lift * np.clip(c, 0, 1) ** 2 - (0.027 if side == "R" else 0)
        return q

    if lod:
        n = 6 if lod == 1 else 4
        a = np.pi / n
        rows = [ring(n, 0.0, -0.25, 0.265, 0.142, start=a), ring(n, 0.1, -0.25, 0.25, 0.135, start=a), ring(n, 0.34, -0.2, 0.0, 0.09, start=a)]
        if lod == 2:
            rows = [rows[0], ring(n, 0.13, -0.24, 0.2, 0.125, start=a), rows[2]]
        grid = ends(np.array(rows), True, False)
        w = np.ones(len(grid))
        g.add("boot", grid, {"foot" + side: w})
        return
    n = 16
    # Lugged sole, welt, then the leather: toe cap, instep, shaft.
    sole = [ring(n, 0.0, -0.245, 0.255, 0.128, 0.006, 0.035), ring(n, 0.024, -0.25, 0.265, 0.136, 0.004, 0.035), ring(n, 0.028, -0.252, 0.268, 0.139), ring(n, 0.058, -0.252, 0.268, 0.139), ring(n, 0.062, -0.236, 0.25, 0.125)]
    g.add("sole", ends(np.array(sole), True, False), {"foot" + side: 1})
    upper = [
        ring(n, 0.052, -0.238, 0.25, 0.126), ring(n, 0.09, -0.243, 0.252, 0.13), ring(n, 0.128, -0.24, 0.225, 0.125),
        ring(n, 0.156, -0.234, 0.155, 0.117), ring(n, 0.19, -0.226, 0.08, 0.108), ring(n, 0.285, -0.17, -0.02, 0.08),
    ]
    y = np.array([r[:, 1].mean() for r in upper])
    shin = 0.5 * smooth(0.2, 0.28, y)
    g.add("boot", ends(np.array(upper), False, True), {"foot" + side: np.r_[1 - shin, 0.5], "shin" + side: np.r_[shin, 0.5]})


# ---------------------------------------------------------------- assembly

def pack(sizes):
    """Shelf-pack rectangles (width, height) into a unit square. Returns scale and corners."""
    order = np.argsort([-h for _, h in sizes])
    lo, hi = 0.05, 20.0
    best = None
    for _ in range(40):
        k = (lo + hi) / 2
        pad = 0.005
        x = y = pad
        shelf, spots, fits = 0.0, [None] * len(sizes), True
        for i in order:
            w, h = sizes[i][0] * k, sizes[i][1] * k
            if w > 1 - 2 * pad:
                fits = False
                break
            if x + w > 1 - pad:
                x, y, shelf = pad, y + shelf + pad, 0.0
            spots[i] = (x, y)
            x += w + pad
            shelf = max(shelf, h)
        if fits and y + shelf <= 1 - pad:
            best, lo = (k, spots), k
        else:
            hi = k
    return best


SIZES = []
# Texels per metre against the vest.
DENSITY = {"head": 1.9, "glove": 1.4, "finger": 1.4, "flap": 1.8, "helmet": 1.15, "ridge": 1.3, "ear": 1.3}


def assemble(body):
    """Vertices, faces, uv, weights, normals and piece names."""
    sizes = []
    for p in body.pieces:
        q = p["grid"]
        w = np.linalg.norm(np.diff(q, axis=1), axis=2).sum(1).max()
        h = np.linalg.norm(np.diff(q, axis=0), axis=2).mean(1).sum()
        k = DENSITY.get(p["name"], 1)
        sizes.append((max(w, 0.02) * k, max(h, 0.02) * k))
    scale, spots = pack(sizes)
    v, f, uv, w, n, names = [], [], [], [], [], []
    base = 0
    for p, (sw, sh), (x, y) in zip(body.pieces, sizes, spots):
        q = p["grid"]
        rows, cols = q.shape[:2]
        across = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=1), axis=2).max(0))]
        along = np.r_[0, np.cumsum(np.maximum(np.linalg.norm(np.diff(q, axis=0), axis=2).mean(1), 1e-4))]
        u, t = across / across[-1] * sw * scale + x, along / along[-1] * sh * scale + y
        pts = q.reshape(-1, 3)
        _, same = np.unique(pts.round(5), axis=0, return_inverse=True)
        same = same.ravel()
        cross = np.cross(pts[p["faces"][:, 1]] - pts[p["faces"][:, 0]], pts[p["faces"][:, 2]] - pts[p["faces"][:, 0]])
        nn = np.zeros_like(pts)
        for k in range(3):
            np.add.at(nn, same[p["faces"][:, k]], cross)
        nn = nn[same]
        nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-12)
        v.append(pts)
        n.append(nn)
        uv.append(np.stack(np.meshgrid(u, t), 2).reshape(-1, 2))
        w.append(p["weights"])
        f.append(p["faces"] + base)
        names += [p["name"]] * len(pts)
        base += len(pts)
    return tuple(map(np.concatenate, (v, f, uv, w, n))) + (np.array(names),)


def sculpt(lod):
    scan = Scan()
    g = Body()
    helmet(g, lod)
    head(g, scan, lod)
    torso(g, scan, lod)
    grips = hands(scan)
    for s in (-1, 1):
        arm(g, s, lod, grips)
        leg(g, scan, s, lod)
    SIZES[:] = [p["grid"].shape[0] * p["grid"].shape[1] for p in g.pieces]
    return assemble(g)


def starts():
    """Vertices in each piece of the last body, in order."""
    return SIZES


def bake(lod):
    """The scan's bake with its body replaced. Wound caps, poses and rig stay."""
    header, old = read(lod)
    v, f, uv, w, n, names = sculpt(lod)
    order = np.argsort(-w, axis=1)[:, :4]
    top = np.take_along_axis(w, order, 1)
    top[top < 0.02] = 0
    top /= top.sum(1, keepdims=True)
    order = np.where(top > 0, order, 0)
    part = order[:, 0]
    # Each triangle names the limbs it touches. Vertices split where that differs.
    group = np.zeros(19, int)
    for bit, limb in enumerate(LIMBS):
        for name in limb:
            group[P[name]] = 1 << bit
    mask = np.bitwise_or.reduce(group[part[f]], axis=1)
    key = f.ravel() * 32 + np.repeat(mask, 3)
    unique, index = np.unique(key, return_inverse=True)
    pick, bits = unique // 32, unique % 32
    keep = old["_vein"][:, 0] >= 1024
    tri = old["index"].reshape(-1, 3).astype(int)
    tri = tri[keep[tri].all(1)]
    kept, again = np.unique(tri, return_inverse=True)
    plain = np.flatnonzero(~keep)
    _, near = cKDTree(old["position"][plain]).query(v[pick])
    fresh = {
        "position": v[pick], "normal": n[pick], "uv": uv[pick], "color": old["color"][plain[near]],
        "_skin": np.column_stack([order[pick, 1] + 32 * order[pick, 2] + 1024 * order[pick, 3], top[pick, 1], top[pick, 2], bits + np.minimum(top[pick, 3], 0.999)]),
        "_shirt": np.full((len(pick), 1), -37.0), "_emissive": np.zeros((len(pick), 1)), "_part_index": part[pick][:, None], "_vein": np.zeros((len(pick), 1)),
    }
    out = {}
    for name, a in old.items():
        if name == "index":
            out[name] = np.concatenate([index.reshape(-1, 3), again.reshape(-1, 3) + len(pick)]).reshape(-1, 1).astype("<u4")
        elif name in fresh:
            out[name] = np.concatenate([fresh[name], a[kept]]).astype("<f4")
        else:
            out[name] = a
    for item in header["arrays"]:
        item["length"] = out[item["name"]].size
    text = json.dumps(header, separators=(",", ":")).encode()
    text += b" " * (-(len(text) + 4) % 4)
    data = len(text).to_bytes(4, "little") + text + b"".join(out[item["name"]].tobytes() for item in header["arrays"])
    return data, len(out["index"]) // 3


def main():
    text = INDEX.read_text()
    index = json.loads(text)
    for lod in (0, 1, 2):
        data, count = bake(lod)
        packed = gzip.compress(data, 9, mtime=0)
        name = f"/assets/civilians/inf.construction-worker.lod{lod}.infected.{hashlib.sha256(packed).hexdigest()[:16]}.bin.gz"
        was = index[f"inf.construction-worker:lod{lod}:infected"]
        (ROOT / f"public{was}").unlink(missing_ok=True)
        (ROOT / f"public{name}").write_bytes(packed)
        text = text.replace(was, name)
        print(f"lod{lod}", count, "triangles", len(packed), "bytes")
    INDEX.write_text(text)


if __name__ == "__main__":
    main()
