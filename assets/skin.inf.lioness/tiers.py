"""Writes the tier maps of this figure (or the one named: tiers.py amb.lioness) after `tools/assets/build.ts`; the LOD0 mid map stays within 150 KB."""

import importlib.util
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools/assets"))
spec = importlib.util.spec_from_file_location("albedo", ROOT / "tools/assets/albedo-low.py")
albedo = importlib.util.module_from_spec(spec)
spec.loader.exec_module(albedo)
figure = (sys.argv[1:] or ["inf.lioness"])[0]
for lod in range(3):
    full = str(ROOT / f"public/assets/models/skinned/skin.{figure}.lod{lod}.webp")
    for suffix, factor in albedo.TIERS.items():
        small = albedo.low_path(full, suffix)
        albedo.downscale(full, small, factor)
        quality, image = 90, Image.open(small).copy()
        while Path(small).stat().st_size > 150_000:
            quality -= 4
            image.save(small, "WEBP", quality=quality, method=6)
