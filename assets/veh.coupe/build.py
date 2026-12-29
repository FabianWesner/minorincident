from sslib.street_frontages import run
from sslib.motor_pool import parked

# Source seat and exit points in game coordinates.
MOUNTS = {'driverSeat': [0.2, 0.87, 0.4], 'exitL': [0.35, 0, 1.35], 'exitR': [0.35, 0, -1.35]}

run('veh.coupe', __file__, recipe=lambda scene: parked(scene, MOUNTS))
