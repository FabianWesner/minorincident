import { Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';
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
  const hips = make('hip'),
    chest = make('torso', 'hip'),
    head = make('head', 'torso');
  const arms = (['L', 'R'] as const).map(
    s => new LimbIK(make('arm' + s, 'torso'), make('foreArm' + s, 'arm' + s), make('hand' + s, 'foreArm' + s)),
  );
  const legs = (['L', 'R'] as const).map(s => new LimbIK(make('leg' + s, 'hip'), make('shin' + s, 'leg' + s), make('foot' + s, 'shin' + s)));
  const feet = legs.map((_, i) => new Vector3().setFromMatrixPosition(rest[clip.parts.indexOf(i ? 'footR' : 'footL')])),
    seat = hips.position.clone(),
    up = new Vector3(0, 1, 0);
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
      const load = moving ? 0 : name === 'get-up' ? 1 - ease(0, 0.76, t) : ease(0.086, 0.524, t);
      const bounce = moving ? 0 : name === 'get-up' ? pulse(0.42, 0.74, 1, t) : pulse(0, 0.154, 0.368, t);
      const shift = moving ? Math.sin(tau * t) : bounce;
      // Down, his belly lies on the road and his feet have slipped back; he pushes the chest up first, the hips follow.
      const belly = name === 'get-up' ? 1 - ease(0.16, 0.86, t) : load;
      hips.position.copy(seat);
      hips.position.y -= 0.085 * belly;
      hips.updateMatrixWorld(true);
      chest.rotation.set(0.091 * shift, -0.134 * shift, -0.147 - 0.6 * load + 0.097 * bounce + 0.034 * Math.cos(tau * t));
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
      if (!moving)
        for (const [j, leg] of legs.entries()) {
          // One foot after the other is drawn in under him.
          const slip = name === 'get-up' ? 1 - ease(j ? 0.24 : 0.42, j ? 0.58 : 0.84, t) : load;
          leg.solve(target.copy(feet[j]).setX(feet[j].x - 0.05 * slip), up, flat.identity(), 1, true);
        }
      for (const [idx, bone] of clip.parts.entries()) {
        (nodes.get(bone)?.matrixWorld ?? rest[idx]).toArray(matrices, row + idx * 16);
      }
    }
  }
}
