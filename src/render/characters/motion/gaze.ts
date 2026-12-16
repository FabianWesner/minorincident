import { faceElevation } from '../facialMotion';
import type { Pose } from './pose';

const degree = Math.PI / 180;
const maxTurn = 70 * degree;
const authoredTurn = 40 * degree;

// Keep room for the authored nod or glance. Fade smoothly through the
// peripheral field so crossing the rear meridian never changes sides.
export function speakerTurn(angle: number) {
  const x = Math.min(1, Math.max(0, (Math.abs(angle) - maxTurn) / (Math.PI / 2 - maxTurn)));
  const room = maxTurn - authoredTurn;
  return room * Math.tanh(angle / room) * (1 - x * x * (3 - 2 * x));
}

// surface_transfer.py raises the face about the lateral axis in the mesh,
// while the bind joint itself is level. The crowd has a single head pivot.
export function balanceGaze(p: Pose, id: string, clip: string) {
  if (!p.head || !p.torso || !p.hip || !/^(idle|walk|run|npc-|civ-|parcel-walk|ff-|shoot|ally-swing)/.test(clip)) return;
  const moving = /walk|run|flee|carry|cane/.test(clip);
  const yaw = p.hip[1] + p.torso[1];
  const pitch = p.hip[2] + p.torso[2];
  const glance = moving ? -yaw + 0.055 * Math.sin(p.head[1]) : p.head[1];
  p.head[1] = authoredTurn * Math.tanh(glance / authoredTurn);
  const nod = Math.min(0.06, Math.max(-0.2, (pitch + p.head[2]) * (moving ? 0.12 : 0.55)));
  p.head[2] = nod - pitch - faceElevation(id);
}

export const fixationSeconds = 0.5;
const turnRate = 180 * degree;

/** Bound the combined clip and tracking yaw, including repeated paused samples. */
export class HeadTurn {
  private last = -Infinity;
  private yaw = 0;
  private next = -Infinity;
  private target: unknown;
  private desired = 0;

  sample(time: number, desired: number, target?: unknown) {
    if (time < this.last) {
      this.next = this.last = -Infinity;
      this.target = undefined;
      this.yaw = 0;
    }
    if (time >= this.next || target === this.target || target === undefined) {
      if (target !== this.target && target !== undefined) this.next = time + fixationSeconds;
      if (target !== undefined) this.target = target;
      this.desired = Math.max(-maxTurn, Math.min(maxTurn, desired));
    }
    const dt = Math.min(0.1, time - this.last);
    this.last = time;
    const step = (this.desired - this.yaw) * (1 - Math.exp(-12 * dt));
    this.yaw += Math.max(-turnRate * dt, Math.min(turnRate * dt, step));
    return this.yaw;
  }
}
