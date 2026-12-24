"""Raw ends of the crawler's cuts. Blender reads this without SciPy."""

import numpy as np

# The order of capNames in src/render/assets/crowdParts.ts.
CAPS = ["head", "armL", "armR", "foreArmL", "foreArmR", "legL", "legR", "shinL", "shinR", "handL", "handR"]


def stumps(rest, lod, wrists=None, elbows=None):
    """Raw ends of what is cut, on the rig's rest joints: a torn dark rim, wet flesh and a splintered bone."""
    out, n = {}, (6, 3, 3)[lod]
    p = {k: np.array(v, float) for k, v in rest.items()}

    def raw(name, at, way, radius, joints, rim=None):
        way = way / np.linalg.norm(way)
        u = np.cross(way, [0.31, 0.2, 0.93])
        u /= np.linalg.norm(u)
        a = np.arange(n) * 2 * np.pi / n
        ring = lambda k, rise, jag=0.0: at + radius * k * (np.outer(np.cos(a), u) + np.outer(np.sin(a), np.cross(way, u))) + np.outer(rise + jag * (np.arange(n) % 2), way)
        if lod:
            rings, colors = [ring(1, 0), (at + way * radius * 0.35)[None]], [[(0.20, 0.008, 0.010)], [(0.50, 0.050, 0.040)]]
        else:
            rings = [ring(1, 0, 0.006), ring(0.34, radius * 0.20, 0.010)]
            colors = [[(0.13, 0.006, 0.008)], [(0.34, 0.020, 0.019), (0.22, 0.012, 0.013), (0.36, 0.026, 0.022), (0.46, 0.26, 0.15), (0.42, 0.20, 0.12), (0.28, 0.015, 0.015)]]
        if rim is None and not lod and name == "head":
            a = np.arange(8) * np.pi / 4
            rim = at + radius * (np.outer(np.cos(a), u) + np.outer(np.sin(a), np.cross(way, u)))
        if rim is not None:
            # On the garment's own last ring: as wide as the cloth, whatever its shape, and dark towards it.
            inner = lambda k, rise, jag: at + (rim - at) * k + np.outer(rise + jag * np.sin(np.arange(len(rim)) * 2.4), way)
            rings = [rim, inner(0.80, 0.004, 0.004), inner(0.30, 0.016, 0.008)]
            colors = [[(0.07, 0.005, 0.006)], [(0.26, 0.014, 0.014), (0.18, 0.010, 0.011), (0.30, 0.020, 0.017)], [(0.40, 0.22, 0.13), (0.36, 0.17, 0.10), (0.30, 0.020, 0.018), (0.24, 0.014, 0.014), (0.31, 0.022, 0.019), (0.22, 0.012, 0.012), (0.28, 0.018, 0.016), (0.32, 0.06, 0.04), (0.38, 0.20, 0.12), (0.42, 0.24, 0.14)]]
        if name == "head" and not lod:
            # A wall down into the collar: from below nobody looks under the wound and through the shirt.
            rings, colors = [at + (rim - at) * 0.92 - way * 0.10, *rings], [[(0.16, 0.010, 0.010)], *colors]
        home = name.replace("hand", "foreArm").replace("shin", "leg")
        out.setdefault(home, []).append(dict(code=CAPS.index(name), rings=[r.tolist() for r in rings], colors=colors, joints=joints))

    spine = p["head"] - p["torso"]
    # As wide as the collar, so nobody looks past it into the shirt.
    raw("head", p["head"] - spine / np.linalg.norm(spine) * 0.015, spine, 0.124, {"torso": 1})
    for k in "LR":
        arm, fore, thigh, shin = (p[j + k] for j in ("arm", "foreArm", "leg", "shin"))
        raw("arm" + k, arm + (fore - arm) * 0.03, fore - arm, 0.098, {"torso": 0.51, "arm" + k: 0.49})
        # The sculpted sleeve and forearm run ahead of the joints: these close their measured ends.
        side = np.array([1, 1, -1.0 if k == "L" else 1.0])
        at, way, wide, rim = side * [0.216, 0.333, 0.340], side * [0.85, -0.51, 0.13], 0.100, None
        if elbows is not None:
            # On the level end of the sleeve: crowdParts.ts takes away all that lies beyond this plane.
            ring = elbows[(elbows[:, 2] < 0) == (k == "L")]
            flat = np.linalg.svd(ring - ring.mean(0))[2][2]
            way = flat * np.sign(flat @ way)
            at = ring.mean(0)
            u = ring[0] - ring.mean(0)
            u -= way * (u @ way)
            rim = ring - np.outer((ring - at) @ way, way)
            turn = np.arctan2((rim - at) @ np.cross(way, u) / np.linalg.norm(u), (rim - at) @ u / np.linalg.norm(u))
            rim = rim[np.argsort(turn)]
            rim = rim[np.linalg.norm(rim - np.roll(rim, 1, axis=0), axis=1) > 0.004]
            print("elbow", k, at.round(3), len(rim), "uneven by", np.ptp((ring - at) @ way).round(4))
        raw("foreArm" + k, at, way, wide, {"arm" + k: 0.51, "foreArm" + k: 0.49}, rim)
        at, way, wide = side * [0.500, 0.183, 0.367], side * [0.99, -0.06, -0.10], 0.073
        if wrists is not None:
            # On the plane of the ring where forearm and palm meet.
            ring = wrists[(wrists[:, 2] < 0) == (k == "L")]
            at, flat = ring.mean(0), np.linalg.svd(ring - ring.mean(0))[2][2]
            way, wide = flat * np.sign(flat @ way), np.linalg.norm(ring - at, axis=1).mean()
            print("wrist", k, at.round(3), way.round(2), round(float(wide), 3), "uneven by", abs((ring - at) @ way).max().round(4))
        raw("hand" + k, at, way, wide, {"foreArm" + k: 0.51, "hand" + k: 0.49})
        raw("leg" + k, thigh + (shin - thigh) * 0.10, shin - thigh, 0.112, {"hip": 0.51, "leg" + k: 0.49})
        # Level, over all that moves with the foot: the shin itself is hardly there.
        raw("shin" + k, side * [-0.53, 0.150, 0.125], np.array([0, -1.0, 0]), 0.115, {"leg" + k: 1})
    return out
