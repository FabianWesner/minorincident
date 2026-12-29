"""Paint the sprinter of shape.py with the jogger's painter, then hand the three tiers to build.py.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.inf.sprinter/colour.py

His target picture (paint/target.webp) is laid on in the pose it was drawn from (paint/pose.npz). Skin, face, unwrapping,
light and the far tiers are hers (assets/skin.inf.jogger/paint.py); cloth, cap, hair and shoes are painted here.
"""

import json
from pathlib import Path
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import shape  # noqa: E402
import paint as her  # noqa: E402
from paint import CACHE, LUMA, SIZE, WEB, calm, cloth_like, lay, look, mix, noise, ragged, sample, skin_like, step, stitched  # noqa: E402

body, flat, unflat = shape.body, shape.flat, shape.unflat
W, H = 1012, 1554
RED, WHITE, COAL = np.array([0.370, 0.058, 0.056]), np.array([0.580, 0.545, 0.535]), np.array([0.150, 0.134, 0.136])
FELT, LEATHER, DIRT, BLOOD = np.array([0.128, 0.114, 0.106]), np.array([0.370, 0.066, 0.055]), np.array([0.300, 0.215, 0.160]), np.array([0.520, 0.070, 0.058])
her.HERE, her.W, her.H = HERE, W, H
her.SKIN, her.GREEN, her.BLOOD = np.array([0.402, 0.410, 0.348]), np.array([0.388, 0.400, 0.340]), BLOOD
her.GAIN.update(cap=1.5, mane=0.8, beads=1.0, sock=1.1, lock=0.75, trunk=1.45, arm=1.3)
her.FAMILY.update(beads="none", seat="shorts")
her.SHOES = [[(195, 1240), (222, 1228), (305, 1280), (330, 1450), (160, 1450)], [(362, 1235), (392, 1212), (500, 1245), (618, 1380), (600, 1425), (340, 1410)]]
her.HANDS = [[(122, 890), (190, 862), (270, 838), (268, 868), (255, 945), (185, 985), (112, 950)], [(800, 790), (795, 740), (845, 712), (905, 700), (922, 760), (905, 800), (850, 835)]]
her.CUFFS = [[(107, 850), (116, 830), (160, 814), (205, 822), (214, 845), (160, 875), (122, 915)], [(752, 755), (770, 705), (808, 689), (840, 706), (800, 745), (808, 792), (780, 785)]]
her.HEAD = [(270, 100), (620, 100), (680, 330), (612, 365), (565, 400), (552, 468), (500, 497), (452, 478), (405, 390), (380, 372), (270, 340)]
her.SHORTS = [(352, 850), (430, 876), (520, 888), (578, 868), (565, 905), (540, 985), (465, 1036), (405, 1015), (345, 930), (292, 972), (268, 948), (310, 905)]
her.HAIR = [(270, 175), (365, 180), (365, 240), (425, 238), (440, 262), (405, 330), (385, 375), (300, 330)]
VEST = [(300, 372), (345, 364), (385, 455), (470, 512), (545, 490), (580, 580), (592, 780), (598, 860), (470, 884), (338, 840), (345, 800), (300, 665), (372, 660), (380, 600), (340, 440)]
w_, v_, rw, rv, mv, mw, mh = body.EYE_W, body.EYE_V, body.EYE_RW, body.EYE_RV, body.MOUTH_V, body.MOUTH_W, body.MOUTH_H
her.FACE = [
    ((w_, v_), (472, 318)), ((w_ + rw, v_ + 0.0066), (445, 308)), ((w_ - rw, v_ - 0.0066), (498, 331)), ((w_, v_ + rv), (471, 304)), ((w_, v_ - rv), (474, 333)),
    ((-w_, v_), (568, 334)), ((-w_ + rw, v_ - 0.0066), (548, 340)), ((-w_ - rw, v_ + 0.0066), (585, 325)), ((-w_, v_ + rv), (570, 322)), ((-w_, v_ - rv), (568, 345)),
    ((0, 0.074), (534, 354)), ((0, 0.062), (530, 371)), ((0.017, 0.067), (510, 359)), ((-0.017, 0.067), (550, 362)), ((0, 0.106), (537, 320)),
    ((0, mv + mh), (506, 391)), ((mw, mv), (456, 424)), ((-mw, mv), (545, 425)), ((0, mv - mh), (493, 458)), ((0.035, mv + 0.028), (473, 397)), ((-0.035, mv + 0.028), (542, 399)), ((0.035, mv - 0.028), (462, 449)), ((-0.035, mv - 0.028), (531, 459)),
    ((0, -0.040), (495, 491)), ((0.034, -0.032), (446, 470)), ((-0.03, -0.032), (524, 486)), ((0.066, -0.004), (434, 440)), ((0.088, 0.035), (412, 392)), ((0.084, 0.064), (408, 350)), ((-0.080, 0.045), (578, 374)), ((-0.080, 0.066), (590, 354)), ((0.03, 0.124), (508, 296)), ((-0.03, 0.124), (556, 306)),
]
her.EDGES = {
    "handR": [(116, 935), (125, 905), (235, 841), (262, 848), (264, 855), (250, 935), (170, 978), (128, 962)],
    "handL": [(795, 765), (800, 720), (880, 703), (905, 720), (915, 752), (905, 790), (850, 829), (815, 800)],
    "cuffR": [(110, 855), (116, 835), (160, 817), (200, 822), (210, 838), (205, 858), (125, 910), (117, 900)],
    "cuffL": [(757, 750), (775, 705), (808, 692), (835, 703), (838, 712), (806, 790), (795, 790), (768, 775)],
    "shoeR": [(166, 1432), (205, 1240), (218, 1233), (300, 1280), (320, 1400), (318, 1437), (230, 1446), (175, 1443)],
    "shoeL": [(348, 1375), (372, 1230), (388, 1218), (495, 1250), (608, 1380), (600, 1400), (480, 1420), (357, 1395)],
}
on_cap = lambda deg, k: flat(shape.cap_at(np.radians(np.array(float(deg))), np.array(float(k))))
on_brim = lambda deg, k: flat(shape.brim_at(np.radians(np.array(float(deg))), np.array(float(k))))
CAP = [(on_cap(0, 0), (536, 228)), (on_cap(35, 0), (470, 222)), (on_cap(55, 0), (424, 230)), (on_cap(100, 0), (364, 237)), (on_cap(-50, 0), (607, 246)), (on_cap(0, 1), (540, 132)), (on_cap(45, 1), (438, 116)), (on_cap(100, 0.9), (376, 146)), (on_cap(-50, 1), (606, 152)), (on_cap(0, 0.5), (538, 182))]
BRIM = [(on_brim(0, 1), (560, 268)), (on_brim(0, 0), (536, 228)), (on_brim(40, 1), (468, 266)), (on_brim(60, 0), (426, 234)), (on_brim(62, 0.9), (436, 252)), (on_brim(-40, 1), (628, 290)), (on_brim(-58, 1), (646, 308)), (on_brim(-60, 0), (610, 250))]
view = {}


