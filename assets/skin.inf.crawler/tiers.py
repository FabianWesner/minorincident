"""Half and quarter maps of the crawler: albedo-low.py keeps a sibling that has the right size, even of an older figure."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/assets"))
import importlib  # noqa: E402

albedo = importlib.import_module("albedo-low")
from PIL import Image  # noqa: E402

LIMIT = 150 * 1024
# He is fought at the player's feet: at the closest zoom 768 texels were fewer than the screen's pixels on his cloth (209 to 343 in a metre).
NEAR = 1024
for lod in range(3):
    source = f"{albedo.ROOT}/public/assets/models/skinned/skin.inf.crawler.lod{lod}.webp"
    for suffix, factor in albedo.TIERS.items():
        albedo.HIGH_SQUARE = NEAR
        albedo.downscale(source, albedo.low_path(source, suffix), factor)
        # The finely woven paint would cost twice what other figures' maps do.
        path, quality = Path(albedo.low_path(source, suffix)), 88
        small = Image.open(path)
        small.load()
        while path.stat().st_size > LIMIT and quality > 50:
            small.save(path, "WEBP", quality=quality, method=6)
            quality -= 4
        print(path.name, small.size, path.stat().st_size // 1024, "KB, quality", quality + 4)
