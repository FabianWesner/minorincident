"""Half and quarter maps of the crawler: albedo-low.py keeps a sibling that has the right size, even of an older figure."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/assets"))
import importlib  # noqa: E402

albedo = importlib.import_module("albedo-low")
for lod in range(3):
    source = f"{albedo.ROOT}/public/assets/models/skinned/skin.inf.crawler.lod{lod}.webp"
    for suffix, factor in albedo.TIERS.items():
        albedo.downscale(source, albedo.low_path(source, suffix), factor)
