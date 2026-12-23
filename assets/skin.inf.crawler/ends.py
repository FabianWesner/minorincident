"""Raw ends of the crawler's cuts. Blender reads this without SciPy."""

import numpy as np

# The order of capNames in src/render/assets/crowdParts.ts.
CAPS = ["head", "armL", "armR", "foreArmL", "foreArmR", "legL", "legR", "shinL", "shinR", "handL", "handR"]


def stumps(rest, lod, wrists=None):
    """Raw ends of what is cut, on the rig's rest joints: a torn dark rim, wet flesh and a splintered bone."""
    out, n = {}, (6, 3, 3)[lod]
    p = {k: np.array(v, float) for k, v in rest.items()}

    def raw(name, at, way, radius, joints):
        way = way / np.linalg.norm(way)
        u = np.cross(way, [0.31, 0.2, 0.93])
        u /= np.linalg.norm(u)
        a = np.arange(n) * 2 * np.pi / n
        ring = lambda k, rise, jag=0.0: at + radius * k * (np.outer(np.cos(a), u) + np.outer(np.sin(a), np.cross(way, u))) + np.outer(rise + jag * (np.arange(n) % 2), way)
        if lod:
            rings, colors = [ring(1, 0), (at + way * radius * 0.35)[None]], [[(0.20, 0.008, 0.010)], [(0.50, 0.050, 0.040)]]
        else:
            rings = [ring(1, 0, 0.006), ring(0.34, radius * 0.30, 0.012)]
            colors = [[(0.13, 0.006, 0.008)], [(0.52, 0.030, 0.028), (0.60, 0.36, 0.20)]]
            if name == "head":
                # A wall down into the collar: from below nobody looks under the wound and through the shirt.
                rings, colors = [ring(0.92, -0.10), *rings], [[(0.16, 0.010, 0.010)], *colors]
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
        raw("foreArm" + k, side * [0.216, 0.333, 0.340], side * [0.85, -0.51, 0.13], 0.100, {"arm" + k: 0.51, "foreArm" + k: 0.49})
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
