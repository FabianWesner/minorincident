from sslib.street_frontages import run
from sslib.motor_pool import parked

# Source seat and exit points in game coordinates.
MOUNTS = {'driverSeat': [0.0025, 1.102, -0.4], 'exitL': [0.0525, 0.052, -1.42], 'exitR': [0.0525, 0.052, 1.42]}

run('veh.interceptor', __file__, recipe=lambda scene: parked(scene, MOUNTS))