def picture(points):
    """Rest spots on the picture, through the body it was drawn over."""
    if not view:
        d = np.load(HERE / "paint/pose.npz")
        share, rows = np.zeros((len(d["rest"]), len(d["names"]))), np.arange(len(d["rest"]))
        for k in range(3):
            np.add.at(share, (rows, d["part"][:, k].astype(int)), d["share"][:, k].astype(float))
        her._guide.update(eye=d["eye"])
        view.update({k: d[k] for k in ("bones", "view", "proj", "fit")}, tree=her.cKDTree(d["rest"]), share=share)
    p = np.atleast_2d(np.asarray(points, float))
    away, k = view["tree"].query(p, k=8)
    w = 1 / (away + 0.006) ** 2
    share = (view["share"][k] * (w / w.sum(1, keepdims=True))[:, :, None]).sum(1)
    posed = np.einsum("ij,jkl,il->ik", share, view["bones"], np.c_[p, np.ones(len(p))])
    near = np.c_[posed, np.ones(len(p))] @ view["view"].T
    c = near @ view["proj"].T
    c, (zoom, left, top) = c[:, :2] / c[:, 3:], view["fit"]
    return posed, np.column_stack([((c[:, 0] + 1) / 2 * 784 * zoom + left) * W / 690, ((1 - c[:, 1]) / 2 * 1049 * zoom + top) * W / 690, near[:, 2]])


def worn(c, p, seed, amount=0.5):
    mix(c, DIRT, ragged(p, 14, seed, 0.12, 6) * amount)


