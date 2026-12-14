from sslib.street_frontages import run
from sslib.motor_pool import parked

# Source seat and exit points in game coordinates.
MOUNTS = {'driverSeat': [0.0461, 0.8582, -0.3487], 'exitL': [0.1382, 0.0049, -1.0627], 'exitR': [0.1382, 0.0049, 1.0627]}

run('veh.saloon', __file__, recipe=lambda scene: parked(scene, MOUNTS))
