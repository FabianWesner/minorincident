import { Quaternion, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { framesPerClip } from '../crowdClipNames';
import { chain } from './packFalls';
import { ease, pulse } from './pose';
import { puppet, type Rig } from './slightAlpha';
import { figure } from './turnoutPoses';

/**
 * The trunk lands first, everything else follows it: the head whips and drops, the arms fall open one after the other, and
 * drawn-up knees slide out until the body has gone slack. Runs once per loaded bake between touch-down and the end of a fall;
 * the last row stays as it is, so a corpse lies exactly where it always did.
 */
const last = framesPerClip - 1;
const falls = ['die', 'death-back', 'death-side', 'death-crumple', 'knockdown'];
/** Rows over which a limb lifts off its course before touch-down. */
const lead = 6;
const up = new Vector3(0, 1, 0),
  axis = new Vector3(),
  spin = new Quaternion(),
  parent = new Quaternion();

/** Swing a joint in world space until `direction` points `angle` further up. */
function lift(rig: Rig, name: string, direction: Vector3, angle: number): void {
  const node = rig.nodes.get(name)!;
  if (axis.crossVectors(direction, up).lengthSq() < 0.01) return;
  node.parent!.matrixWorld.decompose(new Vector3(), parent, new Vector3());
  spin.setFromAxisAngle(axis.normalize(), angle).multiply(parent);
  node.quaternion.premultiply(spin.premultiply(parent.invert()));
  node.updateMatrixWorld(true);
}

/** First row from which the trunk no longer travels. */
function touchDown(rig: Rig, first: number): number {
  const at = (f: number) => {
    rig.load(first + f);
    const hip = rig.at('hip');
    return { y: hip.y, spine: rig.at('head').sub(hip).normalize() };
  };
  const rest = at(last);
  let f = last;
  while (f > 0) {
    const { y, spine } = at(f - 1);
    if (Math.abs(y - rest.y) > 0.05 || spine.angleTo(rest.spine) > 0.24) break;
    f--;
  }
  return Math.min(f, last - 7);
}

export function settleLimbs(clip: CrowdClip, matrices: Float32Array, points: number[][], names: readonly string[]): void {
  const rig = puppet(clip, matrices),
    { lowest, refresh } = figure(rig, clip.parts, points),
    solid = clip.parts.filter((joint, i) => rig.nodes.has(joint) && points[i]?.length),
    low = () => solid.reduce((y, joint) => Math.min(y, lowest(joint)), Infinity);
  for (const name of falls) {
    const first = names.indexOf(name) * framesPerClip;
    if (first < 0) continue;
    const landed = touchDown(rig, first);
    // Long after the landing nothing moves any more.
    const span = Math.min(last - landed, 14);
    rig.load(first + last);
    const faceDown = new Vector3(1, 0, 0).applyQuaternion(rig.facing('hip')).y < -0.4;
    for (let f = Math.max(1, landed - lead); f < last; f++) {
      const u = (f - landed) / span,
        rising = ease(-lead / span, 0, u);
      if (u >= 1) break;
      rig.load(first + f);
      const rest = low();
      const drop = (hit: number, rebound: number) =>
        rising * (1 - ease(0, hit, u) ** 1.5) + rebound * pulse(hit, (hit + 1) / 2, 1, u);
      // On his face the chest carries the head: it only nods.
      lift(rig, 'head', up.clone().applyQuaternion(rig.facing('head')), (faceDown ? 0.16 : 0.42) * drop(0.34, 0.3));
      for (const [i, s] of ['L', 'R'].entries()) {
        const [upper, , hand] = chain('arm', s),
          open = drop(i ? 0.78 : 0.52, 0.22);
        lift(rig, upper, rig.at(hand).sub(rig.at(upper)).normalize(), (faceDown ? 0.2 : i ? 0.62 : 0.46) * open);
        const [thigh, shin, foot] = chain('leg', s),
          hip = rig.at(thigh),
          knee = rig.at(shin),
          ankle = rig.at(foot),
          reach = hip.distanceTo(knee) + knee.distanceTo(ankle),
          line = ankle.clone().sub(hip);
        if (faceDown) {
          // His feet kick up behind him.
          lift(rig, shin, ankle.sub(knee).normalize(), (i ? 0.6 : 0.4) * drop(i ? 0.8 : 0.6, 0.18));
          continue;
        }
        const drawn = rising * (1 - ease(0.1, i ? 0.98 : 0.7, u));
        if (!drawn) continue;
        const joints = chain('leg', s).map(joint => rig.nodes.get(joint)!),
          slack = joints.map(node => node.quaternion.clone());
        const bend = knee.sub(hip);
        bend.addScaledVector(line, -bend.dot(line) / line.lengthSq()).normalize().lerp(up, 0.7);
        ankle.addScaledVector(line.setY(0).normalize(), -(i ? 0.2 : 0.09) * drawn * reach);
        rig.legs[i].solve(ankle, bend, rig.facing(foot), 1, true);
        // The solver has its own idea of the roll: ease in and out of it.
        for (const [j, node] of joints.entries()) node.quaternion.copy(slack[j].slerp(node.quaternion, ease(0, 0.7, drawn)));
      }
      // Down on his back, the shoulders roll once from side to side and lie still.
      if (name !== 'death-side' && !faceDown) rig.nodes.get('torso')!.quaternion.multiply(spin.setFromAxisAngle(up, 0.13 * pulse(0, 0.2, 0.46, u) - 0.07 * pulse(0.3, 0.58, 1, u)));
      // Lifted or bent limbs carry him no higher or lower than before, but he gives once on the road.
      refresh();
      rig.nodes.get('hip')!.position.y += rest - low() + 0.025 * pulse(0.02, 0.24, 0.5, u);
      rig.store(first + f);
    }
  }
}
