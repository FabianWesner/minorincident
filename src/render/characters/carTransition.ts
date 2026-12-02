import { viewConfigOf } from '../../presentation/levelPresentation';
import { vehicleBoardingTicks } from '../../data/vehicles';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { SurvivorState } from '../../data/survivor';
import { lerp } from '../../core/maths';

export const carTransitionTicks = vehicleBoardingTicks;
const ease = (t: number) => {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
};
/** The door opens before the courier crosses the sill, then shuts after boarding/landing. */
export function carDoorWeight(elapsed: number): number {
  return ease(elapsed / 12) * (1 - ease((elapsed - 42) / 18));
}
/** Presentation only: the real player collider/control changes at the original interaction tick. */
export function carTransitionPose(world: SimWorld, alpha: number) {
  const transition = world.systems.vehicles?.transition;
  if (!transition) return null;
  const elapsed = Math.max(0, world.tick + alpha - 1 - transition.tick);
  const car = world.systems.vehicles!.cars.get(transition.carId),
    player = world.entities.get(1);
  const storyWalk = viewConfigOf(world).actors.walkToStoryVehicle && transition.kind === 'enter';
  if (!car || !player?.survivor || player.health.current <= 0 || elapsed >= carTransitionTicks + (storyWalk ? 60 : 0)) return null;
  const def = car.physics.def,
    entering = transition.kind === 'enter';
  const p = car.entity.transform,
    side = transition.side;
  const c = Math.cos(p.yaw),
    s = Math.sin(p.yaw);
  // The station interaction is behind the engine on the far side. Walk
  // around its rear before entering the camera-facing cab door.
  const rearX = p.x - c * (def.length / 2 + 0.8),
    rearZ = p.z + s * (def.length / 2 + 0.8);
  const rearFromX = rearX - s * (def.width / 2 + 0.7),
    rearFromZ = rearZ - c * (def.width / 2 + 0.7);
  const rearToX = rearX + s * (def.width / 2 + 0.7),
    rearToZ = rearZ + c * (def.width / 2 + 0.7);
  if (storyWalk && elapsed < 60) {
    const first = elapsed < 20,
      u = ease(first ? elapsed / 20 : (elapsed - 20) / 40);
    return {
      visible: true,
      x: lerp(first ? transition.from.x : rearFromX, first ? rearFromX : rearToX, u),
      y: 0,
      z: lerp(first ? transition.from.z : rearFromZ, first ? rearFromZ : rearToZ, u),
      yaw: p.yaw + Math.PI / 2,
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
  const actionElapsed = storyWalk ? elapsed - 60 : elapsed;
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
  const from = storyWalk ? { x: rearToX, z: rearToZ } : transition.from;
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
