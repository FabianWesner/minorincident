"""Rest-space portrait regions in the existing opaque WebP alpha channel."""

import numpy as np

FIXED = {
    "depot-clerk", "helicopter-pilot", "lab-tech-a", "lab-tech-b", "lab-guard",
    "brother",
    "inf.alpha-hoodie",
    "dale.aftermath",
    "marcus.aftermath",
    "mia.aftermath",
    "rosa.aftermath",
    "sam.aftermath",
    "mr-okafor.aftermath",
    "mrs-alvarez",
}
ANIMALS = {
    "dog",
    "elephant",
    "flamingo",
    "gorilla",
    "lion",
    "lioness",
    "monkey",
    "zebra",
}


def native_person(name):
    return name.startswith("skin.inf.") and name.split(".")[2] not in ANIMALS


def shield(mask, xyz):
    # The original 23 remains in RGB. Two alternate stencils share the
    # plaque, with a fourth code for white thread common to both numbers.
    x, y, z = xyz
    plaque = (x > 0.05) & (abs(z) < 0.047) & (abs(y - 0.939) < 0.037)
    from insignia import GLYPHS

    glyphs = {
        **GLYPHS,
        "1": (4, 12, 4, 4, 4, 4, 14),
        "7": (31, 1, 2, 4, 8, 8, 8),
        "4": (2, 6, 10, 18, 31, 2, 2),
    }
    col = np.floor((0.037 - z) * 11 / 0.074).astype(int)
    row = np.floor((0.969 - y) * 7 / 0.06).astype(int)
    inside = plaque & (col >= 0) & (col < 11) & (row >= 0) & (row < 7) & (col != 5)
    mask[plaque] = 182
    for word, bit in [("17", 16), ("41", 32)]:
        lines = np.array([glyphs[c] for c in word])
        ink = lines[col[inside] // 6, row[inside]] >> (4 - col[inside] % 6)
        mask[inside] += ((ink & 1) * bit).astype("uint8")


# Exact byte labels shared with portrait.ts, below the firefighter and iris bands.
OUTFIT_HAIR, TOP, LIGHT_TOP, TROUSERS, CAP = 39, 50, 60, 100, 110


def wardrobe(mask, rgb, xyz, config, blood):
    """Match the fitted outfit in rest space across calm, panic and turned panels."""
    x, y, z = xyz
    r, g, b = rgb.astype(np.float32).transpose(2, 0, 1)
    source = config["source"]
    dress = source == "live-civilian-woman-a"
    hoodie = source == "live-civilian-man-b"
    blouse = source == "live-civilian-woman-b"
    chin, brow = config["face_band"]
    # Preserve the cuffs, hands, shoes, collar and blood over the garment.
    arm = abs(z) > 0.135
    sleeve = arm & (y > (0.54 if hoodie else 0.575))
    cloth = (~arm | sleeve) & (y < chin - 0.018) & ~blood
    waist = 0.44 if blouse else 0.405
    top = cloth & ((y > waist) | sleeve)
    if dress:
        top |= cloth & (y > 0.25) & (r > g * 1.18)
    if hoodie:
        top |= cloth & (y > 0.34) & (r > b * 1.4)
    trousers = cloth & ~top & (y > 0.135)
    if dress:
        trousers &= b > r
    mask[trousers] = TROUSERS
    mask[top] = LIGHT_TOP if blouse or hoodie else TOP
    # Long locks fall onto the shoulders. Keep them separate from pale knit.
    if blouse:
        mask[(y > 0.6) & (y < chin) & (r > b * 1.15) & (g < 95) & ~blood] = 38
    mask[mask == 38] = OUTFIT_HAIR
    if hoodie or source.endswith(("-elderly", "-kid")):
        cap = (y > brow) | ((y > chin) & (b > r * 1.15) & (x < 0.055))
        mask[cap & ~blood] = CAP


def regions(name, rgb, xyz, config, turned=False):
    x, y, z = xyz
    mask = np.full(y.shape, 128, dtype="uint8")
    if name[5:] in FIXED:
        return mask
    native = native_person(name)
    chin, brow = config.get("face_band", (config["neck"], 0.891))
    r, g, b = rgb.astype(np.float32).transpose(2, 0, 1)
    light = (r + g + b) / 3
    blood = (r > g * 1.65) & (g < 91) & (turned or native)
    head = y > chin
    face = head & (y < brow) & (x > 0.025) & (abs(z) < 0.097)
    hands = (abs(z) > 0.14) & (y > 0.25) & (y < 0.66)
    if native or turned:
        hands &= (y < 0.56) | ((light > 90) & (abs(r - b) < 52))
    flesh = (face | hands) & (light > 65) & (light < 235) & ~blood
    if not (turned or native):
        flesh &= (r > g * 1.06) & (g > b * 1.02)
    # Keep badges, hats, dark eye sockets and highlights out of the hair.
    hat = name.endswith(
        (
            "police-officer",
            "firefighter-alive",
            "guard",
            "elderly",
            "pilot",
            "man-b",
            "man-b.aftermath",
            "kid",
            "baseball-cap",
            "firefighter",
            "riot-cop",
            "construction-worker",
            "delivery-driver",
            "butcher",
            "armored-football",
            "hazmat",
            "alpha-fire",
            "alpha-hoodie",
        )
    )
    crown = head & ~face & (light > 15) & ~blood
    hair = crown & (light < 190) & (r >= b * 0.85)
    if hat:
        hair &= (y < brow) & (abs(z) > 0.057)
    trim = ((y > 0.57) & (y < 0.705) & (abs(z) < 0.15) & (x > 0.01)) | (
        head & (y > brow) & hat
    )
    mask[trim & ~blood & (light > 34) & (light < 225)] = 162
    mask[hair] = 38
    # The hard hat and the low brim of the baseball cap overlap the
    # generic forehead band. Preserve the worker's painted sockets too.
    if name == "skin.inf.construction-worker":
        mask[head] = 128
        flesh &= ~head
    if name == "skin.inf.skater":
        mask[y > 0.875] = 128
        flesh &= y <= 0.875
    mask[flesh] = 82
    if name == "skin.firefighter-alive" and not turned:
        # An authored surface: the badge trim tinted its helmet and harness, and
        # the hand window dyed the glove patches as skin. Only the face takes a tone.
        mask[(mask == 162) | ((mask == 82) & ~face)] = 128
        # The chin hangs below the eye-and-mouth band. b/g keeps the ochre collar out.
        chin_skin = (y > chin - 0.04) & (y <= chin) & (x > 0.02) & (abs(z) < 0.085)
        mask[chin_skin & (light > 65) & (r > g * 1.06) & (b > g * 0.6)] = 82
    if not (native or turned):
        h = (y - chin) / (brow - chin)
        for side in (-1, 1):
            for dz, dh in [(0.036, 0.4), (0.048, 0.36), (0.056, 0.43)]:
                spot = ((z - side * dz) / 0.004) ** 2 + ((h - dh) / 0.032) ** 2 < 1
                mask[spot & face & (x > 0.048)] = 12
    if name.startswith(("skin.civilian-", "skin.shelter-survivor.")):
        wardrobe(mask, rgb, xyz, config, blood)
    return mask
