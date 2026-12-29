import type { FallResult } from '../../../sim/combat/fallModel';
import { ease, pulse } from '../motion/pose';
import type { JointOffsets } from './JointOffsets';

type Point = { x: number; z: number };

/** Recover the hip at contact by unwinding the reflected leg. The reported point
 * is on the wall or other figure, one body radius beyond the hips. */
export function fallPosition(fall: FallResult, tick: number, out: Point) {
  const { from, landing, started, landsAt, contact, direction, reboundM = 0 } = fall;
  let x = landing.x,
    z = landing.z;
  if (contact && contact.tick < landsAt) {
    const n = contact.normal;
    const dot = direction.x * n.x + direction.z * n.z;
    const back = reboundM * (1 - ease(contact.tick, landsAt, tick));
    x -= (direction.x - 2 * dot * n.x) * back;
    z -= (direction.z - 2 * dot * n.z) * back;
  }
  const f = ease(started, contact?.tick ?? landsAt, tick);
  out.x = from.x + (x - from.x) * f;
  out.z = from.z + (z - from.z) * f;
}
export function recoilAtContact(fall: FallResult, tick: number, out: JointOffsets) {
  if (!fall.contact) return;
  const { normal, tick: at, kind } = fall.contact;
  const k = pulse(-1, 2, 12, tick - at) * ease(0, 3, fall.landsAt - tick) * (kind === 'wall' ? 0.26 : 0.15);
  const c = Math.cos(fall.landing.yaw),
    s = Math.sin(fall.landing.yaw);
  const side = (normal.x * s + normal.z * c) * k;
  const bend = (normal.z * s - normal.x * c) * k;
  out.add('torso', side, 0, bend);
  out.add('head', -side, 0, -bend);
}
