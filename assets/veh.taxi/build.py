from sslib.street_frontages import run
from sslib.motor_pool import parked

# Source seat and exit points in game coordinates.
MOUNTS = {'driverSeat': [-0.0118, 0.982, 0.42], 'exitL': [0.3282, 0.002, 1.28], 'exitR': [0.3282, 0.002, -1.28]}

run('veh.taxi', __file__, recipe=lambda scene: parked(scene, MOUNTS))
