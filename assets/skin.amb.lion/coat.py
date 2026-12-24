"""The zoo lion's map without the black scraps under his mane, where rays missed the scan. Run before build.py:

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.amb.lion/coat.py
"""

from pathlib import Path
import sys

import numpy as np
import trimesh
from PIL import Image
from scipy.ndimage import distance_transform_edt

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from scan_coat import ARCHIVE, load, raster  # noqa: E402

MATCHED = "downstream/fal-trellis-2/matched"


def main():
    source = ARCHIVE / "astra-live-lion"
    out = source / "scan" / MATCHED
    out.mkdir(parents=True, exist_ok=True)
    for lod in range(3):
        path = source / "from-left" / MATCHED / f"lod{lod}.glb"
        mesh = trimesh.load(path, force="mesh", process=False)
        points, faces, uv, texture = load(path)
        side = len(texture)
        face, bary = raster((uv * [1, -1] + [0, 1]) * side, side)
        hit = face >= 0
        where = np.zeros((side, side, 3))
        where[hit] = (points[faces[face[hit]]] * bary[hit][..., None]).sum(1)
        x, y, _ = np.moveaxis(where, -1, 0)
        scraps = hit & (texture.max(2) < 0.24) & (y > 0.30) & (x < 0.50)
        print(lod, scraps.sum(), "black texels filled")
        missing = (distance_transform_edt(~scraps) < 3) if scraps.any() else scraps
        texture = texture[tuple(distance_transform_edt(missing | ~hit, return_distances=False, return_indices=True))]
        mesh.visual.material.baseColorTexture = Image.fromarray(np.rint(texture * 255).astype(np.uint8))
        mesh.export(out / f"lod{lod}.glb")


if __name__ == "__main__":
    main()
