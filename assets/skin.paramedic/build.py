"""Paramedic with rolled sleeves and medical pack."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from residents import paramedic

paramedic(__file__)
