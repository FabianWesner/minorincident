"""Rebuild prop.l10-hazmat-scarecrow and both authored distance tiers."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender"))
from sslib.quarantine import warning, deliver

deliver(__file__, warning)
