"""L10 finale props: wpn.minigun-mounted, prop.cure-canister(-pedestal) and the kit.dispersal-* set.

Authored per tier with the shared Army builder (explicit closed solids, no decimation).
+X forward, Z up, metres, ground at Z=0. Spinning parts are their own owner nodes.
"""
import math
from mathutils import Vector

STEEL, DARK, STRUCT, SAFETY, CONCRETE = 'silver', 'uiDark', 'oliveSeam', 'schoolBusYellow', 'sidewalk'


# ------------------------------------------------------------------------------ helpers
def pick(s, a, b, c):
    return (a, b, c)[s.lod]


def obox(s, name, center, axes, half, token, owner='body'):
    """Box with arbitrary orthonormal axes (three vectors) and half extents."""
    c = Vector(center)
    ax = [Vector(a).normalized() * h for a, h in zip(axes, half)]
    verts = [c + ax[0] * x + ax[1] * y + ax[2] * z for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return s.add(name, verts, faces, token, owner)


def ring_x(s, name, x0, x1, r_in, r_out, token, owner='body', center=(0, 0), seg=24):
    """Closed annulus (duct ring) around an axis parallel to X."""
    n = pick(s, seg, max(8, seg // 2), max(6, seg // 3))
    cy, cz = center
    rings = []
    for x, r in ((x0, r_out), (x1, r_out), (x1, r_in), (x0, r_in)):
        rings.append([(x, cy + r * math.cos(i * math.tau / n), cz + r * math.sin(i * math.tau / n)) for i in range(n)])
    verts = [v for ring in rings for v in ring]
    faces = [(j * n + i, j * n + (i + 1) % n, ((j + 1) % 4) * n + (i + 1) % n, ((j + 1) % 4) * n + i)
             for j in range(4) for i in range(n)]
    return s.add(name, verts, faces, token, owner)


def sweep(s, name, pts, r, token, owner='body', seg=16):
    n = pick(s, seg, 10, 6)
    pts = [Vector(p) for p in pts]
    rings = []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        ref = Vector((0, 0, 1)) if abs(t.z) < .9 else Vector((1, 0, 0))
        u = t.cross(ref).normalized()
        w = t.cross(u)
        rings.append([p + r * (math.cos(k * math.tau / n) * u + math.sin(k * math.tau / n) * w) for k in range(n)])
    return s.loft(name, rings, token, owner)


def vessel_x(s, name, x0, x1, R, cy, cz, head, token, owner='body', seg=20):
    """Horizontal pressure vessel with elliptical heads along X."""
    n = pick(s, seg, 12, 8)
    steps = pick(s, 5, 3, 2)
    profile = []
    for k in range(steps):
        phi = math.radians(78 * (steps - k) / steps)
        profile.append((x0 + head * (1 - math.sin(phi)), R * math.cos(phi)))
    head_a = profile
    head_b = [(x1 - (x - x0), r) for x, r in reversed(head_a)]
    rings_def = head_a + head_b
    rings = [[(x, cy + r * math.cos(i * math.tau / n), cz + r * math.sin(i * math.tau / n)) for i in range(n)] for x, r in rings_def]
    return s.loft(name, rings, token, owner)


def sphere(s, name, c, R, token, owner='body', seg=20):
    n = pick(s, seg, 12, 8)
    lats = pick(s, 11, 7, 5)
    rings = []
    for k in range(lats):
        lat = math.radians(-76 + 152 * k / (lats - 1))
        rings.append([(c[0] + R * math.cos(lat) * math.cos(i * math.tau / n), c[1] + R * math.cos(lat) * math.sin(i * math.tau / n),
                       c[2] + R * math.sin(lat)) for i in range(n)])
    return s.loft(name, rings, token, owner)


def railing(s, a, b, h=1.05, token=SAFETY, owner='body', spacing=2.0):
    a, b = Vector(a), Vector(b)
    length = (b - a).length
    d = (b - a).normalized()
    posts = max(2, int(length / spacing) + 1)
    for i in range(posts):
        p = a + d * length * i / (posts - 1)
        s.box('rail post', (p.x, p.y, p.z + h / 2), (.09, .09, h), token, owner, bevel=0)
    mid = (a + b) / 2
    yaw = math.atan2(d.y, d.x)
    s.box('top rail', (mid.x, mid.y, mid.z + h), (length, .07, .07), token, owner, rot=(0, 0, yaw), bevel=0)
    if s.lod == 0:
        s.box('mid rail', (mid.x, mid.y, mid.z + h * .5), (length, .05, .05), token, owner, rot=(0, 0, yaw), bevel=0)


def fixed_physics(s, com_z=1.0):
    s.physics('fixed', 0, 'prop.metal-heavy', False, (0, com_z, 0))


# ------------------------------------------------------------------------------ minigun
def wpn_minigun_mounted(s):
    L = s.lod
    s.owner('body')
    s.owner('pivot', (0, 0, .95))
    s.owner('elevation', (0, 0, 1.38), 'pivot')
    s.owner('barrels', (.30, 0, 1.38), 'elevation')
    s.owner('heatGlow', (.30, 0, 1.38), 'barrels')
    s.ao_floor = .30
    # --- a round step of boards she walks on behind the grips, all the way round; a low row of sandbags, open to the stair (+X)
    s.frustum('step drum', (0, 0, 0), (0, 0, .34), 1.5, None, 'leatherShadow', 'body', seg=pick(s, 24, 16, 12))
    boards = pick(s, 24, 16, 12)
    for i in range(boards):
        a = (i + .5) * math.tau / boards
        s.box('step board', (1.02 * math.cos(a), 1.02 * math.sin(a), .35), (.98, 1.5 * math.tau / boards - .05, .06),
              'woodWarm' if i % 3 else 'khakiSeam', 'body', rot=(0, 0, a), bevel=0)
    if L < 2:
        s.frustum('step hub', (0, 0, .30), (0, 0, .39), .62, None, 'oliveSeam', 'body', seg=14)
    step = 20 if L < 2 else 40
    for i in range(-8, 9):
        th = i * step
        if abs(th) < 50 or abs(th) > 180 or th == -180:
            continue
        a = math.radians(th)
        jit = ((i * 7) % 5 - 2) * .006
        s.box('sandbag', (1.72 * math.cos(a), 1.72 * math.sin(a), .13 + jit), (.60 if L < 2 else 1.15, .36, .27),
              'khaki' if i % 3 else 'khakiLight', 'body', rot=(0, 0, a + math.pi / 2), bevel=.08 if L == 0 else 0)
    # --- pedestal column
    s.frustum('pedestal base', (0, 0, .04), (0, 0, .30), .34, .24, 'oliveSeam', 'body', seg=12)
    s.frustum('pedestal column', (0, 0, .30), (0, 0, .96), .17, None, DARK, 'body', seg=10)
    if L == 0:
        for a in (0, 120, 240):
            r = math.radians(a)
            s.rod('pedestal brace', (.60 * math.cos(r), .60 * math.sin(r), .05), (.11 * math.cos(r), .11 * math.sin(r), .62), .035, 'oliveSeam', 'body', seg=6)
    # --- pivot (yaw): yoke, shield, ammo box
    s.frustum('turntable', (0, 0, .94), (0, 0, 1.04), .30, None, 'oliveLight', 'pivot', seg=14)
    for sg in (-1, 1):
        s.box('yoke arm', (0, sg * .27, 1.2), (.30, .08, .50), 'olive', 'pivot', bevel=.02)
        s.cyl('trunnion', (0, sg * .33, 1.38), .075, .06, 'brass', 'pivot', axis='Y', seg=10)
    # shield: lower plate plus two angled wings; centre slot is open for barrel travel
    s.box('shield lower', (.80, 0, .88), (.06, 1.24, .32), 'olive', 'pivot', bevel=0)
    for sg in (-1, 1):
        wing = [(sg * .22, 1.04), (sg * .62, 1.04), (sg * .62, 1.52), (sg * .46, 1.76), (sg * .22, 1.76)]
        s.extrude_yz('shield wing', wing, .77, .83, 'olive', 'pivot')
        if L < 2:
            s.extrude_yz('shield slot rim', [(sg * .20, 1.04), (sg * .24, 1.04), (sg * .24, 1.76), (sg * .20, 1.76)], .745, .855, 'oliveSeam', 'pivot')
        if L == 0:
            for z in (.95, 1.25, 1.55):
                s.box('shield rivet', (.845, sg * .52, z), (.03, .05, .05), 'brass', 'pivot', bevel=0)
    s.box('ammo box', (-.10, -.50, 1.0), (.42, .30, .34), 'oliveSeam', 'pivot', bevel=.02)
    if L < 2:
        s.box('ammo lid', (-.10, -.50, 1.2), (.46, .34, .05), 'olive', 'pivot', bevel=0)
    # --- elevation: receiver, motor, feed, spade grips
    s.cyl('barrel housing', (.0, 0, 1.38), .19, .62, 'olive', 'elevation', axis='X', seg=14)
    s.cyl('housing band', (.22, 0, 1.38), .18, .06, DARK, 'elevation', axis='X', seg=14)
    s.box('drive motor', (-.46, 0, 1.38), (.34, .30, .30), 'oliveSeam', 'elevation', bevel=.03)
    s.cyl('feed drum', (-.18, -.30, 1.54), .17, .20, 'olive', 'elevation', axis='Y', seg=12)
    if L < 2:
        s.cyl('drum hub', (-.18, -.41, 1.54), .09, .04, 'brass', 'elevation', axis='Y', seg=8)
    if L == 0:
        s.rod('feed chute', (-.18, -.40, 1.38), (-.06, -.40, 1.0), .05, 'brass', 'elevation', seg=6)
        s.rod('power cable', (-.62, .1, 1.30), (-.50, .55, .98), .02, DARK, 'elevation', seg=5)
    s.box('top sight', (.10, 0, 1.58), (.20, .07, .09), DARK, 'elevation', bevel=0)
    for sg in (-1, 1):
        s.rod('spade grip arm', (-.60, sg * .09, 1.38), (-.80, sg * .17, 1.50), .035, DARK, 'elevation', seg=6)
        s.cyl('spade handle', (-.82, sg * .17, 1.52), .035, .16, 'leather', 'elevation', axis='Z', seg=6)
    s.box('thumb bar', (-.82, 0, 1.58), (.06, .40, .05), DARK, 'elevation', bevel=0)
    # --- barrel cluster (spins about X)
    nb = pick(s, 6, 6, 1)
    seg = pick(s, 8, 5, 8)
    if nb > 1:
        for i in range(nb):
            a = i * math.tau / nb
            y, z = .10 * math.cos(a), 1.38 + .10 * math.sin(a)
            s.frustum('barrel', (.34, y, z), (1.42, y, z), .034, None, DARK, 'barrels', seg=seg)
        for x in (.45, .85, 1.38):
            s.cyl('barrel clamp', (x, 0, 1.38), .17 if x < 1.2 else .155, .05, 'oliveSeam', 'barrels', axis='X', seg=pick(s, 16, 10, 8))
        s.cyl('barrel core', (.9, 0, 1.38), .06, 1.1, DARK, 'barrels', axis='X', seg=6)
    else:
        s.cyl('barrel block', (.88, 0, 1.38), .13, 1.2, DARK, 'barrels', axis='X', seg=8)
        s.cyl('barrel clamp', (1.38, 0, 1.38), .17, .05, 'oliveSeam', 'barrels', axis='X', seg=8)
    # --- heat glow: separate emissive owner; hidden / scaled by the overheating mechanic
    if nb > 1:
        for i in range(nb):
            a = i * math.tau / nb
            y, z = .10 * math.cos(a), 1.38 + .10 * math.sin(a)
            s.frustum('heat sleeve', (.95, y, z), (1.36, y, z), .041, None, 'orange', 'heatGlow', seg=pick(s, 8, 5, 5), emissive=True)
    else:
        s.cyl('heat band', (1.15, 0, 1.38), .15, .22, 'orange', 'heatGlow', axis='X', seg=8, emissive=True)
    fixed_physics(s, 1.0)
    for name, size, pos in (('north', (2.2, .5, .8), (0, 1.08, .4)), ('south', (2.2, .5, .8), (0, -1.08, .4)),
                            ('east', (.5, 2.0, .8), (1.05, 0, .4))):
        s.collider(name, size, pos)
    s.socket('front', (1.5, 0, .5))
    s.socket('muzzle', (1.46, 0, 1.38), 'elevation')
    s.socket('seatAnchor', (-.78, 0, .10))
    s.socket('gunnerSocket', (-.78, 0, .10))
    s.socket('heatGlowSlot', (1.1, 0, 1.38), 'elevation')


# ------------------------------------------------------------------------------ cure canister
def _canister(s):
    """Cold glass core suspended between two insulated bumpers."""
    n = pick(s, 16, 10, 8)
    s.cyl("ampoule", (0, 0, 0.334), 0.143, 0.488, "polo", seg=n)
    s.cyl("thermal heel", (0, 0, 0.062), 0.124, 0.124, "navySeam", seg=n, r2=0.164)
    s.cyl("shoulder", (0, 0, 0.572), 0.164, 0.144, "bone", seg=n, r2=0.076)
    s.cyl("ring", (0, 0, 0.67), 0.076, 0.105, "brass", seg=8)
    s.box("slot", (-0.153, 0, 0.33), (0.088, 0.09, 0.282), "tealLight", bevel=0, emissive=True)
    if s.lod < 2:
        for z in (0.145, 0.488):
            s.cyl("clasp", (0, 0, z), 0.155, 0.044, "silver", seg=n)
    if not s.lod:
        for k in range(4):
            s.box("scale", (-0.154, 0.071, 0.206 + 0.061 * k), (0.029, 0.069, 0.024), "bone", bevel=0)
        s.cyl("cap", (0, 0, 0.695), 0.087, 0.052, "survivorRed", seg=12)


def prop_cure_canister(s):
    s.owner("body")
    s.ao_floor = 0.49
    _canister(s)
    s.box("padded spine", (0.179, 0, 0.33), (0.057, 0.31, 0.567), "tealDark", bevel=0)
    for y in (-0.127, 0.127):
        s.box("webbing", (0.22, y, 0.336), (0.053, 0.081, 0.575), "poloLight", bevel=0)
        if s.lod < 2:
            s.box("tab", (0.238, y, 0.166), (0.031, 0.077, 0.064), "brass", bevel=0)
    s.box("clip", (0.149, 0, 0.592), (0.094, 0.34, 0.061), "pantsDark", bevel=0)
    s.physics("light", 6, "prop.metal-medium", False, (0, 0.3, 0))
    s.collider("body", (0.42, 0.36, 0.72), (0.0, 0, 0.36))
    s.socket("backSocket", (0.215, 0, 0.33))
    s.socket("front", (-0.3, 0, 0.33))


def prop_cure_canister_pedestal(s):
    s.owner("body")
    s.ao_floor = 0.5
    s.cyl("socket base", (0, 0, 0.067), 0.7, 0.134, "navySeam", seg=16, r2=0.632)
    s.cyl("funnel", (0, 0, 0.435), 0.536, 0.612, "poloDark", seg=12, r2=0.334)
    s.cyl("cradle", (0, 0, 0.846), 0.334, 0.268, "silver", seg=12, r2=0.46)
    s.cyl("light seal", (0, 0, 0.786), 0.391, 0.044, "tealLight", seg=12, emissive=True)
    if s.lod < 2:
        for side in (-1, 1):
            s.rod("lock", (0, side * 0.356, 0.924), (0, side * 0.243, 1.29), 0.058, "brass")
            s.cyl("cup", (0, side * 0.243, 1.29), 0.087, 0.165, "pantsDark", axis="Y", seg=8)
        if not s.lod:
            for i in range(6):
                with s.frame(yaw=math.pi * i / 3):
                    s.box(
                        "foot",
                        (0.484, 0, 0.252),
                        (0.203, 0.098, 0.26),
                        "denimLight",
                        rot=(0, -0.254, 0),
                        bevel=0.024,
                    )
    with s.frame((0, 0, 0.98), math.pi):
        _canister(s)
    s.physics("fixed", 0, "prop.metal-heavy", False, (0, 0.5, 0))
    s.collider("body", (1.3, 1.3, 1.0), (0, 0, 0.5))
    s.socket("front", (0.9, 0, 0.5))
    s.socket("pickupSocket", (0, 0, 1.45))


# ------------------------------------------------------------------------------ dispersal kit
PIPE_Z = 2.4


def valve_wheel(s, x, y, z, r=0.6):
    """Spoked hand wheel about +Z as its own owner `valveWheel` (pivot at the hub), so it can turn."""
    s.owner("valveWheel", (x, y, z))
    n = pick(s, 16, 10, 8)
    outer, inner = [], []
    for rr, ring in ((r, outer), (r - 0.09, inner)):
        for zz in (-0.05, 0.05):
            ring.append(
                [
                    (x + rr * math.cos(i * math.tau / n), y + rr * math.sin(i * math.tau / n), z + zz)
                    for i in range(n)
                ]
            )
    rings = [outer[0], outer[1], inner[1], inner[0]]
    verts = [v for ring in rings for v in ring]
    faces = [
        (j * n + i, j * n + (i + 1) % n, ((j + 1) % 4) * n + (i + 1) % n, ((j + 1) % 4) * n + i)
        for j in range(4)
        for i in range(n)
    ]
    s.add("wheel rim", verts, faces, "survivorRed", "valveWheel")
    s.cyl("wheel hub", (x, y, z), 0.16, 0.22, DARK, "valveWheel", seg=pick(s, 10, 8, 6))
    for k in range(pick(s, 4, 2, 2)):
        a = k * math.pi / pick(s, 4, 2, 2)
        s.box(
            "wheel spoke",
            (x, y, z),
            (2 * r - 0.1, 0.09, 0.09),
            "survivorRed" if s.lod == 2 else "brass",
            "valveWheel",
            rot=(0, 0, a),
            bevel=0,
        )


def _coupling(s, x, y, axis):
    s.cyl("flange", (x, y, PIPE_Z), 1.22, 0.212, "navy", axis=axis, seg=pick(s, 20, 12, 8))
    if s.lod < 2:
        s.cyl("copper seal", (x * 0.946, y * 0.946, PIPE_Z), 1.085, 0.173, "brass", axis=axis, seg=8)
    if not s.lod:
        for i in range(8):
            t = math.pi * i / 4
            d = 1.124 * math.cos(t)
            p = (x + (d if axis == "Y" else 0), y + (d if axis == "X" else 0), PIPE_Z + 1.124 * math.sin(t))
            s.cyl("stud", p, 0.072, 0.288, "silver", axis=axis, seg=5)


def _cradle(s, x, y):
    s.extrude_yz(
        "concrete bed", [(-1.3, 0), (1.3, 0), (0.885, 1.83), (-0.885, 1.83)], x - 0.535, x + 0.535, "sidewalk"
    )
    if s.lod < 2:
        s.cyl("rest", (x, y, PIPE_Z), 1.053, 0.52, "khakiSeam", axis="X", seg=12)
        s.box("plinth", (x, y, 0.17), (1.328, 2.612, 0.34), "pantsDark", bevel=0)


def kit_dispersal_pipe_straight(s):
    s.owner("body")
    s.ao_floor = 0.49
    s.cyl("pressure hose", (0, 0, PIPE_Z), 0.96, 7.88, "poloLight", axis="X", seg=20)
    for side in (-1, 1):
        _coupling(s, side * 3.93, 0, "X")
        _cradle(s, side * 2.15, 0)
        if s.lod < 2:
            s.cyl("cuff", (side * 0.28, 0, PIPE_Z), 1.052, 0.168, "navy", axis="X", seg=12)
            s.rod("bypass", (side * 3.63, -0.69, 3.124), (0, -0.69, 3.124), 0.088, "brass", seg=6)
            if not s.lod:
                for i in range(3):
                    s.cyl("rib", (side * (0.66 + i * 0.42), 0, PIPE_Z), 1.005, 0.09, "tealDark", axis="X", seg=16)
    fixed_physics(s)
    s.collider("pipe", (8, 2.4, 2.4), (0, 0, PIPE_Z))
    s.socket("portA", (-4, 0, PIPE_Z))
    s.socket("portB", (4, 0, PIPE_Z))
    s.socket("front", (4.2, 0, PIPE_Z))


def kit_dispersal_pipe_elbow(s):
    s.owner("body")
    s.ao_floor = 0.52
    radius = 2.43
    steps = pick(s, 11, 5, 3)
    pts = [(-3.98, 0, PIPE_Z)]
    for i in range(steps + 1):
        t = math.pi * i / (2 * steps)
        pts.append((radius * (math.sin(t) - 1), radius * (1 - math.cos(t)), PIPE_Z))
    pts.append((0, 3.98, PIPE_Z))
    sweep(s, "enamel return", pts, 0.98, "poloLight", seg=18)
    _coupling(s, -3.93, 0, "X")
    _coupling(s, 0, 3.93, "Y")
    _cradle(s, -3, 0)
    with s.frame(yaw=math.pi / 2):
        _cradle(s, 3, 0)
    if not s.lod:
        sweep(s, "feed", [(x, y, z + 0.962) for x, y, z in pts], 0.114, "brass", seg=8)
        for i in (3, 6, 9):
            s.rod("compression", pts[i], pts[i + 1], 1.082, "navySeam", seg=16)
    fixed_physics(s)
    s.collider("stub a", (2.0, 2.4, 2.4), (-3.2, 0, PIPE_Z))
    s.collider("stub b", (2.4, 2.0, 2.4), (0, 3.2, PIPE_Z))
    s.collider("arc", (3.2, 3.2, 2.4), (-1.5, 1.5, PIPE_Z))
    s.socket("portA", (-4, 0, PIPE_Z))
    s.socket("portB", (0, 4, PIPE_Z))
    s.socket("front", (1.5, 1.5, PIPE_Z))


def kit_dispersal_pipe_tee(s):
    s.owner("body")
    s.ao_floor = 0.52
    s.cyl("supply", (0, 0, PIPE_Z), 0.96, 7.9, "poloLight", axis="X", seg=20)
    s.cyl("return", (0, 2, PIPE_Z), 0.905, 3.9, "poloLight", axis="Y", seg=20)
    for side in (-1, 1):
        _coupling(s, side * 3.93, 0, "X")
        _cradle(s, side * 2.41, 0)
    _coupling(s, 0, 3.93, "Y")
    s.cyl("pin", (0, 2.2, 3.76), 0.139, 1.16, "silver", seg=8)
    if s.lod < 2:
        s.cyl("apron", (0, 2.2, 2.4), 1.061, 0.84, "navy", axis="Y")
        s.cyl("reducer", (0, 2.2, 3.5), 0.44, 0.43, "brass", seg=12, r2=0.235)
    valve_wheel(s, 0, 2.2, PIPE_Z + 1.95)
    fixed_physics(s)
    s.collider("run", (8, 2.4, 2.4), (0, 0, PIPE_Z))
    s.collider("branch", (2.0, 4, 2.4), (0, 2, PIPE_Z))
    s.socket("portA", (-4, 0, PIPE_Z))
    s.socket("portB", (4, 0, PIPE_Z))
    s.socket("portC", (0, 4, PIPE_Z))
    s.socket("valveAxis", (0, 2.2, PIPE_Z + 1.95), "valveWheel")
    s.socket("front", (4.2, 0, PIPE_Z))


FAN_Z, FAN_R = 5.2, 4.2


def _impeller(s, owner, centre, radius):
    count = 12 if owner == "fanRotor" else pick(s, 12, 10, 8)
    # Start the far blades just under the bearing rim. Deeper roots overlap
    # their neighbours when all twelve vanes share the same plane.
    inset = .033 if owner == "fanRotor" and s.lod == 2 else 0
    # Give the simplified rotor a shallow pitch so adjacent vanes remain distinct.
    pitch = math.radians(9) if inset else 0
    axial = Vector((1, 0, 0))
    s.cyl("bearing", centre, radius * 0.285, radius * 0.324, "navySeam", owner, axis="X", seg=20)
    for k in range(count):
        a = k * math.tau / count
        u = Vector((0, math.cos(a), math.sin(a)))
        v = Vector((0, -math.sin(a), math.cos(a)))
        blade = Vector(centre) + u * (radius * (0.593 + inset))
        obox(
            s,
            "vane",
            blade,
            [axial * math.cos(pitch) - v * math.sin(pitch), u, v * math.cos(pitch) + axial * math.sin(pitch)],
            (radius * 0.055, radius * (0.389 - inset), radius * 0.107),
            "denimLight" if k % 2 else "poloLight",
            owner,
        )
        if s.lod < 2:
            obox(
                s,
                "tip",
                blade + u * (radius * 0.364),
                [(1, 0, 0), u, v],
                (radius * 0.061, radius * 0.041, radius * 0.112),
                "brass",
                owner,
            )


def kit_dispersal_fan_housing(s):
    s.owner("body")
    s.owner("fanRotor", (0, 0, FAN_Z))
    s.ao_floor = 0.54
    s.box("raft", (0, 0, 0.332), (7.2, 10.2, 0.664), "denimLight", bevel=0.135 if s.lod < 2 else 0)
    for side in (-1, 1):
        y = side * 3.48
        s.extrude_xz(
            "flared bearing",
            [(-2.532, 0.634), (2.532, 0.634), (0.792, 4.522), (-0.792, 4.522)],
            y - 0.57,
            y + 0.57,
            "poloDark",
        )
        s.box("foot", (0, y, 0.789), (5.64, 1.66, 0.35), "navySeam", bevel=0)
    ring_x(s, "intake barrel", -1.36, 1.36, 3.713, FAN_R, "poloLight", center=(0, FAN_Z), seg=32)
    for sign in (-1, 1):
        x = 1.42 * sign
        ring_x(s, "rolled rim", x - 0.212, x + 0.212, 3.644, 4.55, "shirt", center=(0, FAN_Z), seg=32)
        if s.lod < 2:
            ring_x(s, "reveal", x - 0.227, x + 0.227, 3.805, 4.352, "poloDark", center=(0, FAN_Z), seg=32)
            for k in range(12):
                t = math.pi * k / 6
                with s.frame((x + sign * 0.262, 4.044 * math.cos(t), FAN_Z + 4.044 * math.sin(t))):
                    s.box("stud", (0, 0, 0), (0.142, 0.23, 0.23), "brass", rot=(t, 0, 0), bevel=0)
    if not s.lod:
        for k in range(12):
            t = math.pi * k / 6
            s.box(
                "fin",
                (0, 4.225 * math.cos(t), FAN_Z + 4.225 * math.sin(t)),
                (2.42, 0.206, 0.266),
                "navy",
                rot=(t, 0, 0),
                bevel=0.052,
            )
    _impeller(s, "fanRotor", (0, 0, FAN_Z), 3.58)
    s.cyl("nose", (1.069, 0, FAN_Z), 0.866, 1.06, "schoolBusYellow", "fanRotor", axis="X", r2=0.421, seg=20)
    fixed_physics(s, 2.0)
    s.collider("plinth", (7.2, 10.2, 1.1), (0, 0, 0.55))
    s.collider("duct", (3.0, 9.0, 8.8), (0, 0, FAN_Z))
    s.socket("portIntake", (-1.8, 0, FAN_Z))
    s.socket("portExhaust", (1.6, 0, FAN_Z))
    s.socket("front", (4.0, 0, FAN_Z))
    s.socket("rotorAxis", (0, 0, FAN_Z), "fanRotor")


def kit_dispersal_turbine_hall(s):
    s.owner("body")
    s.owner("turbineRotor", (-1, -3.9, 2.6))
    s.ao_floor = 0.56
    s.box("raft", (0, 0.05, 0.255), (16.8, 12.2, 0.51), "denimLight", bevel=0.107 if s.lod < 2 else 0)
    s.extrude_yz(
        "vault",
        [(-2.014, 0.505), (5.326, 0.505), (5.326, 7.613), (0.6, 9.247), (-2.014, 7.635)],
        -8.1,
        8.1,
        "poloDark",
    )
    for y, z, angle, d in ((-0.717, 8.49, 0.553, 3.443), (3, 8.49, -0.336, 5.488)):
        s.box("zinc roof", (0, y, z), (16.64, d, 0.281), "denim", rot=(angle, 0, 0), bevel=0)
        if s.lod < 2:
            for i in range(-4, 5):
                s.box("seam", (i * 1.965, y, z + 0.145), (0.086, d, 0.136), "silver", rot=(angle, 0, 0), bevel=0)
    for x in (-5.85, -1.7, 2.45):
        s.box("light well", (x, 2.162, 8.956), (3.345, 1.665, 0.257), "navySeam", rot=(-0.336, 0, 0), bevel=0)
        s.box("clerestory", (x, 2.17, 9.071), (2.905, 1.332, 0.218), "poloLight", rot=(-0.336, 0, 0), bevel=0)
    for y in (-2.09, 5.356):
        for k in range(6):
            x = 2.719 * (k - 2.5)
            s.box("recess", (x, y, 5.867), (2.509, 0.174, 1.892), "navySeam", bevel=0)
            s.box("glass", (x, y, 5.867), (2.235, 0.237, 1.624), "tealLight", bevel=0)
            if not s.lod:
                for d in (-0.39, 0.39):
                    s.box("mullion", (x + d, y, 5.867), (0.066, 0.293, 1.704), "bone", bevel=0)
                s.box("pier", (x - 1.281, y, 4.045), (0.228, 0.352, 7.033), "silver", bevel=0.047)
    s.box("shutter", (8.157, 1.5, 2.77), (0.23, 4.134, 4.535), "denimLight", bevel=0)
    if s.lod < 2:
        for i in range(10):
            s.box("slat", (8.278, 1.5, 0.75 + i * 0.429), (0.094, 4.01, 0.058), "pantsCargo", bevel=0)
    s.cyl("stack", (6.504, 3.54, 9.372), 0.743, 3.822, "survivorRed", r2=0.58, seg=16)
    s.cyl("cap", (6.504, 3.54, 11.233), 0.861, 0.534, "silver", seg=16)
    s.cyl("flue", (6.504, 3.54, 11.491), 0.614, 0.082, "navySeam")
    for x in (-4.886, 4.142):
        s.cyl("compressor", (x, -3.9, 2.6), 2.012, 6.873, "silver", axis="X", seg=20)
        for dx in (-2.817, 2.817):
            s.cyl("clamp", (x + dx, -3.9, 2.6), 2.145, 0.304, "brass", axis="X", seg=16)
        if not s.lod:
            for i in range(9):
                s.cyl("cooler", (x + (i - 4) * 0.437, -3.9, 2.6), 2.075, 0.136, "denimLight", axis="X", seg=16)
    _impeller(s, "turbineRotor", (-1, -3.9, 2.6), 2.057)
    fixed_physics(s, 3.0)
    s.collider("hall", (16.2, 7.2, 6.4), (0, 1.5, 3.2))
    s.collider("turbine", (16.0, 4.2, 4.8), (0, -3.9, 2.6))
    s.socket("door", (8.4, 1.5, 0))
    s.socket("steamPort", (-7.0, -3.9, 2.6))
    s.socket("rotorAxis", (-1.0, -3.9, 2.6), "turbineRotor")
    s.socket("front", (9.0, 1.5, 1.0))


def kit_dispersal_tank_sphere(s):
    s.owner("body")
    s.ao_floor = 0.52
    zc = 7.6
    sphere(s, "porcelain reservoir", (0, 0, zc), 3.6, "shirt", seg=24)
    s.cyl("broad belt", (0, 0, zc), 3.687, 0.87, "poloDark", seg=24)
    s.cyl("cap", (0, 0, 11.548), 0.716, 1.237, "denimLight", seg=16)
    s.cyl("beacon", (0, 0, 12.407), 0.347, 0.612, "brass", r2=0.288, seg=12)
    s.cyl("slab", (0, 0, 0.236), 4.381, 0.472, "silver", seg=24)
    s.cyl("neck", (0, 0, 2.38), 1.108, 3.985, "polo", seg=16, r2=1.834)
    s.cyl("outlet", (3, 0, 0.91), 0.472, 6.044, "navy", axis="X", seg=16)
    s.cyl("collar", (5.816, 0, 0.91), 0.65, 0.43, "brass", axis="X", seg=12)
    for i in range(8):
        with s.frame(yaw=math.pi * (i + 0.5) / 4):
            s.box(
                "leg",
                (3.696, 0, 3.59),
                (0.526, 0.411, 6.518),
                "tealDark",
                rot=(0, -0.106, 0),
                bevel=0.047 if not s.lod else 0,
            )
            if s.lod < 2:
                s.rod("brace", (3.817, 0, 1.613), (2.414, 2.414, 5.746), 0.103, "denimLight")
                s.box("ankle", (3.911, 0, 0.733), (0.668, 0.714, 0.546), "navySeam", bevel=0)
                s.box("pad", (3.642, 0, 7.601), (0.174, 0.911, 0.416), "brass", bevel=0)
            if not s.lod:
                s.rod("lightning strip", (1, 0, 11.087), (3.274, 0, 9.247), 0.094, "silver")
                s.rod("lower strip", (3.274, 0, 9.247), (3.652, 0, 7.593), 0.087, "silver")
    fixed_physics(s, 4.0)
    s.collider("legs", (8.4, 8.4, 4.4), (0, 0, 2.2))
    s.collider("sphere", (7.2, 7.2, 7.2), (0, 0, zc))
    s.socket("portOutlet", (6.0, 0, 0.9))
    s.socket("front", (6.5, 0, 0.9))


def kit_dispersal_tank_bullet(s):
    s.owner("body")
    s.ao_floor = 0.52
    s.box("slab", (-0.261, 0, 0.224), (11.077, 10.6, 0.448), "silver", bevel=0.099 if not s.lod else 0)
    for y in (-3, 3):
        vessel_x(s, "pressure hull", -5.44, 5.23, 2.074, y, 3.482, 1.333, "shirt" if y < 0 else "poloLight")
        for x in (-2.835, 2.835):
            s.cyl("binding", (x, y, 3.482), 2.166, 0.344, "navy", axis="X", seg=16)
            s.box("plinth", (x, y, 1.106), (0.953, 3.148, 1.424), "denimLight", bevel=0)
            if s.lod < 2:
                s.cyl("lock", (x + 0.125, y, 3.482), 2.212, 0.139, "brass", axis="X", seg=16)
                s.box("bed", (x, y, 0.655), (1.389, 3.92, 0.441), "pantsCargo", bevel=0)
        s.cyl("gauge", (0, y, 5.965), 0.582, 1.618, "tealDark", seg=16)
        s.cyl("vent", (0, y, 6.966), 0.773, 0.637, "brass", r2=0.363, seg=12)
        if not s.lod:
            for i in range(12):
                t = math.pi * i / 6
                s.rod(
                    "stud",
                    (0.266 * math.cos(t), y + 0.266 * math.sin(t), 7.254),
                    (0.266 * math.cos(t), y + 0.266 * math.sin(t), 7.336),
                    0.052,
                    "navy",
                    seg=5,
                )
    s.cyl("union", (3, 0, 1.224), 0.526, 6.064, "polo", axis="X", seg=12)
    if s.lod < 2:
        s.cyl("cross feed", (0, 0, 1.224), 0.296, 6, "brass", axis="Y", seg=12)
    fixed_physics(s, 3.0)
    s.collider("left", (10.4, 4.6, 5.8), (0, -3.0, 2.9))
    s.collider("right", (10.4, 4.6, 5.8), (0, 3.0, 2.9))
    s.socket("portOutlet", (6.0, 0, 1.2))
    s.socket("front", (6.5, 0, 1.2))


def kit_dispersal_filtration_tower(s):
    s.owner("body")
    s.ao_floor = 0.54
    s.cyl("plinth", (0, 0, 0.489), 4.288, 0.978, "silver", r2=3.884, seg=24)
    for i, (z, r, r2, d) in enumerate(
        ((0.978, 3.213, 2.922, 5.803), (6.781, 2.87, 2.573, 5.278), (12.059, 2.529, 1.918, 4.453))
    ):
        s.cyl("separator", (0, 0, z + d / 2), r, d, ("poloDark", "poloLight", "bone")[i], seg=24, r2=r2)
        s.cyl("catwalk", (0, 0, z + 0.252), r + 0.611, 0.372, "navy", seg=24)
        s.cyl("edge", (0, 0, z + 0.401), r + 0.624, 0.114, "brass", seg=24)
        if s.lod < 2:
            for j in range(12):
                with s.frame(yaw=math.pi * j / 6):
                    s.box(
                        "spine",
                        ((r + r2) / 2, 0, z + d / 2),
                        (0.183, 0.199, d),
                        "silver",
                        rot=(0, math.atan2(r2 - r, d), 0),
                        bevel=0,
                    )
                    if not s.lod:
                        s.box("baluster", (r + 0.511, 0, z + 0.965), (0.107, 0.099, 1.154), "navySeam", bevel=0)
                        s.box(
                            "rail", (r + 0.511, 0, z + 1.497), (0.099, (r + 0.511) * 0.538, 0.102), "brass", bevel=0
                        )
    s.cyl("vent", (0, 0, 17.114), 1.916, 1.248, "tealDark", r2=2.416, seg=24)
    s.cyl("shaft", (0, 0, 17.737), 2.029, 0.047, "navySeam", seg=24)
    s.cyl("intake", (5.034, 0, 3), 1.228, 5.084, "denimLight", axis="X", seg=16)
    s.cyl("intake flange", (7.371, 0, 3), 1.411, 0.356, "brass", axis="X", seg=16)
    s.box("rest", (6, 0, 1), (0.812, 2.23, 2), "navy", bevel=0)
    fixed_physics(s, 8.0)
    s.collider("tower", (6.4, 6.4, 17.0), (0, 0, 8.5))
    s.collider("duct", (5.0, 2.4, 4.4), (5.5, 0, 2.4))
    s.socket("portDuct", (7.5, 0, 3.0))
    s.socket("front", (8.0, 0, 3.0))


def kit_dispersal_platform(s):
    s.owner("body")
    s.ao_floor = 0.52
    h = 3.0
    s.box("tray", (0, 0, h - 0.136), (8, 4.4, 0.272), "denimLight", bevel=0)
    for side in (-1, 1):
        y = side * 1.789
        for x in (-3.546, 3.546):
            s.box("foot", (x, y, 0.159), (0.85, 0.788, 0.318), "silver", bevel=0)
            s.box("column", (x, y, 1.533), (0.385, 0.353, 2.658), "poloDark", bevel=0)
            if s.lod < 2:
                s.rod("brace", (x, y, 1.094), (x * 0.472, y, 2.841), 0.105, "brass", seg=6)
        s.box("beam", (0, y, 2.721), (7.861, 0.212, 0.357), "navy", bevel=0)
        s.box("lip", (0, side * 2.159, h), (7.912, 0.093, 0.239), "schoolBusYellow", bevel=0)
        railing(s, (-3.92, side * 2.073, h), (3.92, side * 2.073, h), 1.097, spacing=2.614)
        s.rod(
            "stair rail", (4, side * 0.801, h + 1.031), (8.2, side * 0.801, 1.031), 0.067, "schoolBusYellow", seg=6
        )
        for x, z in ((4, h), (8.2, 0)):
            s.box("post", (x, side * 0.801, z + 0.542), (0.095, 0.095, 1.084), "navy", bevel=0)
    for j in range(12):
        x = 4.175 + 0.35 * j
        z = h - 0.111 - j * 0.25
        s.box("tread", (x, 0, z), (0.402, 1.644, 0.18), "silver", bevel=0)
        if not s.lod:
            s.box("nose", (x + 0.193, 0, z + 0.04), (0.047, 1.688, 0.143), "brass", bevel=0)
    if s.lod < 2:
        for j in range(13):
            s.box("drain", ((j - 6) * 0.593, 0, h + 0.016), (0.043, 3.714, 0.053), "pantsCargo", bevel=0)
    s.box(
        "runner", (6.084, 0, h / 2 + 0.083), (5.179, 1.622, 0.171), "navy", rot=(0, math.atan2(h, 4.2), 0), bevel=0
    )
    fixed_physics(s)
    s.collider("deck", (8.0, 4.0, 0.3), (0, 0, h))
    s.socket("stairTop", (4.0, 0, h))
    s.socket("stairBottom", (8.2, 0, 0))
    s.socket("front", (8.6, 0, 0.5))


def kit_dispersal_console(s):
    s.owner("body")
    s.owner("screen", (-0.45, 0, 1.55))
    s.ao_floor = 0.55
    s.box("rubber floor seal", (0, 0, 0.09), (1.6, 3.3, 0.18), "navySeam", bevel=0)
    s.extrude_xz(
        "enamel case",
        [(-0.74, 0.178), (0.61, 0.178), (0.6, 0.81), (0.77, 0.94), (0.77, 1.04), (-0.21, 1.218), (-0.74, 1.14)],
        -1.561,
        1.561,
        "poloDark",
    )
    s.box(
        "key bed",
        (0.294, 0, 1.146),
        (0.91, 3.21, 0.084),
        "silver",
        rot=(0, 0.174, 0),
        bevel=0.032 if not s.lod else 0,
    )
    s.box("CRT hood", (-0.46, 0, 1.575), (0.46, 2.287, 0.863), "pantsCargo", bevel=0.098 if not s.lod else 0)
    s.box("smoked glass", (-0.208, 0, 1.564), (0.063, 2.064, 0.714), "tealDark", "screen", bevel=0)
    for i in range((8, 5, 3)[s.lod]):
        j = i / (8, 5, 3)[s.lod]
        s.box(
            "phosphor trace",
            (-0.166, j * 1.725 - 0.826, 1.508 + 0.112 * math.sin(8 * j)),
            (0.031, 0.105, 0.044),
            "tealLight",
            "screen",
            bevel=0,
            emissive=True,
        )
    for side in (-1, 1):
        y = side * 1.389
        s.box("clamshell", (-0.423, y, 1.373), (0.537, 0.384, 0.53), "bone", bevel=0)
        s.box(
            "tell tale",
            (-0.148, y, 1.421),
            (0.041, 0.207, 0.082),
            "schoolBusYellow" if side < 0 else "tealLight",
            bevel=0,
        )
        # Pressed in close-up at the end: low draws the last of the three models even there.
        s.cyl("knob", (0.424, 1.244 * side, 1.137), 0.102, 0.125, "survivorRed", seg=6 if s.lod == 2 else 8)
        if s.lod < 2:
            s.box(
                "key tray",
                (0.336, 0.587 * side, 1.138),
                (0.495, 0.908, 0.067),
                "navySeam",
                rot=(0, 0.174, 0),
                bevel=0,
            )
            s.box("foot", (0.59, 1.387 * side, 0.537), (0.134, 0.146, 0.82), "silver", bevel=0)
            if not s.lod:
                for j in range(3):
                    s.box(
                        "louvre", (0.614, 0.84 * side, 0.42 + j * 0.108), (0.054, 0.723, 0.049), "navySeam", bevel=0
                    )
                    s.box(
                        "keys",
                        (0.195 + j * 0.142, 0.587 * side, 1.203 - 0.025 * j),
                        (0.061, 0.722, 0.042),
                        "denimStitch",
                        rot=(0, 0.174, 0),
                        bevel=0,
                    )
    fixed_physics(s)
    s.collider("body", (1.6, 3.3, 1.3), (0, 0, 0.65))
    s.collider("screen", (0.6, 3.0, 1.0), (-0.5, 0, 1.55))
    s.socket("progressScreen", (-0.40, 0, 1.55), "screen")
    s.socket("operator", (1.0, 0, 0))
    s.socket("front", (1.2, 0, 0.6))
