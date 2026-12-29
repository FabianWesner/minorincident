"""One size per object type in every campaign district (src/content/districts/canonicalScale.json)."""
import json
from pathlib import Path

_DATA = json.loads((Path(__file__).resolve().parents[3] / 'src/content/districts/canonicalScale.json').read_text())
SCALES = _DATA['scales']
DISTRICTS = set(_DATA['generatorDistricts'])


def canon(district, asset, scale):
    """The canonical uniform scale of `asset` in a campaign district, else `scale` unchanged (same type: number or tuple)."""
    k = SCALES.get(asset)
    if k is None or district not in DISTRICTS:
        return scale
    return k if isinstance(scale, (int, float)) else (k, k, k)
