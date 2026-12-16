import { faceElevation } from '../facialMotion';
import type { Pose } from './pose';

const degree = Math.PI / 180;
const maxTurn = 70 * degree;
const authoredTurn = 40 * degree;

// Keep room for the authored nod or glance. Fade smoothly through the
// peripheral field so crossing the rear meridian never changes sides.
export function speakerTurn(angle: number) {
  const x = Math.min(1, Math.max(0, (Math.abs(angle) - maxTurn) / (40 * degree)));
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
