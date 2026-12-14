from sslib.street_frontages import run
from sslib.motor_pool import parked

# Source seat and exit points in game coordinates.
MOUNTS = {'driverSeat': [0.209, 0.7604, 0.3376], 'exitL': [0.3181, 0, 1.1384], 'exitR': [0.3181, 0, -1.1384]}

run('veh.cross-country', __file__, recipe=lambda scene: parked(scene, MOUNTS))
