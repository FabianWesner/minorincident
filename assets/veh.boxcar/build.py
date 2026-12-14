from sslib.street_frontages import run
from sslib.heavy_transport import fleet

# Source seat and exit points in game coordinates.
MOUNTS = {'driverSeat': [8.216, 2.1, -0.65], 'exitL': [8.366, 0, -2.1], 'exitR': [8.366, 0, 2.1]}

run('veh.boxcar', __file__, recipe=lambda scene: fleet(scene, MOUNTS))
