"""Fit the authored protective gear to the two scanned courier candidates."""

from atelier import linear
from reconstruction import reconstructed
from wardrobe import protection

SWATCHES = ("24343c", "53616b", "886043", "df9944", "d34033", "eda235", "374447")


def gear(f, lod, female):
    f.roles = [0] * len(f.verts)
    start = len(f.faces)
    if not lod:
        protection(f, female)
    else:
        # Keep each tier legible on the distant mesh within the player budget.
        sides = 6 if lod == 1 else 4
        for sign, side in ((-1, "L"), (1, "R")):
            f.oval(
                "foreArm" + side,
                "24343c",
                (0.094, 0.67, sign * 0.26),
                (0.063, 0.076, 0.067),
                1,
                sides,
            )
            f.oval(
                "shin" + side,
                "53616b",
                (0.085, 0.32, sign * 0.12),
                (0.073, 0.082, 0.09),
                1,
                sides,
            )
        f.oval("torso", "886043", (0.008, 0.62, 0), (0.17, 0.058, 0.204), 2, sides)
        f.oval("torso", "374447", (0.04, 0.80, 0), (0.15, 0.19, 0.213), 3, sides)
        f.oval("head", "24343c", (0.145, 1.10, 0), (0.072, 0.084, 0.144), 4, sides)
    # Fit the mask to the chin and clear the bulk of the padded jacket.
    for i, role in enumerate(f.roles):
        if role == 4 and f.owner[i] == f.names.index("head"):
            x, y, z = f.verts[i]
            f.verts[i] = (x + 0.012, y + (0.024 if female else 0.037), z)
        elif role == 3 and not female:
            x, y, z = f.verts[i]
            f.verts[i] = (x + 0.046 * min(1, max(0, x / 0.117)), y, z)
    palette = [linear(hexcode) for hexcode in SWATCHES]
    for tri in f.faces[start:]:
        color = f.colors[3 * tri[0] : 3 * tri[0] + 3]
        slot = min(
            range(len(palette)),
            key=lambda i: sum((a - b) ** 2 for a, b in zip(color, palette[i])),
        )
        f.corner_uv.extend([((slot + 0.5) / len(palette), 0.01)] * 3)


def preview(script, female, **measurements):
    reconstructed(
        script,
        source="live-courier" if female else "live-courier-male",
        triangles=6000,
        height=1.48,
        tilt=0.29,
        head_scale=1.18 if female else 1.24,
        eyes=[],
        swatches=SWATCHES,
        trousers=not female,
        detail=lambda f, lod: gear(f, lod, female),
        **measurements,
    )
