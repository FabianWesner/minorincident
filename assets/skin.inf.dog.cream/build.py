"""Infected dog (cream coat) on the shared hound sculpt (tools/blender/figures/hound/run.sh)."""

from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools/blender/figures"))
from atelier import CACHE, Figure, export
from hound_body import fit

folder = Path(__file__).resolve().parent
name = folder.name.removeprefix("skin.")
export(__file__, lambda f: fit(f, 0))
for lod in (1, 2):
    body = Figure(CACHE / f"{name}.lod0.json")
    fit(body, lod)
    body.export(folder / f"model.lod{lod}.glb")
