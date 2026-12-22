"""Pair the calm and frightened maps that paint.py drew. Run by surface_transfer.py."""

from pathlib import Path
import re

import numpy as np
from PIL import Image
from scipy.ndimage import binary_erosion, gaussian_filter

MATCHED = Path.home() / "Workspace/trellis-highs/astra-live-firefighter-alive/sculpted/downstream/fal-trellis-2/matched"


def paint(surface):
    lod = re.search(r"lod(\d)", surface["atlas"]).group(1)
    wide = surface["texture"].shape[1] // 2
    calm = surface["texture"][:, :wide]
    fear = np.asarray(Image.open(MATCHED / f"lod{lod}.fear.png").convert("RGB")) / 255.0
    # Only his face differs in fright. The rest of that half is stored a touch softer, which a mip hides.
    same = np.abs(fear - calm).max(axis=2) < 0.004
    soft = gaussian_filter(fear, (1.5, 1.5, 0))
    fear = np.where(binary_erosion(same, iterations=6)[:, :, None], soft, fear)
    return dict(surface, texture=np.concatenate([calm, fear], axis=1))
