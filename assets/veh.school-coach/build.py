from sslib.street_frontages import run
from sslib.heavy_transport import fleet

# Source seat and exit points in game coordinates.
MOUNTS = {'driverSeat': [1.1917, 1.54, 0.6233], 'steeringWheel': [1.6042, 1.9433, 0.6233], 'passengerSeat0L': [-3.2542, 1.485, 0.7058], 'passengerSeat0R': [-3.2542, 1.485, -0.7058], 'passengerSeat1L': [-2.2458, 1.485, 0.7058], 'passengerSeat1R': [-2.2458, 1.485, -0.7058], 'passengerSeat2L': [-1.2375, 1.485, 0.7058], 'passengerSeat2R': [-1.2375, 1.485, -0.7058], 'passengerSeat3L': [-0.2292, 1.485, 0.7058], 'passengerSeat3R': [-0.2292, 1.485, -0.7058], 'exitL': [1.375, 0.3667, -1.5125], 'exitR': [1.375, 0.3667, 1.5125]}

run('veh.school-coach', __file__, recipe=lambda scene: fleet(scene, MOUNTS))
