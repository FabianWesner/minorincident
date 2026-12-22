import { personalize } from './bearing';
import { landing } from './infected';
import { ease, tau, type Movement, type Pose } from './pose';
import { residents } from './residents';
import { routines } from './routines';

/** A smooth path through key poses, without a stop at each key. Joints missing from a key count as straight. */
function through(keys: readonly (readonly [number, Pose])[]): Movement {
  const joints = [...new Set(keys.flatMap(([, pose]) => Object.keys(pose)))];
  const value = (k: number, joint: string, axis: number) => keys[k][1][joint]?.[axis] ?? 0;
  const slope = (k: number, joint: string, axis: number) => {
    if (k === 0 || k === keys.length - 1) return 0;
    const before = (value(k, joint, axis) - value(k - 1, joint, axis)) / (keys[k][0] - keys[k - 1][0]),
      after = (value(k + 1, joint, axis) - value(k, joint, axis)) / (keys[k + 1][0] - keys[k][0]);
    // Turn round softly at an extreme, pass straight through otherwise.
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  };
  return t => {
    let k = 0;
    while (k < keys.length - 2 && t > keys[k + 1][0]) k++;
    const span = keys[k + 1][0] - keys[k][0],
      u = Math.max(0, Math.min(1, (t - keys[k][0]) / span)),
      v = 1 - u;
    const pose: Pose = {};
    for (const joint of joints)
      pose[joint] = [0, 1, 2, 3, 4, 5].map(
        axis =>
          v * v * (1 + 2 * u) * value(k, joint, axis) +
          u * u * (3 - 2 * u) * value(k + 1, joint, axis) +
          span * u * v * (v * slope(k, joint, axis) - u * slope(k + 1, joint, axis)),
      ) as unknown as Pose[string];
    return pose;
  };
}

/** Hands and knees: thighs and arms carry the trunk, the boots trail on their toes. */
function onAllFours(stepping = 0, t = 0): Pose {
  const sway = Math.sin(t * tau) * stepping,
    reach = Math.cos(t * tau) * stepping;
  const p: Pose = {
    hip: [0.05 * sway, 0.05 * reach, -1.12, 0, -0.3, 0.02 * sway],
    torso: [0.05 * sway, 0.07 * reach, -0.1],
    head: [0, 0.1 * sway, 0.86],
  };
  for (const [s, k] of [
    ['L', -1],
    ['R', 1],
  ] as const) {
    const forward = k * reach,
      lift = Math.max(0, -k * sway);
    p['arm' + s] = [-0.16 * k, 0, 1.2 + 0.36 * forward + 0.1 * lift];
    p['foreArm' + s] = [0.08 * k, 0, 0.12 + 0.34 * lift];
    p['hand' + s] = [0, 0, 1.02 - 0.3 * forward - 0.7 * lift];
    p['leg' + s] = [-0.05 * k, 0, 1.12 - 0.34 * forward + 0.08 * lift];
    p['shin' + s] = [0, 0, -1.5 + 0.12 * forward - 0.2 * lift];
    p['foot' + s] = [0, 0, -0.42];
  }
  return p;
}

const heap = landing(1, false, true);
personalize(heap, 'npc.national-guard', 'infection-collapse', 1);

/** One knee on the road, the other boot planted, the trunk still hanging over it. */
const kneeling: Pose = {
  hip: [0, 0.06, -0.42, -0.02, -0.26],
  torso: [0.05, 0.05, -0.42],
  head: [0.1, 0, 0.3],
  armL: [0.16, 0, 0.72],
  foreArmL: [-0.1, 0, 0.35],
  handL: [0, 0, 0.1],
  armR: [-0.18, 0, 0.5],
  foreArmR: [0.1, 0, 0.3],
  handR: [0, 0, 0.1],
  legL: [0.1, 0, 1.62],
  shinL: [0, 0, -1.42],
  footL: [0, 0, 0.22],
  legR: [-0.08, 0, 0.42],
  shinR: [0, 0, -1.55],
  footR: [0, 0, -0.3],
};

function salute(t: number): Pose {
  // Raise the hand beside the helmet instead of across the face.
  const p = routines['npc-wave'](t),
    raised = ease(0, 0.34, t) * ease(1, 0.66, t),
    sweep = Math.sin(t * tau * 2) * raised;
  p.armR = [-0.14 - raised * 0.95, 0.167 - raised * 0.5, 0.211 + raised * 0.85];
  p.foreArmR = [0.123 + raised * (0.1 + 0.3 * sweep), 0.1, 0.204 + 1.45 * raised];
  p.handR = [-0.3 * sweep, 0, -0.23 * (1 - raised)];
  return p;
}

/** Clips the guardsman plays his own way: his helmet and belt are too bulky for the shared ones. */
export const soldier: Record<string, Movement> = {
  crawl: t => onAllFours(1, t),
  'infection-rise': through([
    [0.06, heap],
    [0.38, onAllFours()],
    [0.64, kneeling],
    [0.97, residents['infection-rise'](1)],
  ]),
  'npc-wave': salute,
};