def shoe(c, p, part, side, sure, n):
    """Red leather with pale swooshes and a scuffed toe cap over a dirty white sole; the picture's own paint where it shows."""
    yaw, f = body.YAW[side], body.FEET[side]
    x, z, y = p[:, 0] - f[0], p[:, 2] * side - f[2], p[:, 1]
    along, across = x * np.cos(yaw) + z * np.sin(yaw), -x * np.sin(yaw) + z * np.cos(yaw)
    d = LEATHER * (0.98 + 0.45 * noise(p, 16, 241) + 0.25 * noise(p, 70, 242))[:, None]
    # The swoosh: a wedge that rises to the heel, and a pale counter behind it.
    line = y - 0.086 - 0.34 * np.clip(0.03 - along, 0, 1) + 0.25 * np.clip(along - 0.03, 0, 1)
    swoosh = step(0.012, 0.009, np.abs(line) + 0.12 * np.clip(along - 0.02, 0, 1)) * step(-0.092, -0.086, along) * step(0.070, 0.062, along)
    pale = WHITE * 0.92 * (1 + 0.4 * noise(p, 40, 243))[:, None]
    d += (pale - d) * swoosh[:, None]
    stitched(d, np.where(y < 0.125, along - 0.080 + 1.3 * across**2 / 0.09, 1), across, (0.60, 0.40, 0.30))
    stitched(d, np.where(y < 0.150, along + 0.066 - 0.35 * (y - 0.1), 1), y, (0.60, 0.40, 0.30))
    d *= (1 - 0.35 * np.exp(-(((y - 0.140) / 0.004) ** 2)))[:, None]
    mix(d, [0.20, 0.10, 0.08], ragged(p, 34, 244, 0.24, 9) * 0.6)
    lining = (y > 0.138) & ((n[:, 0] * (p[:, 0] - f[0] + 0.055) + n[:, 2] * side * z) < 0)
    mix(d, [0.20, 0.045, 0.045], lining * 0.9)
    rim = WHITE * 0.90 * (0.96 + 0.4 * noise(p, 24, 245) + 0.35 * noise(p, 90, 246))[:, None]
    mix(rim, DIRT, step(0.050, 0.006, y + 0.03 * noise(p, 20, 247)) * 0.55)
    mix(rim, DIRT * 0.7, ragged(p, 40, 248, 0.20, 9) * 0.7)
    # Tread notches along the lower edge, one groove above them.
    rim *= (1 - 0.55 * step(0.024, 0.018, y) * (np.sin(along * 210) > 0.30))[:, None]
    rim *= (1 - 0.55 * np.exp(-(((y - 0.030 - 0.006 * np.sin(along * 75) - 0.10 * np.clip(along - 0.06, 0, 1)) / 0.0030) ** 2)))[:, None]
    mix(rim, [0.12, 0.09, 0.08], (n[:, 1] < -0.8) * 0.8)
    tie = np.array([0.52, 0.46, 0.41]) * (0.95 + 0.5 * noise(p, 110, 249))[:, None]
    for name, own, trust in (("shoe", d, 0.50), ("sole", rim, 0.30), ("lace", tie, 0.35), ("tongue2", LEATHER * 0.92 * (1 + 0.5 * noise(p, 40, 250))[:, None], 0.6)):
        m = part == name
        c[m] = (own + (c - own) * (trust * sure)[:, None])[m]


def splats(p, seed, edge, freq=8):
    """Splashes of blood with small drops about them, drawn out downwards."""
    q = p * [1, 0.55, 1]
    return np.maximum(ragged(q, freq, seed, edge, 16), ragged(p, freq * 4, seed + 4, 0.44, 16))


def limb_paint(out, where, normal, kind, shown):
    """The sides of arms and legs the picture does not show: strings of muscle, veins, grime and long scratches, as on its front."""
    rows = np.flatnonzero(np.isin(kind, ("arm", "leg")))
    p, n, arm = where[rows], normal[rows], kind[rows] == "arm"
    _, a = shown(rows)
    _, twin = shown(rows, True)
    bare = 1 - np.maximum(a, 0.6 * twin)
    side = np.where(p[:, 2] > 0, 1, -1)
    along = np.where(arm, np.abs(p[:, 2]) * 0.72 - p[:, 1] * 0.62, -p[:, 1])
    # Bearing round the limb, taken from the way the skin faces.
    round_ = np.where(arm, np.arctan2(n[:, 0], n[:, 1] * 0.75 + n[:, 2] * side * 0.62), np.arctan2(n[:, 2] * side, n[:, 0]))
    lane = np.column_stack([round_ * 0.05 + side * 0.4, along * 0.22, 0 * along])
    c = out[rows]
    pull = noise(lane, 55, 601) + 0.6 * noise(lane, 120, 602)
    c *= (1 + bare * 0.55 * np.clip(pull, -0.6, 0.45))[:, None]
    # Dark furrows between the bellies of the muscles, a pale ridge beside each.
    wave = round_ * 3 + 5.0 * np.sin(along * 14 + side) * 0.35
    c *= (1 - bare * 0.26 * np.clip(np.cos(wave), 0, 1) ** 5 + bare * 0.13 * np.clip(np.cos(wave - 0.8), 0, 1) ** 5)[:, None]
    vein = np.exp(-((noise(np.column_stack([lane[:, 0], lane[:, 1] * 2.2, lane[:, 2]]), 34, 604) / 0.035) ** 2))
    mix(c, her.SKIN * [0.62, 0.72, 0.70], vein * bare * 0.40)
    mix(c, [0.200, 0.150, 0.105], ragged(p, 24, 606, 0.20, 6) * bare * 0.45)
    cut = ragged(np.column_stack([lane[:, 0] * 1.5, lane[:, 1] * 0.9, lane[:, 2]]), 34, 608, 0.25, 7)
    mix(c, BLOOD * (0.66 + 0.6 * noise(p, 70, 609))[:, None], cut * bare * 0.8)
    # Flushed over knuckles of muscle, elbows and knees.
    mix(c, [0.470, 0.300, 0.262], ragged(p, 11, 610, 0.02, 3) * 0.42)
    out[rows] = c
    # The tendons on the back of his hands are only hinted at.
    rows = np.flatnonzero(kind == "hand")
    p = where[rows]
    c = skin_like(p, her.SKIN, 611, 0.30)
    mix(c, BLOOD * 0.85, ragged(p, 30, 613, 0.16, 9) * 0.8)
    out[rows] += (c - out[rows]) * 0.6


