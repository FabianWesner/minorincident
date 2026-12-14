import { Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { framesPerClip, infectedClips } from '../crowdClipNames';
import { LimbIK } from '../LimbIK';
import { ease, pulse, tau } from './pose';

// Compile the planted compression and push-off once per loaded dog batch.
// The live world-space lift and foot locks are still applied by AnimalMoves
// and PawContacts. These are local paw targets in metres.
export function packStride(clip: CrowdClip, matrices: Float32Array) {
  const { parts } = clip,
    width = parts.length * 16;
  const nodes = new Map<string, Object3D>();
  const rest = (name: string) =>
    new Vector3().setFromMatrixPosition(new Matrix4().fromArray(clip.binds!, parts.indexOf(name) * 16).invert());
  function link(name: string, parent?: string) {
    const joint = new Object3D();
    joint.position.copy(rest(name));
    if (parent) {
      joint.position.sub(rest(parent));
      nodes.get(parent)!.add(joint);
    }
    nodes.set(name, joint);
    return joint;
  }
  const hip = link('hip'),
    anchor = hip.position.clone();
  link('torso', 'hip');
  link('body', 'torso');
  link('neck', 'body');
  link('head', 'neck');
  link('jaw', 'head');
  link('tail', 'body');
  const legs = ['FL', 'FR', 'BL', 'BR'].map((corner, index) => {
    const front = index < 2,
      side = corner[1];
    const pivot = (front ? 'arm' : 'leg') + side,
      thigh = 'leg' + corner;
    const shin = (front ? 'foreArm' : 'shin') + side,
      ankle = (front ? 'hand' : 'foot') + side;
    link(pivot, front ? 'torso' : 'hip');
    const ik = new LimbIK(link(thigh, pivot), link(shin, thigh), link(ankle, shin));
    link('paw' + corner, ankle);
    return { front, ik, neutral: rest(ankle), pole: new Vector3(front ? -1 : 1, 0, index % 2 ? 0.13 : -0.13) };
  });
  const target = new Vector3(),
    flat = new Quaternion(),
    lateral = new Vector3(0, 0, 1);
  for (const name of ['dog-lunge-bite', 'dog-gallop', 'hurt'] as const) {
    const start = infectedClips.indexOf(name) * framesPerClip;
    for (let i = 0; i < framesPerClip; i++) {
      const t = i / (framesPerClip - 1),
        beat = t * tau;
      const gallop = name === 'dog-gallop',
        leap = name === 'dog-lunge-bite';
      const load = leap ? pulse(0, 0.307, 0.437, t) : 0;
      const extend = leap ? pulse(0.388, 0.601, 0.841, t) : 0;
      const land = leap ? pulse(0.73, 0.862, 1, t) : 0;
      const hurt = name === 'hurt' ? pulse(0, 0.196, 0.961, t) : 0;
      hip.position.copy(anchor);
      hip.position.x += -0.072 * load + 0.054 * extend - 0.041 * hurt;
      hip.position.y += gallop ? -0.052 + 0.032 * Math.sin(beat * 2 - 0.808) : -0.089 * load - 0.064 * land - 0.081 * hurt;
      hip.rotation.set(
        0.195 * hurt,
        0.127 * hurt,
        gallop ? -0.086 * Math.cos(beat + 0.35) : -0.108 * load + 0.093 * extend - 0.102 * land + 0.072 * hurt,
      );
      hip.updateMatrixWorld(true);
      for (const [j, { front, ik, neutral, pole }] of legs.entries()) {
        target.copy(neutral);
        let turn = 0;
        if (gallop) {
          // Same lead and stance order as the live gallop solver.
          const p = (t + [0, 0.1, 0.5, 0.6][j]) % 1,
            stance = 0.19;
          const swing = ease(stance, 1, p),
            lift = pulse(stance, 0.61, 1, p);
          const reach = p < stance ? 0.104 - 1.1 * p : -0.105 + 0.209 * swing - 0.19 * Math.sin(tau * swing);
          target.x += reach;
          target.y += lift * (front ? 0.162 : 0.134);
          turn = -0.56 * lift * (1 - swing);
        } else {
          target.x += (front ? 0.292 : -0.334) * extend;
          target.y += (front ? 0.259 : 0.147) * extend;
          target.z *= 1 + 0.174 * extend;
          turn = (front ? -0.29 : 0.42) * extend;
        }
        ik.solve(target, pole, flat.setFromAxisAngle(lateral, turn), 1, true);
      }
      for (const [j, part] of parts.entries()) nodes.get(part)?.matrixWorld.toArray(matrices, (start + i) * width + j * 16);
    }
  }
  // The delivered stand row starts in mid-stride. Unroll the exact fall,
  // opening with its final grounded pose, then let the chest settle.
  const down = infectedClips.indexOf('knockdown') * framesPerClip;
  const rise = infectedClips.indexOf('get-up') * framesPerClip;
  for (let i = 0; i < framesPerClip; i++) {
    const source = (down + framesPerClip - 1 - i) * width;
    matrices.copyWithin((rise + i) * width, source, source + width);
  }
}
