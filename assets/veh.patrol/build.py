from sslib.street_frontages import run
from sslib.motor_pool import parked

# Source seat and exit points in game coordinates.
MOUNTS = {'driverSeat': [-0.02, 1.1, 0.38], 'exitL': [0.38, 0, 1.5], 'exitR': [0.38, 0, -1.5]}

run('veh.patrol', __file__, recipe=lambda scene: parked(scene, MOUNTS))
