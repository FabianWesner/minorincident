import { qaxis, qmul, qrel, qrot, qslerp, type Vec } from './math';
import { fingerOf, type Skinning } from './skinning';

type Fold = { j: number; target: Vec; step: number[] };
const poses = new WeakMap<Skinning['s'], Fold[]>();

function folds(s: Skinning['s']) {
  const pose: Fold[] = [];
  for (let j = 0; j < s.joints.length; j++) {
    const finger = fingerOf(s.joints[j]);
    if (!finger) continue;
    const { thumb, side, tip } = finger;
    const bend = thumb ? (tip ? 0.5 : 0.07) : (tip ? 1.71 : 1.84);
    const fold = qaxis([], 0, 0, 1, -side * bend);
    if (thumb && !tip) qmul(fold, qaxis([], 1, 0, 0, 1.30), fold.slice());
    const target = qrel([], s.toStand[s.parents[j]], qmul([], fold, s.toStand[j]));
    pose.push({ j, target, step: s.bind[j].map((x, i) => x - s.bind[s.parents[j]][i]) });
  }
  poses.set(s, pose);
  return pose;
}

/** A handle leaves space inside the fingers. Empty hands fold back against
 * the palm instead, with the thumb laid across the outside of the fingers. */
export function bareFist(skin: Skinning, weight: number) {
  if (!weight) return;
  const { s, local, world, place } = skin;
  for (const { j, target, step } of poses.get(s) ?? folds(s)) {
    const parent = s.parents[j], joint = local.subarray(j * 4, j * 4 + 4);
    if (weight === 1) joint.set(target);
    else qslerp(joint, joint, target, weight);
    // CPU skinning and the page must see the same knuckles, including after a contact correction.
    qmul(world[j], world[parent], joint);
    qrot(place[j], world[parent], step);
    for (let k = 0; k < 3; k++) place[j][k] += place[parent][k];
  }
}
