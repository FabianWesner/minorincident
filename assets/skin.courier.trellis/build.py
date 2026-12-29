"""Scene Lab courier candidate."""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from courier_preview import preview

preview(
    __file__, True, spine=.029, neck=.722,
    arm=((.682,.09),(.60,.17),(.514,.22)),
    leg=((.45,.065),(.26,.09),(.08,.11)),
    sleeve=((.42,.16),(.54,.137),(.63,.104),(.72,.092)),
)
