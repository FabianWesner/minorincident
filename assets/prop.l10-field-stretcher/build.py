"""Rebuild prop.l10-field-stretcher and both authored distance tiers."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender"))
from sslib.quarantine import stretcher, deliver

deliver(__file__, stretcher)
