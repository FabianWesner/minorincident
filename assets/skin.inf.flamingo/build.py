"""Infected flamingo: torn half-open wings and burning eyes on the shared bird."""

from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools/blender/figures"))
from atelier import CACHE, Figure, export
from flamingo import fit

folder = Path(__file__).resolve().parent
export(__file__, lambda f: fit(f, 0, healthy=False))
for lod in (1, 2):
    body = Figure(CACHE / "inf.flamingo.lod0.json")
    fit(body, lod, healthy=False)
    body.export(folder / f"model.lod{lod}.glb")
