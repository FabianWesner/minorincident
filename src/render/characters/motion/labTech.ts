import { Matrix4, Quaternion, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { framesPerClip } from '../crowdClipNames';
import { palmDown, poseClerk } from './medicPoses';
import { officer } from './officer';
import { ease, pulse, tau, type Movement } from './pose';
import { puppet, type Rig } from './slightAlpha';
import { figure, turn } from './turnoutPoses';

const last = framesPerClip - 1;

/** The officer's long run with both elbows bent alike: no vest pushes this man's left arm down. */
const sprint =
  (movement: Movement, reach: number): Movement =>
  t => {
    const p = movement(t),
      swing = Math.cos(t * tau - 0.32);
    for (const [s, k] of [
      ['L', -1],
      ['R', 1],
    ] as const) {
      p['arm' + s] = [-0.2 * k, 0, -0.2 + reach * k * swing];
      p['foreArm' + s] = [0.08 * k, 0.3 * k, 1.35 + 0.14 * k * swing];
      p['hand' + s] = [0, 0, 0.1];
    }
    return p;
  };

export const labTech: Record<string, Movement> = {
  run: sprint(officer.run, 0.42),
  'civ-flee': sprint(officer['civ-flee'], 0.5),
};

/** The lab technician crawls and sits as the depot clerk does; his short arms wave, rest and hug their own way.
 * With `turnUps` wide trouser hems bear on the road in the crawl, not the insteps. */
export function poseLabTech(clip: CrowdClip, matrices: Float32Array, names: readonly string[], points: number[][], turnUps = false): void {
  poseClerk(clip, matrices, names, points, turnUps);
  const rig = puppet(clip, matrices),
    body = figure(rig, clip.parts, points),
    first = (name: string) => names.indexOf(name) * framesPerClip;
  // His blows and flinches outrun the frame rate.
  for (const [name, width] of Object.entries({ 'ally-swing': 1.1, hurt: 1.2, 'stagger-left': 1, 'stagger-right': 1.2 })) rig.soften(first(name), width);
  rig.load(first('idle'));
  const hanging = rig.pose(['armR', 'foreArmR', 'handR']);
  for (const name of names) {
    const move = name === 'npc-wave' ? wave : name === 'npc-hug' ? hug : /^npc-(sit|stand-up)/.test(name) ? rest(name) : undefined;
    if (!move) continue;
    for (let f = 0; f <= last; f++) {
      rig.load(first(name) + f);
      if (name === 'npc-wave') rig.blend(hanging, 1);
      move(rig, f / last);
      body.refresh();
      rig.store(first(name) + f);
    }
  }
}

/** The open hand beside his curls, clear of face and goggles; the forearm swings it. */
function wave(rig: Rig, t: number) {
  const raised = ease(0, 0.36, t) * ease(1, 0.66, t),
    sweep = Math.sin(t * tau * 2);
  const palmOut = new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(new Vector3(0, 0, -1), new Vector3(0, -1, 0), new Vector3(-1, 0, 0)),
  );
  // Up the outside, so the hand never crosses the face on its way.
  const goal = rig.at('handR').lerp(rig.at('armR').add(new Vector3(0.14, 0.1, 0.33 + 0.05 * sweep)), raised);
  goal.z += 0.1 * Math.sin(Math.PI * raised);
  rig.arms[1].solve(goal, new Vector3(-0.2, -1, 0.7), rig.facing('handR').slerp(turn(0.32 * sweep, 0, 0).multiply(palmOut), raised), 1, true);
}

/** Both arms closed in a ring before his chest, one glove over the other, below the chin. */
function hug(rig: Rig, t: number) {
  const squeeze = pulse(0.05, 0.5, 0.95, t);
  rig.nodes.get('torso')!.quaternion.copy(turn(0.05 * squeeze, 0, -0.1 - 0.05 * squeeze));
  rig.nodes.get('head')!.quaternion.copy(turn(0.2 + 0.05 * squeeze, 0.16, 0.02));
  rig.nodes.get('hip')!.updateMatrixWorld(true);
  for (const [i, arm] of rig.arms.entries()) {
    const k = i ? 1 : -1;
    const goal = new Vector3(0.33 - 0.03 * squeeze + 0.02 * i, 0.83 - 0.085 * i, k * (0.1 - 0.02 * squeeze));
    arm.solve(goal, new Vector3(0.2, -0.4, k), turn(0, k * 1.35, 0).multiply(turn(0, 0, Math.PI / 2)), 1, true);
  }
}

/** Seated, both gloves lie on the thighs. */
export const rest = (name: string) => (rig: Rig, t: number) => {
  const seated = name === 'npc-sit-down' ? ease(0.55, 1, t) : name === 'npc-stand-up' ? 1 - ease(0, 0.4, t) : 1;
  if (!seated) return;
  for (const [i, arm] of rig.arms.entries()) {
    const k = i ? 1 : -1,
      side = 'LR'[i];
    const thigh = rig.at('leg' + side),
      along = rig.at('shin' + side).sub(thigh);
    const pitch = Math.atan2(along.y, Math.hypot(along.x, along.z));
    const goal = thigh.addScaledVector(along, 0.62).add(new Vector3(-0.03 * Math.sin(pitch), 0.15, 0.015 * k));
    arm.solve(goal, new Vector3(-0.8, 0, k), turn(0, 0, pitch).multiply(palmDown(k, -0.1)), seated, true);
  }
};