def trunk_paint(out, target, where, normal, local, kind, shown, masks):
    """White ribbed vest with red bindings over skin; then seat, shorts, socks and wrist bands."""
    limb_paint(out, where, normal, kind, shown)
    vest = her.region([VEST])
    rows = np.flatnonzero(np.isin(kind, ("trunk", "neck", "hem")))
    p, what = where[rows], kind[rows]
    skin_ = skin_like(p, her.SKIN, 301, 0.30)
    # Deep in the collar, under the chin: raw once the head is gone.
    mix(skin_, BLOOD * 0.62 * (1 + 0.5 * noise(p, 45, 303))[:, None], step(0.885, 0.905, p[:, 1] + 0.006 * noise(p, 40, 304)) * step(0.075, 0.055, np.abs(p[:, 2])) * (what == "trunk") * 0.9)
    y, z = p[:, 1], np.abs(p[:, 2])
    turn = np.arctan2(p[:, 2], p[:, 0] + 0.03)
    cloth = WHITE * (0.96 + 0.26 * noise(p, 12, 311) + 0.16 * noise(p, 45, 312))[:, None]
    knit = np.sin(turn * 150) * (0.6 + 0.4 * np.sin(y * 1500))
    cloth *= (1 + 0.07 * knit)[:, None]
    worn(cloth, p, 313, 0.55)
    crease = lambda at, slope, wide: np.exp(-(((y - at - slope * z + 0.012 * noise(p, 14, 317)) / wide) ** 2))
    low = step(0.66, 0.60, y)
    cloth *= (1 - 0.14 * (crease(0.582, 0.10, 0.005) + crease(0.596, -0.18, 0.004) + 0.7 * crease(0.625, 0.22, 0.004)) - 0.10 * low)[:, None]
    rear = step(-0.03, -0.07, p[:, 0])
    # Sweat and road dust on his back, and broad soft folds in the cloth.
    cloth *= (1 - rear * (0.06 + 0.20 * np.clip(noise(p * [1, 0.7, 1], 9, 318), 0, 1)))[:, None]
    cloth *= (1 + rear * 0.10 * np.sin(p[:, 2] * 900))[:, None]
    mix(cloth, DIRT, rear * ragged(p, 34, 319, 0.20, 12) * 0.55)
    # Folds that hang from the shoulder blades and bunch in the small of his back: each a dark line with a lit edge.
    q = p[:, 2] + 0.010 * noise(p, 11, 327)
    for at, slope, low_, high in ((0.030, 0.10, 0.62, 0.80), (-0.034, -0.12, 0.60, 0.78), (0.058, 0.20, 0.57, 0.72), (-0.060, -0.18, 0.58, 0.74), (0.004, -0.05, 0.56, 0.68)):
        d = q - at - slope * (y - 0.70)
        there = rear * step(low_, low_ + 0.04, y) * step(high, high - 0.05, y)
        cloth *= (1 - there * (0.30 * np.exp(-((d / 0.0032) ** 2)) - 0.12 * np.exp(-(((d - 0.0065) / 0.0035) ** 2))))[:, None]
    blood = splats(p, 321, 0.10)
    mix(cloth, BLOOD * (0.62 + 0.55 * noise(p, 34, 322) + 0.35 * noise(p, 120, 323))[:, None], blood * 0.92)
    streak = rear * ragged(p * [1, 0.22, 1], 15, 325, 0.20, 16) * step(0.62, 0.72, y + 0.10 * noise(p, 18, 326))
    mix(cloth, BLOOD * (0.70 + 0.55 * noise(p, 60, 328))[:, None], streak * 0.9)
    mix(cloth, [0.62, 0.30, 0.27], np.clip(ragged(p * [1, 0.55, 1], 8, 321, 0.07, 9) - blood, 0, 1) * 0.40)
    edge = body.shirt_edge(p) + 0.002 * noise(p, 60, 315)
    red = RED * (0.98 + 0.5 * noise(p, 60, 316))[:, None]
    bound = step(0.0125, 0.0110, edge) * (what == "trunk")
    side_seam = np.exp(-(((p[:, 0] + 0.035 + 0.55 * (y - 0.60)) / 0.0022) ** 2)) * step(0.735, 0.72, y)
    cloth *= (1 - 0.40 * np.exp(-(((edge - 0.0125) / 0.0022) ** 2)))[:, None]
    cloth += (red - cloth) * np.maximum(bound, side_seam * 0.8)[:, None]
    stitched(cloth, edge - 0.0090, y + z, (0.62, 0.24, 0.20))
    # The tight hem: half soaked, a double seam.
    hem = what == "hem"
    mix(cloth, RED, hem * step(0.520, 0.513, y + 0.006 * noise(p, 30, 318)) * 0.85)
    stitched(cloth, np.where(hem, y - 0.524, 1), turn * 0.12, (0.62, 0.36, 0.30))
    inside = np.maximum(step(-0.0008, 0.0010, edge) * (what == "trunk"), hem)
    skin_ *= (1 - 0.40 * step(-0.012, 0.0, edge) * (what == "trunk"))[:, None]
    c = skin_ + (cloth - skin_) * inside[:, None]
    for twin in (True, False):
        s, a = shown(rows, twin)
        seen = calm(sample(target, s[:, 0] - 0.5, s[:, 1] - 0.5), 0.60)
        a = a * (look(masks["head"], s) < 0.05) * (look(masks["shorts"], s) < 0.10) * step(0.55, 0.15, look(masks["rim"], s)) * (look(masks["hand"], s) < 0.05) * (look(masks["cuff"], s) < 0.05)
        # Cloth takes only cloth, skin only skin; his far side is not the wound of the near one.
        lum = np.maximum(seen @ LUMA, 1e-3)
        # The picture's white is brought to the white of the cloth beside it.
        white = (a > 0.6) & (inside > 0.9) & (what == "trunk") & (lum > 0.28) & (seen[:, 0] < seen[:, 1] * 1.25)
        if white.sum() > 500:
            seen = seen + (seen * np.median(cloth[white], 0) / np.median(seen[white], 0) - seen) * (inside * step(1.6, 1.2, seen[:, 0] / np.maximum(seen[:, 1], 1e-3)))[:, None]
            lum = np.maximum(seen @ LUMA, 1e-3)
        tan = (seen[:, 0] - seen[:, 2]) / lum
        redder = (seen[:, 0] - seen[:, 1]) / lum
        a = a * (1 - inside * step(0.32, 0.50, tan) * step(1.0, 0.7, redder))
        # Nor the dark gap between vest and shorts, nor what lies past the waist's edge.
        a = a * (1 - inside * step(0.30, 0.20, lum) * step(0.9, 0.5, redder)) * (1 - inside * step(0.592, 0.570, y) * step(0.055, 0.085, z))
        # Where the cloth turns away the picture shows only its shaded edge.
        a = a * (1 - inside * step(0.50, 0.12, normal[rows][:, 0]))
        a = a * np.where(inside > 0.5, step(0.05, 0.5, look(vest, s)), 1) * (1 - 0.7 * bound)
        if twin:
            a = a * step(0.04, 0.07, z) * 0.85
        c += (seen - c) * a[:, None]
    out[rows] = c

    rows = np.flatnonzero(kind == "beads")
    p = where[rows]
    c = np.tile([0.075, 0.055, 0.050], (len(rows), 1)) * (1 + 0.5 * noise(p, 60, 351))[:, None]
    u = local[rows]
    dots = np.maximum(np.sin(u[:, 1] * 200) * np.sin(u[:, 0] * 12), 0)
    mix(c, [0.42, 0.36, 0.30], dots * 0.8)
    out[rows] = c

    rows = np.flatnonzero(kind == "shorts")
    p, h = where[rows], local[rows][:, 1]
    upper = h < 0.70
    c = cloth_like(p, COAL, 331)
    c *= (1 + 0.07 * np.sin((p[:, 1] + p[:, 0] * 0.6) * 1900))[:, None]
    mix(c, [0.36, 0.27, 0.21], ragged(p, 12, 333, 0.20, 5) * 0.35)
    ahead, z = p[:, 0] > 0.03, np.abs(p[:, 2])
    # A pale stripe down each side, blood on it; fly and pockets.
    side = np.where(p[:, 2] > 0, 1, -1)
    outer = np.where(~upper, z - np.where(side > 0, body.leg_rows(1, np.minimum(p[:, 1], 0.5))[:, 2], body.leg_rows(-1, np.minimum(p[:, 1], 0.5))[:, 2]) > 0.02, z > 0.09)
    stripe = step(0.012, 0.009, np.abs(p[:, 0] - shape.stripe_at(p[:, 2], p[:, 1]))) * outer
    c += (WHITE * 0.62 * (1 + 0.5 * noise(p, 50, 334))[:, None] - c) * (stripe * 0.9)[:, None]
    mix(c, BLOOD * 0.9, stripe * ragged(p, 22, 335, 0.0, 10) * 0.8)
    # None between the legs, where it reads as a hole.
    mix(c, BLOOD * 0.85, ragged(p * [1, 1.8, 0.7], 13, 336, 0.30, 14) * 0.85 * np.maximum(step(0.045, 0.070, z), step(0.455, 0.475, p[:, 1])))
    c *= (1 - 0.45 * np.exp(-((p[:, 2] / 0.0025) ** 2)) * upper)[:, None]
    stitched(c, np.where(ahead & upper, p[:, 2] + 0.016, 1), p[:, 1], (0.36, 0.25, 0.20))
    pocket = np.where(ahead, z - 0.070 - 0.35 * (p[:, 1] - 0.47), 1)
    stitched(c, pocket, p[:, 1], (0.36, 0.25, 0.20))
    back = np.maximum(np.abs(z - 0.056) / 0.030, np.abs(p[:, 1] - 0.452) / 0.030)
    stitched(c, np.where((p[:, 0] < -0.03) & upper, (back - 1) * 0.030, 1), p[:, 1] + z, (0.36, 0.25, 0.20))
    s, a = shown(rows)
    seen = calm(sample(target, s[:, 0] - 0.5, s[:, 1] - 0.5), 0.24)
    a = 0.55 * a * step(0.5, 0.95, look(masks["shorts"], s)) * step(0.55, 0.15, look(masks["rim"], s)) * (h < 0.99)
    c += (seen - c) * a[:, None]
    # The hem: a seam, then loose threads bleached pale.
    stitched(c, (h - 0.905) * 0.142, local[rows][:, 0] * 0.4, (0.33, 0.23, 0.18))
    fray = step(0.975, 1.0, h + 0.05 * noise(p, 90, 337))
    mix(c, [0.30, 0.22, 0.175], fray * (0.55 + 0.7 * noise(p, 160, 338)))
    c *= (1 - 0.55 * step(1.004, 1.012, h))[:, None]
    out[rows] = c

    rows = np.flatnonzero(kind == "sock")
    p = where[rows]
    c = WHITE * 0.98 * (0.96 + 0.3 * noise(p, 18, 361) + 0.2 * noise(p, 60, 362))[:, None]
    c *= (0.90 + 0.13 * np.sin(local[rows][:, 0] * 2 * np.pi * 22))[:, None]
    worn(c, p, 363, 0.45)
    mix(c, BLOOD, ragged(p, 24, 365, 0.38, 12) * 0.7)
    c *= (1 - 0.35 * np.exp(-(((p[:, 1] - 0.190) / 0.005) ** 2)))[:, None]
    out[rows] = c
    rows = np.flatnonzero(kind == "cuff")
    p = where[rows]
    c = RED * 0.92 * (0.98 + 0.5 * noise(p, 26, 371) + 0.7 * noise(p, 150, 372))[:, None]
    out[rows] = c


