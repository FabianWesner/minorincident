from sslib.street_frontages import run
from sslib.heavy_transport import fleet

# Source seat and exit points in game coordinates.
MOUNTS = {'driverSeat': [0.71, 1.46, 0.46], 'exitL': [-1.3, 0, 1.8], 'exitR': [-1.3, 0, -1.8], 'muzzle': [1.62, 2.83, 0]}

run('veh.convoy-carrier', __file__, recipe=lambda scene: fleet(scene, MOUNTS))
