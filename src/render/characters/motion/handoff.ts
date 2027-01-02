import { MathUtils, Matrix4, Vector2 } from 'three';
import { ease } from './pose';
import { exchangeOffset } from './routines';

type Place = { x: number; z: number };
export type DeliveryLook = Place & { tick: number; height: number; weight: number; releaseTicks?: number };

/** Read the story clock on either side of the change of owner. The dog
 * checks back with the courier once before the technician goes inside. */
export function deliveryLook(
  story: { clip: string; start: number; prop?: string | null }, now: number, until: number | undefined,
  courier: Place, step: Place | undefined, tech: Place,
): DeliveryLook | undefined {
  if (story.clip !== 'npc-sign') return;
  const tick = now - story.start - (story.prop ? 0 : exchangeOffset('npc-sign', true));
  const check = ease(155, 184, tick) * ease(241, 212, tick);
  const reach = 0.21 + 0.61 * ease(-21, 33, tick) - 0.78 * check;
  const x = courier.x + (step?.x ?? 0);
  const z = courier.z + (step?.z ?? 0);
  return {
    tick,
    x: x + (tech.x - x) * reach,
    z: z + (tech.z - z) * reach,
    height: 1.16 + 0.39 * check,
    weight: ease(-27, 8, tick) * (until == null ? 1 : ease(0, 27, until - now)),
  };
}

/** The route planner may have to end the walk at the last clear tile
 * before the door. Give the courier room for the authored arm span.
 * Her locomotion samples world travel, so the step also moves her feet.
 * The technician can start leaving before the end of the shot. */
export function deliveryStep(player: { x: number; z: number }, hx: number, hz: number, elapsed: number, leaving?: number) {
  const x = player.x - hx,
    z = player.z - hz;
  const distance = Math.hypot(x, z);
  if (distance >= 1.399) return;
  // Step out onto the pavement, even if the player walked up the
  // side of the ramp or stopped immediately in front of the doors.
  const angle = MathUtils.clamp(Math.atan2(x, Math.max(z, 1.06)), -0.58, 0.58);
  const weight = ease(9, 44, elapsed) * (leaving == null ? 1 : ease(24, 0, leaving));
  return {
    x: (1.4 * Math.sin(angle) - x) * weight,
    z: (1.4 * Math.cos(angle) - z) * weight,
    weight,
  };
}

/** On the shop's step the clerk may only come as far as its edge, out of arm's reach.
 * Then she goes the rest of the way to the parcel. `arrives`: the tick at which the clerk is there. */
export function pickupStep(player: { x: number; z: number }, meet: { x: number; z: number }, elapsed: number, arrives: number) {
  const x = meet.x - player.x,
    z = meet.z - player.z,
    distance = Math.hypot(x, z);
  if (distance < 1.2) return;
  const weight = ease(arrives - 62, arrives - 8, elapsed),
    k = ((distance - 1.05) / distance) * weight;
  return { x: x * k, z: z * k, weight };
}

type Step = ReturnType<typeof deliveryStep>;

/** Reading the line can unlock input before the technician takes his
 * first step. Remember only the last displayed offset and look. All
 * subsequent movement and facing still come from the live player. */
export class DeliveryExit {
  private last?: { tick: number; actor: number; step: Step; look?: DeliveryLook };

  hold(tick: number, actor: number, step: Step, look?: DeliveryLook) {
    this.last = { tick, actor, step, look };
  }

  sample(tick: number, actor?: number) {
    const last = this.last;
    if (!last) return;
    const elapsed = tick - last.tick;
    if (elapsed < 0 || elapsed > 32 || actor !== last.actor) {
      this.last = undefined;
      return;
    }
    const { step, look } = last;
    const weight = ease(32, 3, elapsed);
    const glance = ease(22, 0, elapsed);
    return {
      step: step && { x: step.x * weight, z: step.z * weight, weight: step.weight * weight },
      look: look && look.weight * glance > 0.008 ? { ...look, weight: look.weight * glance, releaseTicks: elapsed } : undefined,
    };
  }
}

/** The exchange was posed with the receiver on the landing, 21 cm
 * above the courier. On the flat, straighten his back and lift each
 * elbow from the shoulder. Keep the hands, sockets and expression on
 * their parent bones and leave the signature and withdrawal untouched. */
export function receiveAtHeight(pose: Float32Array, parts: readonly string[], elevation: number, phase: number, grip = 0) {
  const weight = ease(0.188, 0.42, phase) * ease(0.902, 0.58, phase);
  if (!weight) return;
  // Work in the actor's sagittal plane. The torso and the two arms
  // form a triangle with the handle. Measure both segments after foot
  // planting, since the stance depth and shoulder span vary with LOD.
  const point = (name: string) => new Vector2().fromArray(pose, parts.indexOf(name) * 16 + 12);
  const waist = point('torso');
  const shoulder = point('armL').lerp(point('armR'), 0.5);
  const arms = point('handL').lerp(point('handR'), 0.5).sub(shoulder);
  const back = shoulder.sub(waist);
  const goal = new Vector2(0.763, 0.962 - elevation).sub(waist);
  const a = back.length(),
    b = arms.length(),
    d = goal.length();
  if (Math.min(a, b, d) < 0.001) return;
  const corner = (p: number, q: number) => Math.acos(MathUtils.clamp((p * p + d * d - q * q) / (2 * p * d), -1, 1));
  // When both wrists already track the carton, straighten the receiving lean.
  // Reaching for the original handle as well would put his face between his gloves.
  const reach = MathUtils.clamp(Math.atan2(back.cross(goal), back.dot(goal)) + corner(a, b), -0.32, 0.32);
  const tilt = MathUtils.lerp(reach, 0.42, grip);
  const lift = MathUtils.clamp(Math.atan2(arms.cross(goal), arms.dot(goal)) - corner(b, a) - tilt, -0.63, 0.63);
  const turn = (name: string, angle: number) => {
    const pivot = point(name);
    const delta = pivot.clone().sub(pivot.rotateAround(new Vector2(), angle * weight));
    return new Matrix4().makeRotationZ(angle * weight).setPosition(delta.x, delta.y, 0);
  };
  const part = new Matrix4();
  const spine = turn('torso', tilt);
  const left = turn('armL', lift).premultiply(spine);
  const right = turn('armR', lift).premultiply(spine);
  for (let i = 0; i < parts.length; i++) {
    const name = parts[i];
    if (/^(root|hip|leg|shin|foot)/.test(name)) continue;
    const change = name.endsWith('L') ? left : name.endsWith('R') ? right : spine;
    part
      .fromArray(pose, i * 16)
      .premultiply(change)
      .toArray(pose, i * 16);
  }
}
