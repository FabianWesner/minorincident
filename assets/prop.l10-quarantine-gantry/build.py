"""Rebuild prop.l10-quarantine-gantry and both authored distance tiers."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender"))
from sslib.quarantine import board, deliver

deliver(__file__, board)
