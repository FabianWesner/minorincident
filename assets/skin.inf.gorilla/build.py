"""Infected gorilla."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from gorilla import gorilla

gorilla(__file__, "inf.gorilla")
