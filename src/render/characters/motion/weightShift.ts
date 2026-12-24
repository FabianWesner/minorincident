import { Quaternion, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { framesPerClip } from '../crowdClipNames';
import { pulse } from './pose';
import { puppet, type Rig } from './slightAlpha';
import { turn } from './turnoutPoses';

/**
 * The legs' share in blows given and taken on the spot. The shared rows move chest and arms over legs that hardly answer: here
 * the pelvis takes the weight and both legs are solved anew under it, with the shoes where the row has them. Rows keep their
 * length, their first and last pose and the moment of the hit. Runs once per loaded bake.
 */
const last = framesPerClip - 1;
/** Which way (+z, his right) each reaction pushes him. */
const pushes: Record<string, number> = { hurt: 0, 'stagger-left': -1, 'stagger-right': 1 };
/** How far (rad) the trunk leans into a run at least. */
const urgency: Record<string, number> = { 'infected-sprint': 0.34, 'civ-flee': 0.26, run: 0.16 };
const forward = new Vector3(1, 0, 0);

export function shiftWeight(clip: CrowdClip, matrices: Float32Array, names: readonly string[]): void {
  if (!clip.binds || ['hip', 'torso', 'shinL', 'shinR', 'footL', 'footR'].some(name => !clip.parts.includes(name))) return;
  const rig = puppet(clip, matrices),
    row = (name: string) => names.indexOf(name) * framesPerClip;
  for (const [name, side] of Object.entries(pushes)) if (row(name) >= 0) yieldTo(rig, row(name), side);
  for (const [name, lean] of Object.entries(urgency)) if (row(name) >= 0) pressOn(rig, row(name), lean);
  if (row('ally-swing') >= 0) driveSwing(rig, row('ally-swing'));
}

/** Where both shoes stand, how they face and which way the knees bend. */
function stance(rig: Rig) {
  return ['L', 'R'].map(s => {
    const top = rig.at('leg' + s),
      at = rig.at('foot' + s),
      line = at.clone().sub(top).normalize(),
      bend = rig.at('shin' + s).sub(top);
    bend.addScaledVector(line, -bend.dot(line));
    const bones = ['leg', 'shin'].map((name, k) => ({ facing: rig.facing(name + s), along: rig.at((k ? 'foot' : 'shin') + s).sub(rig.at(name + s)).normalize() }));
    return { at, facing: rig.facing('foot' + s), knee: bend.normalize().addScaledVector(forward, 0.35), bones };
  });
}
const legLength = (rig: Rig) => rig.at('legL').distanceTo(rig.at('shinL')) + rig.at('shinL').distanceTo(rig.at('footL'));

function stand(rig: Rig, shoes: ReturnType<typeof stance>): void {
  rig.nodes.get('hip')!.updateMatrixWorld(true);
  for (const [i, { at, facing, knee, bones }] of shoes.entries()) {
    const leg = rig.legs[i],
      joints = [leg.upper, leg.middle];
    leg.solve(at, knee, facing, 1, true);
    // The solver finds the knee; each bone swings there without the roll it would give a short shin.
    const places = [...joints, leg.end].map(node => new Vector3().setFromMatrixPosition(node.matrixWorld)),
      above = leg.upper.parent!.getWorldQuaternion(new Quaternion());
    for (const [k, node] of joints.entries()) {
      const swung = new Quaternion().setFromUnitVectors(bones[k].along, places[k + 1].clone().sub(places[k]).normalize()).multiply(bones[k].facing);
      node.quaternion.copy(above.invert().multiply(swung));
      above.copy(swung);
    }
    leg.end.quaternion.copy(above.invert().multiply(facing));
    leg.upper.updateWorldMatrix(false, true);
  }
}

/** Struck, the knees give and the hips go the way of the blow; then they carry him back up. */
function yieldTo(rig: Rig, first: number, side: number): void {
  rig.load(first);
  const [thigh, shin] = [rig.at('legL').distanceTo(rig.at('shinL')), rig.at('shinL').distanceTo(rig.at('footL'))],
    // Over a stubby shin the leg has hardly any play to follow the hips.
    play = Math.min(1, (2 * shin) / thigh) ** 2,
    size = legLength(rig);
  for (let f = 1; f < last; f++) {
    rig.load(first + f);
    const give = play * pulse(0, 0.34, 1, f / last),
      shoes = stance(rig),
      hip = rig.nodes.get('hip')!;
    hip.position.add(new Vector3(-0.09, -0.12, 0.13 * side).multiplyScalar(size * give));
    hip.quaternion.premultiply(turn(0.1 * side * give, -0.12 * side * give, 0));
    stand(rig, shoes);
    rig.store(first + f);
  }
}

/** A blow with the right hand: the pelvis loads over the right leg and turns into it before the chest does. The chest keeps its
 * own turn, so the arm hits when and where it did. No heel lifts: in play both soles are held flat through this row. */
function driveSwing(rig: Rig, first: number): void {
  for (let f = 1; f < last; f++) {
    rig.load(first + f);
    const t = f / last,
      load = pulse(0, 0.34, 0.6, t),
      drive = pulse(0.4, 0.68, 1, t),
      shoes = stance(rig),
      hip = rig.nodes.get('hip')!,
      chest = rig.facing('torso');
    hip.position.add(new Vector3(-0.07 * load + 0.07 * drive, -0.1 * load - 0.08 * drive, 0.08 * load - 0.08 * drive).multiplyScalar(legLength(rig)));
    hip.quaternion.premultiply(turn(0, -0.2 * load + 0.34 * drive, 0));
    hip.updateMatrixWorld(true);
    rig.nodes.get('torso')!.quaternion.copy(rig.facing('hip').invert().multiply(chest));
    stand(rig, shoes);
    rig.store(first + f);
  }
}

/** Whoever runs upright leans in from the waist, looks ahead and throws the arms further. Legs and shoes keep their row. */
function pressOn(rig: Rig, first: number, lean: number): void {
  const arms = ['armL', 'armR'],
    middle = arms.map(() => new Quaternion(0, 0, 0, 0));
  let upright = 0;
  for (let f = 0; f < framesPerClip; f++) {
    rig.load(first + f);
    const spine = rig.at('head').sub(rig.at('hip'));
    upright += Math.atan2(spine.x, spine.y) / framesPerClip;
    for (const [i, name] of arms.entries()) {
      const { x, y, z, w } = rig.nodes.get(name)!.quaternion,
        q = middle[i],
        sign = q.x * x + q.y * y + q.z * z + q.w * w < 0 ? -1 : 1;
      q.set(q.x + x * sign, q.y + y * sign, q.z + z * sign, q.w + w * sign);
    }
  }
  const more = Math.min(0.3, lean - upright);
  if (more <= 0.02) return;
  for (let f = 0; f < framesPerClip; f++) {
    rig.load(first + f);
    const torso = rig.nodes.get('torso')!,
      head = rig.nodes.get('head')!,
      gaze = rig.facing('head');
    torso.quaternion.copy(rig.facing('hip').invert().multiply(turn(0, 0, -more)).multiply(rig.facing('torso')));
    torso.updateMatrixWorld(true);
    head.quaternion.slerp(rig.facing('torso').invert().multiply(gaze), 0.7);
    for (const [i, name] of arms.entries()) {
      const rest = middle[i].normalize(),
        swing = rest.clone().invert().multiply(rig.nodes.get(name)!.quaternion);
      if (swing.w < 0) swing.set(-swing.x, -swing.y, -swing.z, -swing.w);
      const half = Math.acos(Math.min(1, swing.w)),
        axis = new Vector3(swing.x, swing.y, swing.z).normalize();
      rig.nodes.get(name)!.quaternion.copy(rest).multiply(swing.setFromAxisAngle(axis, 2 * half * (1 + 1.6 * more)));
    }
    rig.store(first + f);
  }
}
