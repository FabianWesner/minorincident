from sslib.street_frontages import run
from sslib.heavy_transport import fleet

# Source seat and exit points in game coordinates.
MOUNTS = {'driverSeat': [5.12, 1.71, 0.46], 'exitL': [5.1, 0, 1.7], 'exitR': [5.1, 0, -1.7]}

run('veh.articulated', __file__, recipe=lambda scene: fleet(scene, MOUNTS))