def cap_paint(out, target, where, local, kind, shown, lift):
    """Faded felt with stitched seams and what is left of a badge."""
    for name, marks in (("cap", CAP), ("brim", BRIM)):
        rows = np.flatnonzero(kind == name)
        p, (turn, k) = where[rows], local[rows].T
        q = unflat(p)
        c = FELT * (0.98 + 0.55 * noise(p, 10, 401) + 0.30 * noise(p, 45, 402) + 0.22 * noise(p, 150, 403))[:, None]
        mix(c, [0.200, 0.165, 0.140], ragged(p, 8, 405, 0.10, 4) * 0.35)
        mix(c, FELT * 0.62, ragged(p, 13, 406, 0.16, 6) * 0.5)
        if name == "cap":
            turn = np.arctan2(q[:, 2], q[:, 0] - shape.CAP_U)
            for deg in (52, -52, 128, -128):
                stitched(c, np.where(k < 1.03, (turn - np.radians(deg)) * 0.10, 1), q[:, 1], (0.27, 0.19, 0.14))
            stitched(c, np.where(k < 1.0, (k - 0.17) * 0.09, 1), turn * 0.11, (0.27, 0.19, 0.14))
            stitched(c, (k - 0.93) * 0.09, turn * 0.11, (0.27, 0.19, 0.14))
            mix(c, [0.22, 0.175, 0.14], np.exp(-(((k - 1.0) / 0.05) ** 2)) * 0.35)
        else:
            stitched(c, np.where(k < 1.0, (k - 0.84) * 0.09, 1), turn * 0.15, (0.44, 0.30, 0.19))
            mix(c, [0.36, 0.25, 0.17], step(0.90, 0.99, k) * step(1.06, 1.0, k) * 0.5)
        s, a = shown(rows)
        seen, _ = lay(target, s, lift(marks), 1.0)
        a = a * (k < 1.02) * (step(1.75, 1.45, turn) * step(-1.02, -0.85, turn) if name == "cap" else step(1.25, 1.05, turn) * step(-1.15, -0.95, turn))
        # The cloth is one colour all round. The picture gives its grain, and on the front what is left of the badge.
        lum = np.maximum(seen @ LUMA, 1e-3)
        grain = np.clip(lum / np.maximum(np.median(lum[a > 0.5]), 1e-3), 1.0, 1.35)
        c *= (1 + (grain - 1) * a * 0.55)[:, None]
        if name == "cap":
            # The crown stands in the hair's and the brim's shade; its cloth is the brim's brown all round.
            c *= (1 + 0.75 * step(1.0, 0.93, k))[:, None] * np.where(k[:, None] < 1, [1.04, 1.0, 0.95], 1)
        if name == "cap":
            x, y = s[:, 0], s[:, 1]
            place_ = a * step(462, 476, x) * step(600, 588, x) * step(140, 152, y) * step(228, 218, y)
            red = place_ * step(1.45, 2.0, seen[:, 0] / np.maximum(seen[:, 1], 1e-3))
            white = place_ * step(0.17, 0.26, lum) * (1 - red)
            mix(c, BLOOD * (0.95 + 0.6 * noise(p, 90, 407))[:, None], red * 0.92)
            mix(c, WHITE * 0.95, white * 0.92)
        if name == "brim":
            under = k > 1.06
            c[under] = (FELT * 0.55 * (1 + 0.4 * noise(p, 40, 409))[:, None])[under]
        out[rows] = c


