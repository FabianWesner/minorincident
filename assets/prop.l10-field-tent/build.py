"""Rebuild prop.l10-field-tent and both authored distance tiers."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender"))
from sslib.quarantine import tent, deliver

deliver(__file__, tent)
