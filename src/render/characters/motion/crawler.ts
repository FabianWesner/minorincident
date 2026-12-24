import { Euler, Matrix4, Object3D, Quaternion, Vector3, type BufferGeometry } from 'three';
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

const swingEase = 7;
/** The claw flew from behind his hip to over his head within three frames of the shared swing. Its turns are spread over the rows
 * beside them, joint by joint, so no limb changes its length. In the fast gaits, which only a preview plays on him, the arms swing narrower. */
export function gatherSwing(clip: CrowdClip, matrices: Float32Array): void {
  const size = clip.parts.length * 16,
    world = new Matrix4(),
    parent = new Matrix4(),
    scale = new Vector3();
  const chains = [['torso', 'head'], ...['L', 'R'].map(s => ['torso', 'arm' + s, 'foreArm' + s, 'hand' + s, 'weaponSocket' + s])];
  const links = [['torso'], ...chains.flatMap(chain => chain.slice(1).map((name, i) => [name, chain[i]]))].filter(link => link.every(name => clip.parts.includes(name)));
  for (const name of ['swing', 'run', 'infected-sprint'] as const) {
    const at = (f: number, joint: string) => (infectedClips.indexOf(name) * framesPerClip + f) * size + clip.parts.indexOf(joint) * 16;
    const own = links.map(([joint, above]) =>
      Array.from({ length: framesPerClip }, (_, f) => {
        const turn = new Quaternion(),
          place = new Vector3();
        world.fromArray(matrices, at(f, joint));
        if (above) world.premultiply(parent.fromArray(matrices, at(f, above)).invert());
        world.decompose(place, turn, scale);
        return { turn, place };
      }),
    );
    for (const [i, rows] of own.entries()) {
      if (name === 'swing') {
        for (let pass = 0; pass < swingEase; pass++) {
          const from = rows.map(row => row.turn.clone());
          for (let f = 1; f < framesPerClip - 1; f++) rows[f].turn.copy(from[f - 1]).slerp(from[f + 1], 0.5).slerp(from[f], 0.5);
        }
      } else if (/^(arm|foreArm)/.test(links[i][0])) {
        const mean = rows[0].turn.clone();
        for (let f = 1; f < framesPerClip; f++) mean.slerp(rows[f].turn, 1 / (f + 1));
        for (const row of rows) row.turn.slerp(mean, 0.45);
      }
    }
    scale.set(1, 1, 1);
    for (let f = 0; f < framesPerClip; f++)
      for (const [i, [joint, above]] of links.entries()) {
        world.compose(own[i][f].place, own[i][f].turn, scale);
        if (above) world.premultiply(parent.fromArray(matrices, at(f, above)));
        world.toArray(matrices, at(f, joint));
      }
  }
}

/** Reared up he claws with his left hand high and holds the right one curled at his cheek. In the fast gaits both reach out below his hair. */
export function raiseClaws(clip: CrowdClip, matrices: Float32Array): void {
  const size = clip.parts.length * 16,
    joint = new Matrix4(),
    turn = new Matrix4(),
    at = new Vector3(),
    angles = new Euler(0, 0, 0, 'YXZ');
  const claws = [
    ['armL', 0, 0.1, 0.16],
    ['foreArmL', 0, 0, -0.02],
    ['armR', 0, -0.32, -0.32],
    ['foreArmR', 0, 0.1, 0.22],
    ['handR', 0, 0.35, 0],
  ] as const;
  const running = [
    ['armL', 0, 0.12, -0.42],
    ['foreArmL', 0, 0, -0.3],
    ['armR', 0, -0.12, -0.42],
    ['foreArmR', 0, 0, -0.3],
  ] as const;
  const order = ['arm', 'foreArm', 'hand', 'weaponSocket'];
  for (const [name, turns] of [['infected-idle', claws], ['infected-search', claws], ['run', running], ['infected-sprint', running]] as const)
    for (let f = 0; f < framesPerClip; f++) {
      const row = (infectedClips.indexOf(name) * framesPerClip + f) * size;
      for (const [pivot, roll, yaw, pitch] of turns) {
        const side = pivot.slice(-1);
        at.setFromMatrixPosition(joint.fromArray(matrices, row + clip.parts.indexOf(pivot) * 16));
        turn.makeRotationFromEuler(angles.set(roll, yaw, pitch));
        turn.setPosition(at.clone().sub(at.applyMatrix4(turn)));
        for (const link of order.slice(order.indexOf(pivot.slice(0, -1)))) {
          const index = clip.parts.indexOf(link + side);
          if (index >= 0) joint.fromArray(matrices, row + index * 16).premultiply(turn).toArray(matrices, row + index * 16);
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
