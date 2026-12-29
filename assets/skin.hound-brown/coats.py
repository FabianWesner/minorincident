"""The hounds' three coats on one scan: the brown one's map cleaned, and dyed for the black and the cream one.
Run before the build.py of skin.hound-brown, skin.hound-black and skin.hound-cream:

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.hound-brown/coats.py
"""

from pathlib import Path
import sys

import numpy as np
import trimesh
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from scan_coat import ARCHIVE, load, raster, smooth  # noqa: E402

MATCHED = "downstream/fal-trellis-2/matched"
# Colour of the back and ears, and of the breast, belly, feet and tufts.
COATS = {
    "scan": None,
    "scan-black": ([0.150, 0.130, 0.135], [0.66, 0.47, 0.30]),
    "scan-cream": ([0.88, 0.76, 0.59], [0.96, 0.90, 0.80]),
}


def nearest(texture, missing):
    return texture[tuple(distance_transform_edt(missing, return_distances=False, return_indices=True))]


def clean(texture, hit, p):
    """Rays that missed the scan left black scraps between the hind legs and on the tip of the tail."""
    x, y, z = np.moveaxis(p, -1, 0)
    bright = texture.max(2)
    belly = (x > -0.50) & (x < 0.10) & (y > 0.22) & (y < 0.62) & (bright < 0.42)
    tail = (x < -0.48) & (y > 0.40) & (bright < 0.48)
    # A little wider than the scraps: their edges are smeared.
    scraps = hit & (belly | tail)
    wide = (distance_transform_edt(~scraps) < 3) if scraps.any() else scraps
    return nearest(texture, wide | ~hit)


def dyed(texture, p, full, pale):
    """Eyes, nose, mouth, claws, collar and tags keep their colours."""
    x, y, z = np.moveaxis(p, -1, 0)
    red, green, blue = np.moveaxis(texture, -1, 0)
    light = texture @ [0.3, 0.6, 0.1]
    colour = (red - blue) / np.maximum(red, 0.05)
    hue = green / np.maximum(red, 0.05)
    fur = smooth(0.40, 0.50, hue) * smooth(0.10, 0.20, colour) * smooth(0.20, 0.34, light)
    # Away from face and claws even the dark clefts between the tufts are fur; only the collar is redder.
    body = (y > 0.09) & ((x < 0.52) | (y < 0.60) | (abs(z) > 0.125))
    fur = np.where(body, smooth(0.24, 0.32, hue) * smooth(0.10, 0.20, colour), fur)
    tags = (x > 0.50) & (y > 0.40) & (y < 0.60) & (abs(z) < 0.2) & (colour > 0.62) & (green > 0.62 * red)
    fur = fur * ~tags
    # How much of the full colour: smooth over the tufts, so that no line of the brown coat is left behind.
    rich = gaussian_filter(smooth(0.42, 0.64, colour) * fur, 2) / np.maximum(gaussian_filter(fur, 2), 1e-3)
    own = np.array(pale) + rich[..., None] * (np.array(full) - np.array(pale))
    usual = 0.76 + rich * (0.52 - 0.76)
    own = own * np.clip(light / usual, 0.45, 1.35)[..., None] ** 0.8
    return texture + fur[..., None] * (own.clip(0, 1) - texture)


def main():
    source = ARCHIVE / "astra-live-hound"
    for name in ("near", "lod1", "lod2"):
        path = source / "from-left" / MATCHED / f"{name}.glb"
        mesh = trimesh.load(path, force="mesh", process=False)
        points, faces, uv, texture = load(path)
        side = len(texture)
        face, bary = raster((uv * [1, -1] + [0, 1]) * side, side)
        hit = face >= 0
        where = np.zeros((side, side, 3))
        where[hit] = (points[faces[face[hit]]] * bary[hit][..., None]).sum(1)
        base = clean(texture, hit, where)
        for folder, dye in COATS.items():
            image = nearest(dyed(base, where, *dye), ~hit) if dye else base
            image = Image.fromarray(np.rint(image * 255).astype(np.uint8))
            mesh.visual.material.baseColorTexture = image
            out = source / folder / MATCHED
            out.mkdir(parents=True, exist_ok=True)
            mesh.export(out / f"{name}.glb")


if __name__ == "__main__":
    main()
