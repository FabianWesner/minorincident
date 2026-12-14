import { Euler, Quaternion, type Object3D } from 'three';
import type { CharacterRig } from '../rig';
import { tau, type Movement } from './pose';
import { travel } from './travel';

/** Leave room for the larger cuffs and utility belt. The arm trails the
 * turn and swings out on the return. Feet keep their original contact keys. */
export function fieldMove(name: string, move: Movement, male: boolean): Movement {
  if (!travel[name] || /ride|mount/.test(name)) return move;
  const waiting = name === 'idle' || name.startsWith('turn-');
  const loose = male ? 0.075 : 0.041;
  return t => {
    const p = move(t);
    const beat = t * tau;
    const shift = waiting ? Math.sin(beat) : 0;
    const sway = Math.sin(beat - 0.77);
    for (const [s, k] of [
      ['L', -1],
      ['R', 1],
    ] as const) {
      const arm = p['arm' + s],
        fore = p['foreArm' + s],
        wrist = p['hand' + s];
      arm[0] -= k * (loose + (waiting ? 0.096 + 0.026 * sway : 0.025));
      if (waiting) {
        arm[2] += -0.084 + k * (0.058 + 0.041 * shift);
        fore[2] += 0.21 + k * (0.099 - 0.048 * sway);
        fore[1] -= 0.078 * k;
        wrist[0] += k * (0.117 + 0.051 * Math.sin(beat - 1.24));
        p['foot' + s][1] -= k * 0.095;
      } else {
        fore[0] -= k * 0.048;
        wrist[2] += k * 0.048 * Math.sin(beat - 1.026);
      }
    }
    return p;
  };
}

const gripBlendS = 0.147;
const armSupport = 0.945;

/** Keep the load outboard of the thigh. The elbow gives under the load
 * and the wrist counters the arm arc. The attachment inherits the hand. */
export function loadedArm(rig: CharacterRig) {
  const offset = new Euler(0, 0, 0, 'YXZ');
  const target = new Quaternion();
  let blend = 0;
  function joint(node: Object3D) {
    const bind = node.quaternion.clone();
    return (x: number, y: number, z: number, weight: number) => {
      target.setFromEuler(offset.set(x, y, z)).premultiply(bind);
      node.quaternion.slerp(target, weight);
    };
  }
  const upper = joint(rig.armR);
  const lower = joint(rig.foreArmR);
  const hand = joint(rig.handR);
  const clearance = rig.root.userData.fieldVariant ? 0.086 : 0.034;
  return (holding: boolean, dt: number, phase: number, move: number, run: number, weight: number) => {
    blend = holding ? Math.min(1, blend + dt / gripBlendS) : 0;
    if (!blend) return;
    const support = armSupport * blend * blend * (3 - 2 * blend) * weight;
    const beat = phase * tau;
    const swing = move * Math.cos(beat - 0.08);
    const lift = move * Math.sin(beat - 0.44);
    const give = move * Math.cos(beat - 0.62);
    upper(0.022 - clearance - 0.039 * run, -0.084 - 0.081 * run, -0.243 + (0.157 + 0.051 * run) * swing, support);
    lower(0.042 - 0.048 * lift, 0.123 + 0.116 * run, 0.478 + 0.296 * run + 0.078 * give, support);
    hand(0.088 + 0.045 * lift, 0.024 - (0.156 + 0.104 * run) * swing, -0.268 - 0.098 * run - 0.141 * swing - 0.038 * give, support);
  };
}
