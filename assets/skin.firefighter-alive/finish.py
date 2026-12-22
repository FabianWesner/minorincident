"""Pair the calm and frightened maps that paint.py drew. Run by surface_transfer.py."""

from pathlib import Path
import re

import numpy as np
from PIL import Image

MATCHED = Path.home() / "Workspace/trellis-highs/astra-live-firefighter-alive/sculpted/downstream/fal-trellis-2/matched"


def paint(surface):
    lod = re.search(r"lod(\d)", surface["atlas"]).group(1)
    wide = surface["texture"].shape[1] // 2
    calm = surface["texture"][:, :wide]
    fear = np.asarray(Image.open(MATCHED / f"lod{lod}.fear.png").convert("RGB")) / 255.0
    return dict(surface, texture=np.concatenate([calm, fear], axis=1))
