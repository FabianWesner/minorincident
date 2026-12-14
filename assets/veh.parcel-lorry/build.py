from sslib.street_frontages import run
from sslib.heavy_transport import fleet

# Source seat and exit points in game coordinates.
MOUNTS = {'driverSeat': [1.98, 1.64, 0.48], 'exitL': [2, 0, 1.52], 'exitR': [2, 0, -1.52]}

run('veh.parcel-lorry', __file__, recipe=lambda scene: fleet(scene, MOUNTS))
