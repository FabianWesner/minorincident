from sslib.street_frontages import run
from sslib.motor_pool import parked

# Source seat and exit points in game coordinates.
MOUNTS = {'driverSeat': [0.05, 0.96, 0.38], 'exitL': [0.1, 0, 1.25], 'exitR': [0.1, 0, -1.25]}

run('veh.touring', __file__, recipe=lambda scene: parked(scene, MOUNTS))
