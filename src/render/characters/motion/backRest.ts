import { Quaternion, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { framesPerClip } from '../crowdClipNames';
import { poseClerk } from './medicPoses';
import { ease } from './pose';
import { puppet } from './slightAlpha';
import { figure } from './turnoutPoses';

/** Curl of the chest as he lies, radians. It carries part of the way the head has to come up. */
const curl = 0.1;
/** How far the thick hair behind the head gives way to the road, metres. */
const soft = 0.03;
const Z = new Vector3(0, 0, 1);

/**
 * The shelter boys' bush of hair held the whole body up when they fell on their backs: trunk and heels hung in the air,
 * and stayed there once the head was gone. They lie on the trunk instead, with the chin on the chest and the limbs on the road.
 */
export function poseBushyHair(clip: CrowdClip, matrices: Float32Array, names: readonly string[], points: number[][]): void {
  poseClerk(clip, matrices, names, points);
  const rig = puppet(clip, matrices),
    body = figure(rig, clip.parts, points),
    parent = new Quaternion();
  const low = (parts: string[]) => Math.min(...parts.map(body.lowest));
  /** Turn a joint about the level axis across the body. */
  const pitch = (joint: string, angle: number) => {
    const n = rig.nodes.get(joint)!;
    n.parent!.matrixWorld.decompose(new Vector3(), parent, new Vector3());
    n.quaternion.premultiply(parent.clone().invert().multiply(new Quaternion().setFromAxisAngle(Z, angle)).multiply(parent));
    n.updateMatrixWorld(true);
  };
  /** Bring a limb up out of the road. What lies above it stays. */
  const raise = (joint: string, end: string, parts: string[], height: number) => {
    for (let i = 0; i < 10; i++) {
      const short = height - low(parts);
      if (short < 0.001) return;
      const span = rig.at(end).x - rig.at(joint).x;
      pitch(joint, Math.min(0.2, short / Math.max(0.2, Math.abs(span))) * (span < 0 ? -1 : 1));
    }
  };
  for (const name of ['die', 'death-back', 'knockdown', 'get-up'])
    for (let f = 0; f < framesPerClip; f++) {
      const t = f / (framesPerClip - 1),
        weight = name === 'get-up' ? 1 - ease(0, 0.3, t) : ease(0.45, 0.8, t),
        row = names.indexOf(name) * framesPerClip + f;
      if (!weight) continue;
      rig.load(row);
      pitch('torso', -curl * weight);
      rig.nodes.get('hip')!.position.y -= Math.max(0, low(['hip', 'torso']) - 0.006) * weight;
      body.refresh();
      raise('head', 'groveBrows', ['head'], 0.006 - soft * weight);
      for (const s of ['L', 'R']) {
        raise('leg' + s, 'foot' + s, ['leg' + s, 'shin' + s, 'foot' + s], 0.006);
        raise('arm' + s, 'hand' + s, ['arm' + s, 'foreArm' + s, 'hand' + s], 0.006);
      }
      rig.store(row);
    }
}
