from sslib.street_frontages import run
from sslib.motor_pool import parked

# Source seat and exit points in game coordinates.
MOUNTS = {'driverSeat': [0.02, 1.14, 0.47], 'exitL': [0.03, 0, 1.47], 'exitR': [0.03, 0, -1.47]}

run('veh.expedition', __file__, recipe=lambda scene: parked(scene, MOUNTS))
