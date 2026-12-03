import { vehicleBoardingTicks } from '../../data/vehicles';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { SurvivorState } from '../../data/survivor';
import { lerp } from '../../core/maths';

export const carTransitionTicks = vehicleBoardingTicks;
/** Timed approach points before entering a vehicle. */
export type BoardingRoute = readonly { x: number; z: number; yaw: number; ticks: number }[];
const ease = (t: number) => {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
};
/** The door opens before the courier crosses the sill, then shuts after boarding/landing. */
export function carDoorWeight(elapsed: number): number {
  return ease(elapsed / 12) * (1 - ease((elapsed - 42) / 18));
}
/** Presentation only: the real player collider/control changes at the original interaction tick. */
export function carTransitionPose(world: SimWorld, alpha: number, route: BoardingRoute = []) {
  const transition = world.systems.vehicles?.transition;
  if (!transition) return null;
  const elapsed = Math.max(0, world.tick + alpha - 1 - transition.tick);
  const car = world.systems.vehicles!.cars.get(transition.carId),
    player = world.entities.get(1);
  const approach = transition.kind === 'enter' ? route : [];
  const approachTicks = approach.reduce((total, point) => total + point.ticks, 0);
  if (!car || !player?.survivor || player.health.current <= 0 || elapsed >= carTransitionTicks + approachTicks) return null;
  const def = car.physics.def,
    entering = transition.kind === 'enter';
  const p = car.entity.transform,
    side = transition.side;
  const c = Math.cos(p.yaw),
    s = Math.sin(p.yaw);
  let from: { x: number; z: number } = transition.from;
  let remaining = elapsed;
  for (const point of approach) {
    if (remaining >= point.ticks) { remaining -= point.ticks; from = point; continue; }
    const u = ease(remaining / point.ticks);
    return {
      visible: true,
      x: lerp(from.x, point.x, u),
      y: 0,
      z: lerp(from.z, point.z, u),
      yaw: point.yaw,
      pose: {
        ...player.survivor,
        scriptedClip: undefined,
        attack: undefined,
        animation: 'walk',
        animationTick: transition.tick,
        velocity: { x: 3.5, z: 0 },
      } as SurvivorState,
      crouch: 0,
    };
  }
  const actionElapsed = elapsed - approachTicks;
  // Keep the standing body outside the chassis; only cross its wall after ducking onto the step.
  const out = def.width / 2 + 0.4;
  const door = { x: p.x + c * def.doorX + s * side * out, z: p.z - s * def.doorX + c * side * out };
  const progress = ease((actionElapsed - 12) / 30);
  if (entering) {
    const cross = ease((actionElapsed - 30) / 12) * 0.55;
    door.x -= s * side * cross;
    door.z -= c * side * cross;
  }
  const current = player.transform,
    previous = world.previousPlayer ?? current;
  const target = {
    x: lerp(previous.x, current.x, alpha),
    y: lerp(previous.y, current.y, alpha) - 0.7,
    z: lerp(previous.z, current.z, alpha),
  };
  const step = def.stepHeight * Math.sin((Math.PI * progress) / 2);
  const landing = entering ? 0 : Math.sin(Math.PI * ease((elapsed - 36) / 24)) * 0.13 * Math.min(1, car.entity.vehicle!.speed / 5 + 0.25);
  return {
    visible: entering ? actionElapsed < 42 : elapsed >= 12,
    x: entering ? lerp(from.x + side * s * 0.65 * ease(actionElapsed / 12), door.x, progress) : lerp(door.x, target.x, progress),
    y: entering ? step : lerp(def.stepHeight, target.y, progress) - landing,
    z: entering ? lerp(from.z + side * c * 0.65 * ease(actionElapsed / 12), door.z, progress) : lerp(door.z, target.z, progress),
    yaw: p.yaw + side * (entering ? Math.PI / 2 : -Math.PI / 2),
    pose: {
      ...player.survivor,
      attack: undefined,
      animation: entering ? 'enter-car' : 'dismount',
      animationTick: transition.tick,
      velocity: { x: 0, z: 0 },
    } as SurvivorState,
    crouch: entering ? progress * 0.4 : (1 - progress) * 0.4 + landing,
  };
}
