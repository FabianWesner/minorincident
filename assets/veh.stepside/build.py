from sslib.street_frontages import run
from sslib.motor_pool import parked

# Source seat and exit points in game coordinates.
MOUNTS = {'driverSeat': [-0.0205, 0.9215, -0.3203], 'exitL': [0.075, 0.005, -1.0534], 'exitR': [0.075, 0.005, 1.0534]}

run('veh.stepside', __file__, recipe=lambda scene: parked(scene, MOUNTS))
