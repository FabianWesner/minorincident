"""Rosa with rescue braces, black gloves and a tied crown."""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from residents import paramedic

paramedic(__file__)
