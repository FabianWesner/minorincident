/** Owns physical vehicle steering, recent motion and route recovery between level transitions. */
import type { Eyes } from './eyes';
import type { NavigationPolicy } from './navigation-policy';
import { VehicleRecovery, VehicleRouteRecovery } from './driving';
export function createVehicleDriver(
  navigationPolicies: (level: string | null) => NavigationPolicy,
  keysDown: Set<string>,
  press: (keys: string[]) => Promise<void>,
  log: (entry: object) => void,
  /** Bikes: the steer sign is fixed (D turns toward a goal on the positive side) and the heading is `driving.yaw` = atan2(z, x).
   * Learning the sign from motion flipped it every 1.5 s on the motorbike (its steering ramps in), and the bike weaved. */
  bike = false,
) {
  /** Vehicle WASD is local (W throttle, A/D steer). Heading comes from the car's own motion; which of A/D turns which way is
   * learned from what the car does (a turn that makes the error grow flips the sign). */
  const drive = async (e: Eyes, goal: { x: number; z: number }) => {
    if (
      await navigationPolicies(e.level).act({
        phase: 'drive',
        eyes: e,
        goal,
        services: { vehicleRecovery, vehicleRouteRecovery, log, press },
      })
    )
      return;
    const recovery = vehicleRecovery.keys(e.driving!, Date.now());
    if (recovery) {
      trail.length = 0;
      lastErr = null;
      if (!keysDown.has('KeyS')) log({ vehicleReverse: e.tick, keys: recovery, at: e.driving });
      await press(recovery);
      return;
    }
    const car = e.driving!;
    trail.push({ x: car.x, z: car.z, t: Date.now() });
    while (trail.length > 2 && Date.now() - trail[0].t > 1200) trail.shift();
    const a = trail[0],
      moving = Math.hypot(car.x - a.x, car.z - a.z) > 0.8,
      hx = bike ? Math.cos(car.yaw) : car.x - a.x,
      hz = bike ? Math.sin(car.yaw) : car.z - a.z;
    const gx = goal.x - car.x,
      gz = goal.z - car.z;
    if (!moving) {
      await press(['KeyW']);
      return;
    }
    const err = Math.atan2(hx * gz - hz * gx, hx * gx + hz * gz);
    if (
      !bike &&
      lastErr !== null &&
      Math.abs(err) > Math.abs(lastErr) + 0.05 &&
      Math.abs(err) > 0.3 &&
      Date.now() - steerFlip > 1500 &&
      steering
    ) {
      steerSign = -steerSign;
      steerFlip = Date.now();
      log({ steerSign, err: +err.toFixed(2) });
    }
    lastErr = err;
    const keys = ['KeyW'];
    steering = Math.abs(err) > 0.12;
    if (steering) keys.push(err > 0 === steerSign > 0 ? 'KeyD' : 'KeyA');
    await press(keys);
  };
  const trail: { x: number; z: number; t: number }[] = [];
  let steerSign = 1,
    steerFlip = 0,
    lastErr: number | null = null,
    steering = false;
  let vehicleRecovery = new VehicleRecovery(),
    vehicleRouteRecovery = new VehicleRouteRecovery();

  return {
    drive,
    reset() {
      trail.length = 0;
      lastErr = null;
      steering = false;
      vehicleRecovery = new VehicleRecovery();
      vehicleRouteRecovery = new VehicleRouteRecovery();
    },
  };
}
