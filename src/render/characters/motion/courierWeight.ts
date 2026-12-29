import { reactions } from './impact';
import { ease, pulse, type Joint, type Movement, type Pose } from './pose';

function toward(p: Pose, target: Pose, weight: number) {
  for (const [id, joint] of Object.entries(target))
    p[id] = Array.from({ length: 6 }, (_, i) => {
      const from = p[id]?.[i] ?? 0;
      return from + ((joint[i] ?? 0) - from) * weight;
    }) as Joint;
}

/** On his back the pack would prop up his chest: he rolls off it, onto the right shoulder. */
const body: Pose = {
  hip: [0.95, 0.1, 1.5, -0.147, -0.37, 0.1],
  legL: [-0.3, 0, 1],
  shinL: [0, 0, -1.4],
  legR: [-0.05, 0, 0.25],
  shinR: [0, 0, -0.45],
};
/** The head and the arms follow the body around and drop last. */
const limbs: Pose = {
  torso: [0.1, 0.1, -0.2],
  head: [0.35, 0.25, -0.15],
  armL: [-1.1, -0.3, 0.5],
  foreArmL: [0, 0, 0.9],
  armR: [-0.1, 0, 1.6],
  foreArmR: [0, 0, 0.5],
};
/** Sitting up, both soles down and the right hand behind him: from here he pushes himself over his feet. */
const seated: Pose = {
  hip: [0, 0.2, 1.1, -0.17, -0.38, 0],
  torso: [0.1, 0.1, -0.85],
  head: [0, -0.1, -0.1],
  legL: [0.08, 0, 1.12],
  shinL: [0, 0, -2.12],
  footL: [0, 0, -0.1],
  legR: [-0.12, 0, 1],
  shinR: [0, 0, -2.15],
  footR: [0, 0, 0.05],
  armR: [-0.35, 0, -0.75],
  foreArmR: [0, 0, 0.15],
  armL: [0.1, 0, 0.75],
};
/** The weight is over the feet before the knees open. */
const crouched: Pose = {
  hip: [0, 0.15, 0.3, -0.05, -0.2, 0],
  torso: [0, 0.05, -1],
  head: [0, -0.1, 0.3],
  legL: [0.05, 0, 0.9],
  shinL: [0, 0, -1.72],
  footL: [0, 0, 0.52],
  legR: [-0.05, 0, 0.7],
  shinR: [0, 0, -1.6],
  footR: [0, 0, 0.6],
};

/** The courier's own weight in his whole-body movements: how he drops and gets up. */
export const courierWeight: Record<string, Movement> = {
  die(t) {
    const p = reactions.die(t);
    toward(p, body, ease(0.5, 0.82, t));
    toward(p, limbs, ease(0.53, 0.88, t));
    return p;
  },
  'get-up'(t) {
    const p = reactions['get-up'](t);
    toward(p, seated, pulse(0.1, 0.4, 0.62, t));
    toward(p, crouched, pulse(0.36, 0.55, 0.88, t));
    return p;
  },
};
