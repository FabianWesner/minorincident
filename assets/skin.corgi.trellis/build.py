"""Saddlebag corgi, on the companion skeleton. Run scan.py first: it reduces and paints the scan."""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/blender/figures"))
from reconstruction import reconstructed


# Fit the withers just above the 31 cm knee. Scale the completed donor
# geometry, bones and pack together, keeping the transfer in donor units.
COMPANION_SCALE = 0.6


def pant(f, lod):
    # The existing tongue controller scales about its own socket.
    # The scanned muzzle ends before the original hinge. Move both
    # sockets onto the muzzle, keeping the jaw under the cheek.
    f.bones[f.names.index("jaw")]["point"] = [0.427, 0.514, 0]
    f.bones[f.names.index("tongue")]["point"] = [0.577, 0.521, 0]
    start = len(f.faces)
    f.oval("tongue", "f55267", (0.600, 0.468, 0), (0.026, 0.060, 0.043),
           sides=10 if not lod else 5, rotation=(0, 0, 0.49))
    f.corner_uv.extend([(0.5, 0.008)] * (3 * (len(f.faces) - start)))
    f.verts = [[v * COMPANION_SCALE for v in point] for point in f.verts]
    for bone in f.bones:
        bone["point"] = [v * COMPANION_SCALE for v in bone["point"]]


reconstructed(
    __file__,
    detail=pant,
    source="live-corgi",
    input_folder="scan",
    triangles=6000,
    height=0.98,
    spine=0,
    stance=(-0.30, 0.29),
    skull=(0.33, 0.64),
    mane=0.24,
    tail_root=-0.414,
    eyes=[],
    lift_ears=False,
    tongue=(0.88, 0.40, 0.42),
    atlas_size=1536,
)
