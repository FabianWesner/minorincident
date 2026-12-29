from sslib.street_frontages import run
from sslib.motor_pool import parked

# Source seat and exit points in game coordinates.
MOUNTS = {'driverSeat': [-0.3155, 1.1142, 0.4], 'exitL': [0.0045, 0.0142, 1.35], 'exitR': [0.0045, 0.0142, -1.35]}

run('veh.ranch', __file__, recipe=lambda scene: parked(scene, MOUNTS))
