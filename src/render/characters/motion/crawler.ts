import { Matrix4, Object3D, Quaternion, Vector3, type BufferGeometry } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { armsOf, moveHand } from '../PalmContacts';
import { palmHulls, palmLow } from '../handHull';
import { framesPerClip, infectedClips } from '../crowdClipNames';
import { LimbIK } from '../LimbIK';
import { ease, pulse, tau } from './pose';

/** The crawler has no lower legs. Build the crawl and heavy recovery rows
 * from the supported rest pose. IK runs once on load, never per actor. */
export function supportCrawler(clip: CrowdClip, matrices: Float32Array) {
  const size = clip.parts.length * 16;
  const rest = clip.parts.map((_, i) => new Matrix4().fromArray(clip.binds!, 16 * i).invert());
  const nodes = new Map<string, Object3D>();
  function make(name: string, parent?: string) {
    const node = new Object3D(),
      index = clip.parts.indexOf(name);
    node.position.setFromMatrixPosition(rest[index]);
    if (parent) {
      node.position.sub(new Vector3().setFromMatrixPosition(rest[clip.parts.indexOf(parent)]));
      nodes.get(parent)!.add(node);
    }
    nodes.set(name, node);
    return node;
  }
  const chest = make('torso'),
    head = make('head', 'torso');
  const arms = (['L', 'R'] as const).map(
    s => new LimbIK(make('arm' + s, 'torso'), make('foreArm' + s, 'arm' + s), make('hand' + s, 'foreArm' + s)),
  );
  make('backpackSocket', 'torso');
  for (const s of ['L', 'R']) make('weaponSocket' + s, 'hand' + s);
  const target = new Vector3(),
    pole = new Vector3(),
    flat = new Quaternion(),
    lateral = new Vector3(0, 0, 1);
  for (const name of ['crawl', 'flung', 'knockdown', 'get-up'] as const) {
    const start = infectedClips.indexOf(name) * framesPerClip;
    for (let i = 0; i < framesPerClip; i++) {
      const t = i / (framesPerClip - 1),
        row = (start + i) * size;
      const moving = name === 'crawl';
      const load = moving ? 0 : name === 'get-up' ? 1 - ease(0.09, 0.86, t) : ease(0.086, 0.524, t);
      const bounce = moving ? 0 : name === 'get-up' ? pulse(0.49, 0.81, 1, t) : pulse(0, 0.154, 0.368, t);
      const shift = moving ? Math.sin(tau * t) : bounce;
      chest.rotation.set(0.091 * shift, -0.134 * shift, -0.147 - 0.49 * load + 0.097 * bounce + 0.034 * Math.cos(tau * t));
      head.rotation.set(-0.19 * shift, 0.19 * Math.sin(tau * t - 0.41), 0.219 - 0.145 * load + 0.263 * bounce);
      chest.updateMatrixWorld(true);
      for (const [j, arm] of arms.entries()) {
        const k = j === 0 ? -1 : 1;
        const phase = moving ? (t + 0.5 * j) % 1 : 0.174;
        const swing = phase > 0.52;
        const x = swing ? -0.032 + 0.468 * ease(0.52, 1, phase) : 0.436 - (0.468 * phase) / 0.52;
        const lift = swing ? pulse(0.52, 0.76, 1, phase) : 0;
        target.set(x, 0.104 + 0.183 * lift, k * (0.354 + 0.091 * lift));
        flat.setFromAxisAngle(lateral, -0.28 * lift);
        pole.set(-0.85, -0.262, k * 0.924);
        arm.solve(target, pole, flat, 1, true);
      }
      for (const [idx, bone] of clip.parts.entries()) {
        (nodes.get(bone)?.matrixWorld ?? rest[idx]).toArray(matrices, row + idx * 16);
      }
    }
  }
}

/** His long arms reached far under the road in the windup: the hands stop on it. */
export function clearRoad(clip: CrowdClip, matrices: Float32Array, geometry: BufferGeometry) {
  const size = clip.parts.length * 16,
    first = infectedClips.indexOf('windup') * framesPerClip,
    palms = palmHulls(geometry, clip),
    lift = new Vector3();
  if (!palms) return;
  for (let f = 0; f < framesPerClip; f++) {
    const row = matrices.subarray((first + f) * size, (first + f + 1) * size);
    for (const [i, joints] of armsOf(clip.parts).entries())
      for (let pass = 0; pass < 3; pass++) {
        const low = palmLow(palms[i], row, joints);
        if (low < 0) moveHand(row, joints, lift.set(0, -low, 0));
      }
  }
}
