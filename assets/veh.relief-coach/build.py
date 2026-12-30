from sslib import export
from sslib.street_frontages import run
from sslib.heavy_transport import fleet, tint_door_leaves

# Source seat and exit points in game coordinates.
MOUNTS = {'driverSeat': [3.5, 1.66, 0.62], 'steeringWheel': [3.86, 1.72, 0.62], 'exitL': [3.3, 0.2, 1.8], 'exitR': [3.6, 0.2, -1.8], 'seat_1': [-3.6358, 1.64, -0.48], 'seat_2': [-3.6358, 1.64, 0.48], 'seat_3': [-2.4075, 1.64, -0.48], 'seat_4': [-2.4075, 1.64, 0.48], 'seat_5': [-1.1792, 1.64, -0.48], 'seat_6': [-1.1792, 1.64, 0.48], 'seat_7': [0.0492, 1.64, -0.48], 'seat_8': [0.0492, 1.64, 0.48], 'seat_9': [1.2775, 1.64, -0.48], 'seat_10': [1.2775, 1.64, 0.48], 'seat_11': [2.5058, 1.64, -0.48], 'seat_12': [2.5058, 1.64, 0.48]}

_export_glb = export.glb


def _glb_with_door_tint(root, path):
    tint_door_leaves(root)
    return _export_glb(root, path)


export.glb = _glb_with_door_tint
run('veh.relief-coach', __file__, recipe=lambda scene: fleet(scene, MOUNTS))