def hair_paint(out, target, where, normal, local, kind, shown, masks):
    for name in ("mane", "lock"):
        rows = np.flatnonzero(kind == name)
        q, n, (a, b) = unflat(where[rows]), normal[rows], local[rows].T
        if name == "mane":
            turn = np.arctan2(q[:, 2], q[:, 0] - 0.03)
            c = her.strands(np.column_stack([turn * 0.13, q[:, 1] * 0.05, 0 * turn]), 501) * 0.85
        else:
            # a runs along the lock, b tells the locks apart.
            lane = np.column_stack([np.arctan2(n[:, 2], n[:, 1]) * 0.020 + b * 0.7, a * 0.012, n[:, 0] * 0.012])
            c = her.strands(lane, 511) * (0.50 + 0.62 * step(0.05, 0.85, a))[:, None]
            c *= (0.86 + 0.26 * np.sin(np.arctan2(n[:, 2], n[:, 1]) * 9 + b * 20 + 2.5 * a))[:, None]
        c = c * [0.80, 0.98, 1.08]
        # The tips are bleached by the sun.
        if name == "lock":
            mix(c, [0.30, 0.20, 0.125], step(0.55, 1.0, a) * 0.45)
        s, sure = shown(rows)
        seen = calm(sample(target, s[:, 0] - 0.5, s[:, 1] - 0.5), 0.24, 0.36)
        sure = sure * step(0.6, 1.0, look(masks["hair"], s)) * (seen[:, 0] > seen[:, 2] * 1.08)
        out[rows] = c + (seen - c) * (sure * 0.5)[:, None]


