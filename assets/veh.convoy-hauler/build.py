from sslib.street_frontages import run
from sslib.heavy_transport import fleet

# Source seat and exit points in game coordinates.
MOUNTS = {'driverSeat': [0.4773, 1.9285, 0.48], 'exitL': [0.6973, 0.0285, 1.65], 'exitR': [0.6973, 0.0285, -1.65]}

run('veh.convoy-hauler', __file__, recipe=lambda scene: fleet(scene, MOUNTS))
