"""Scene Lab courier candidate."""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from courier_preview import preview

preview(
    __file__, False, spine=.041, neck=.756,
    arm=((.702,.112),(.602,.195),(.515,.243)),
    leg=((.454,.061),(.257,.078),(.081,.10)),
    sleeve=((.42,.163),(.54,.145),(.63,.122),(.72,.107)),
)