her_head = her.head_paint


def head_paint(out, target, where, normal, local, kind, shown, lift):
    her_head(out, target, where, normal, local, kind, shown, lift)
    # The vest's tucked edge inside the shorts.
    rows = np.flatnonzero((kind == "plug") & (local[:, 1] > 1))
    p = where[rows]
    c = cloth_like(p, WHITE * 0.80, 341)
    mix(c, RED * 0.55, step(0.518, 0.512, p[:, 1]) * 0.9)
    out[rows] = c
    # Nails: the outer side of each fingertip, found from the middle of its hand.
    rows = np.flatnonzero(kind == "finger")
    p, t = where[rows], local[rows][:, 0]
    nail = np.zeros(len(kind))
    for right in (True, False):
        his = (p[:, 2] > 0) == right
        out_ = p[his] - p[his].mean(0)
        facing = (normal[rows][his] * out_).sum(1) / np.maximum(np.linalg.norm(out_, axis=1), 1e-4)
        nail[rows[his]] = step(0.42, 0.45, t[his]) * step(0.545, 0.525, t[his]) * step(0.45, 0.70, facing)
    view["nail"] = nail
    # Thick brows that meet his frown.
    rows = np.flatnonzero(kind == "face")
    h = body.to_head(where[rows])
    a = np.abs(h[:, 2])
    line = 0.1105 + (a - 0.014) * 0.33
    brow = (h[:, 0] > 0.04) * np.exp(-(((h[:, 1] - line) / 0.0056) ** 4)) * step(0.008, 0.015, a) * step(0.086, 0.074, a)
    c = out[rows]
    # Cheeks and jaw behind the picture's edge: tanned skin with grime and dried spatter, not bare green.
    back = step(0.055, 0.015, h[:, 0])
    pale = step(0.02, 0.10, c[:, 1] - c[:, 2] * 1.1) * (c[:, 0] < c[:, 1] * 1.6)
    mix(c, her.SKIN * 0.92 * (1 + 0.35 * noise(h, 22, 83) + 0.2 * noise(h, 90, 84))[:, None], back * pale * 0.7)
    mix(c, [0.200, 0.110, 0.085], back * step(0.045, -0.03, h[:, 1]) * 0.45)
    mix(c, BLOOD * 0.75, back * ragged(h, 60, 85, 0.36, 5) * 0.7)
    # Less yellow, more grey: the skin of his arms.
    c *= 1 + (np.array([0.98, 1.02, 1.05]) - 1) * step(1.9, 1.3, c[:, 0] / np.maximum(c[:, 1], 1e-3))[:, None]
    mix(c, [0.165, 0.108, 0.078], brow * (0.85 + 0.4 * noise(h, 140, 81)))
    out[rows] = c


