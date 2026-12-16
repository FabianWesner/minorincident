"""Healthy canopy monkey with a short, continuously swept tail."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from canopy import canopy

canopy(__file__, infected=False)