her_far = her.paint_far


def paint_far(b, uv, near):
    """Far off, wrist bands and socks are paint on bare limbs."""
    done = her_far(b, uv, near)
    used, where, normal, kind, out = done
    y = where[:, 1]
    # Where the near band covers the limb, its own colour comes through.
    for name, part, mask in (("cuff", "arm", (kind == "arm") & (y < 0.672)), ("cuff", "hand", (kind == "hand") & (y > 0.622)), ("sock", "leg", (kind == "leg") & (y < 0.226))):
        his = np.flatnonzero(near[3] == name)[::7]
        _, i = her.cKDTree(near[1][his]).query(where[mask], k=5)
        out[mask] = near[4][his][i].mean(1)
    # The embers are drawn by the shader: the paint has only their dark sockets.
    h = body.to_head(where)
    e = body.eye_r(h[:, 2], h[:, 1])
    mix(out, [0.10, 0.045, 0.040], (kind == "face") * (h[:, 0] > 0.03) * step(2.0, 1.4, e))
    return done


her_grade = her.grade


def grade(c, kind, glowing):
    """All his bare skin takes one grey-green; the picture's black creases do not smear over the fingers."""
    limb = np.isin(kind, ("arm", "leg", "hand", "finger"))
    s = c[limb]
    lum = np.maximum(s @ LUMA, 1e-3)
    bare = step(1.9, 1.40, s[:, 0] / np.maximum(s[:, 1], 1e-3))
    tone = her.SKIN / (her.SKIN @ LUMA)
    s = s + (tone * lum[:, None] - s) * (bare * 0.45)[:, None]
    # Blood dries dark on the skin.
    s = s * (1 - 0.30 * (1 - bare))[:, None]
    low = np.isin(kind[limb], ("hand", "finger")) * step(0.26, 0.14, lum) + np.isin(kind[limb], ("arm", "leg")) * step(0.24, 0.10, lum) * bare * 0.7
    s = s + (tone * 0.27 * [1.10, 0.92, 0.9] - s) * (low * 0.8)[:, None]
    c = c.copy()
    c[limb] = s
    nail = view.get("nail")
    if nail is not None and len(nail) == len(c):
        # A yellowed plate with a dark rim.
        mix(c, [0.16, 0.10, 0.08], step(0.05, 0.35, nail) * 0.75)
        mix(c, [0.40, 0.35, 0.26], step(0.55, 0.85, nail) * 0.95)
    return her_grade(c, kind, glowing)


her.grade, her.paint_far = grade, paint_far
her.picture, her.shoe, her.trunk_paint, her.visor_paint, her.hair_paint, her.head_paint = picture, shoe, trunk_paint, cap_paint, hair_paint, head_paint


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    near = None
    for lod in range(3):
        b = body.sculpt(lod)
        uv = her.unwrap(b, SIZE[lod])
        done = her.paint_near(b, uv) if lod == 0 else her.paint_far(b, uv, near)
        near = near or done
        path = WEB / f"skin.inf.sprinter.lod{lod}.webp"
        her.save(her.spread(done[4], done[0], SIZE[lod]), path)
        weights = [(i, body.NAMES.index(n), w) for i, row in enumerate(b.w) for n, w in row]
        up = uv * [1, -1] + [0, 1]
        (CACHE / f"sprinter.lod{lod}.ends.json").write_text(json.dumps(b.ends))
        np.savez(CACHE / f"sprinter.lod{lod}.npz", v=b.v, f=b.f, uv=up.reshape(-1, 2), w=np.array(weights), role=b.role)
        print(lod, len(b.f), "triangles", f"{done[0].mean():.2f} of the map used", [path.with_suffix(s).stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")


if __name__ == "__main__":
    main()
