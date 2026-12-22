import { Euler, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { alphaCrowdClips, framesPerClip } from '../crowdClipNames';
import { LimbIK } from '../LimbIK';
import { ease, pulse, tau } from './pose';

/**
 * Pose pass for a slight Alpha. The shared clips are authored for upright donors with straight limbs, while the Alpha
 * rig rests hunched on bent knees: her crawl stands up, her falls end with the forearms in the air, and her blows cover
 * their whole arc in two samples. Rows keep their timing. Runs once per loaded bake.
 */
const parents: Record<string, string> = { torso: 'hip', head: 'torso', backpackSocket: 'torso' };
for (const feature of ['Smile', 'Voice', 'Chin', 'Lids', 'Brows']) parents['grove' + feature] = 'head';
for (const s of ['L', 'R'])
  Object.assign(parents, {
    ['arm' + s]: 'torso',
    ['foreArm' + s]: 'arm' + s,
    ['hand' + s]: 'foreArm' + s,
    ['weaponSocket' + s]: 'hand' + s,
    ['leg' + s]: 'hip',
    ['shin' + s]: 'leg' + s,
    ['foot' + s]: 'shin' + s,
  });
/** Width in samples of the easing spread over each blow. The contact sample stays the peak. */
const blows: Record<string, number> = {
  swing: 1.5,
  flung: 1.3,
  'stagger-left': 1.2,
  'stagger-right': 1.2,
  'alpha-slam': 1.2,
  'alpha-heave': 1.2,
  'alpha-strike': 0.6,
};
const gaits = /^(walk|run|shamble|infected-(frail|lurch|run|sprint))$/;
const stances = /^(idle|infected-idle|infected-search)$/;
const Z = new Vector3(0, 0, 1);

export function poseSlightAlpha(clip: CrowdClip, matrices: Float32Array): void {
  const rig = puppet(clip, matrices);
  for (const [clipIndex, name] of alphaCrowdClips.entries()) {
    const first = clipIndex * framesPerClip;
    if (first >= clip.frames) break;
    if (blows[name]) rig.soften(first, blows[name]);
    const guard = gaits.test(name) ? 0.62 : stances.test(name) ? 0.8 : 0;
    rig.load(first + framesPerClip - 1);
    const stand = ['L', 'R'].map(s => ({ at: rig.at('foot' + s), facing: rig.facing('foot' + s) }));
    for (let f = 0; f < framesPerClip; f++) {
      const t = f / (framesPerClip - 1);
      if (name === 'crawl') {
        crawl(rig, t);
        rig.store(first + f);
      } else if (guard) {
        rig.load(first + f);
        raise(rig, t, guard, name);
        rig.store(first + f);
      } else if (name === 'get-up') {
        rig.load(first + f);
        settle(rig, 1 - ease(0.1, 0.38, t), 1 - ease(0.02, 0.22, t));
        rise(rig, t, stand);
        rig.store(first + f);
      } else {
        const slack = /^(knockdown|die)$/.test(name)
          ? ease(0.42, 0.86, t)
          : /^(flung|infection-collapse)$/.test(name)
            ? ease(0.5, 0.92, t)
            : name === 'infection-rise'
              ? 1 - ease(0, 0.3, t)
              : 0;
        if (!slack) continue;
        rig.load(first + f);
        settle(rig, slack);
        rig.store(first + f);
      }
    }
  }
}

export type Rig = ReturnType<typeof puppet>;
const target = new Vector3(),
  pole = new Vector3(),
  turn = new Quaternion(),
  angles = new Euler(0, 0, 0, 'YXZ');

/** Both claws come up in front of the chest, elbows low. The gait still swings them. */
function raise(rig: Rig, t: number, weight: number, name: string) {
  const beat = t * tau,
    stride = gaits.test(name) ? 1 : 0.25;
  if (gaits.test(name)) {
    // Throw the shoulders over the loaded foot.
    const heavy = /shamble|frail/.test(name) ? 0.13 : 0.07;
    const torso = rig.nodes.get('torso')!;
    torso.quaternion.multiply(turn.setFromEuler(angles.set(heavy * Math.sin(beat - 0.3), heavy * 0.8 * Math.cos(beat), 0)));
    torso.updateMatrixWorld(true);
  }
  const chest = rig.at('torso');
  for (const [i, arm] of rig.arms.entries()) {
    const k = i === 0 ? -1 : 1,
      swing = Math.sin(beat - 0.5) * k * stride;
    target.set(chest.x + 0.43 + 0.1 * swing, chest.y + (k < 0 ? 0.27 : 0.2) + 0.05 * swing + 0.018 * Math.cos(beat * 2), chest.z + k * 0.5);
    // A shamble drags one arm. A run pumps.
    const drag = /shamble|frail/.test(name);
    const limp = drag && k > 0;
    if (limp) target.set(chest.x + 0.1 + 0.12 * swing, 0.84 + 0.03 * Math.cos(beat * 2), chest.z + 0.44);
    const w = drag ? 0.88 : weight * (/run|sprint/.test(name) ? 0.75 : 1);
    target.lerpVectors(rig.at('hand' + 'LR'[i]), target, w);
    pole.set(-0.35, -1, k * 0.55);
    // Fingers up, palms ahead.
    turn.setFromEuler(angles.set(k * (0.2 + 0.1 * swing), -k * 0.35, (limp ? -0.9 : 0.95) + 0.16 * Math.sin(beat - 1.2 + i)));
    arm.solve(target, pole, turn, w, true);
  }
}

/** Push up off one palm, draw both feet under the body, then straighten. */
function rise(rig: Rig, t: number, stand: { at: Vector3; facing: Quaternion }[]) {
  const push = pulse(0.03, 0.2, 0.46, t),
    plant = ease(0.1, 0.28, t);
  const hip = rig.at('hip');
  target.set(hip.x - 0.34, 0.09, hip.z - 0.5).lerp(rig.at('handL'), 1 - push);
  pole.set(-0.6, 0.6, -1);
  rig.arms[0].solve(target, pole, rig.facing('handL'), push, true);
  for (const [i, leg] of rig.legs.entries()) {
    // The second foot follows the first.
    const w = i ? plant : ease(0.17, 0.36, t);
    target.lerpVectors(rig.at('foot' + 'LR'[i]), stand[i].at, w);
    pole.set(1, 0.3, i ? 0.35 : -0.35);
    leg.solve(target, pole, rig.facing('foot' + 'LR'[i]).slerp(stand[i].facing, w), w, true);
  }
}

/** On knees and palms. One knee and the opposite hand travel together. */
function crawl(rig: Rig, t: number) {
  const beat = t * tau;
  rig.rest();
  const { nodes } = rig;
  const hip = nodes.get('hip')!,
    torso = nodes.get('torso')!,
    head = nodes.get('head')!;
  hip.position.set(-0.12, 0.49 + 0.01 * Math.cos(beat * 2), 0.03 * Math.sin(beat));
  hip.rotation.set(0.07 * Math.sin(beat), 0.1 * Math.cos(beat), -0.92, 'YXZ');
  torso.rotation.set(-0.09 * Math.sin(beat), -0.17 * Math.cos(beat), 0.16, 'YXZ');
  head.rotation.set(0.16 + 0.05 * Math.sin(beat), 0.13 * Math.sin(beat - 0.6), 0.86 + 0.05 * Math.cos(beat * 2), 'YXZ');
  hip.updateMatrixWorld(true);
  for (const [i, arm] of rig.arms.entries()) {
    const k = i === 0 ? -1 : 1,
      { reach, lift } = step((t + 0.5 * i) % 1);
    target.set(0.6 + 0.12 * reach, 0.145 + 0.12 * lift, k * (0.34 + 0.05 * lift));
    pole.set(-0.7, 0.35, k);
    turn.setFromAxisAngle(Z, -0.05 - 0.35 * lift);
    arm.solve(target, pole, turn, 1, true);
  }
  for (const [i, leg] of rig.legs.entries()) {
    const k = i === 0 ? -1 : 1,
      { reach, lift } = step((t + 0.5 + 0.5 * i) % 1);
    // The ankle trails its knee.
    target.set(-0.46 + 0.12 * reach, 0.2 + 0.03 * lift, k * 0.25);
    pole.set(0.5, -1, k * 0.25);
    // The shoe trails on its instep.
    turn.setFromAxisAngle(Z, -1.8 + 0.1 * lift);
    leg.solve(target, pole, turn, 1, true);
  }
}

/** Travel (-1 back, 1 ahead) and clearance of a limb that carries weight for 60 % of the cycle. */
function step(phase: number) {
  const swing = phase > 0.6;
  return { reach: swing ? -1 + 2 * ease(0.6, 1, phase) : 1 - (2 * phase) / 0.6, lift: swing ? pulse(0.6, 0.8, 1, phase) : 0 };
}

/** A spent body gives in to the road: arms fall open, legs slide out and the back lands. */
function settle(rig: Rig, slack: number, legs = slack) {
  const hip = rig.at('hip'),
    chest = rig.at('torso');
  const along = target.subVectors(chest, hip).setY(0).normalize().clone();
  const across = new Vector3().crossVectors(along, new Vector3(0, 1, 0));
  const floor = Math.min(hip.y, chest.y) - 0.12;
  for (const [i, arm] of rig.arms.entries()) {
    const shoulder = rig.at('arm' + 'LR'[i]),
      out = Math.sign(target.subVectors(shoulder, chest).dot(across)) || 1;
    target
      .copy(shoulder)
      .addScaledVector(across, out * (i ? 0.44 : 0.36))
      .addScaledVector(along, i ? -0.3 : 0.24)
      .setY(floor + 0.05);
    target.lerpVectors(rig.at('hand' + 'LR'[i]), target, slack);
    pole
      .copy(across)
      .multiplyScalar(out)
      .addScaledVector(along, i ? 0.5 : -0.5)
      .setY(0.15);
    arm.solve(target, pole, rig.facing('hand' + 'LR'[i]), slack, true);
  }
  for (const [i, leg] of rig.legs.entries()) {
    const joint = rig.at('leg' + 'LR'[i]),
      out = Math.sign(target.subVectors(joint, hip).dot(across)) || 1;
    target
      .copy(joint)
      .addScaledVector(along, i ? -0.76 : -0.66)
      .addScaledVector(across, out * (i ? 0.1 : 0.2))
      .setY(floor + 0.1);
    target.lerpVectors(rig.at('foot' + 'LR'[i]), target, legs);
    pole
      .copy(across)
      .multiplyScalar(out)
      .setY(i ? 0.9 : 0.35);
    leg.solve(target, pole, rig.facing('foot' + 'LR'[i]), legs * 0.85, true);
  }
}

/** The bake's joint rows as a posable hierarchy. */
export function puppet(clip: CrowdClip, matrices: Float32Array) {
  const { parts } = clip,
    size = parts.length * 16;
  const bind = parts.map((_, i) => new Matrix4().fromArray(clip.binds!, i * 16).invert());
  const nodes = new Map<string, Object3D>(parts.filter(n => n === 'hip' || parents[n]).map(n => [n, new Object3D()]));
  for (const [name, node] of nodes) nodes.get(parents[name])?.add(node);
  // Parents before children.
  const order = [...nodes.keys()].sort((a, b) => depth(a) - depth(b));
  const world = new Matrix4(),
    inverse = new Matrix4(),
    unit = new Vector3();
  function adopt(name: string, matrix: Matrix4) {
    const node = nodes.get(name)!,
      parent = nodes.get(parents[name]);
    if (parent) world.multiplyMatrices(inverse.copy(parent.matrixWorld).invert(), matrix);
    else world.copy(matrix);
    world.decompose(node.position, node.quaternion, node.scale);
    node.updateMatrix();
    node.matrixWorld.copy(matrix);
  }
  const row = new Matrix4();
  const limb = (a: string, b: string, c: string) =>
    ['L', 'R'].map(s => new LimbIK(nodes.get(a + s)!, nodes.get(b + s)!, nodes.get(c + s)!));
  const load = (frame: number) => {
    for (const name of order) adopt(name, row.fromArray(matrices, frame * size + parts.indexOf(name) * 16).clone());
  };
  const store = (frame: number) => {
    nodes.get('hip')!.updateMatrixWorld(true);
    for (const name of order) nodes.get(name)!.matrixWorld.toArray(matrices, frame * size + parts.indexOf(name) * 16);
  };
  /** Spread each joint's motion over its neighbouring samples. Both ends hold. */
  function soften(first: number, width: number) {
    const samples = Array.from({ length: framesPerClip }, (_, f) => {
      load(first + f);
      return order.map(name => ({ p: nodes.get(name)!.position.clone(), q: nodes.get(name)!.quaternion.clone() }));
    });
    const reach = Math.ceil(width * 2.5);
    for (let f = 0; f < framesPerClip; f++) {
      const span = Math.min(reach, f, framesPerClip - 1 - f);
      for (const [j, name] of order.entries()) {
        const node = nodes.get(name)!,
          centre = samples[f][j].q;
        const q = new Quaternion(0, 0, 0, 0),
          p = new Vector3();
        let total = 0;
        for (let d = -span; d <= span; d++) {
          const w = Math.exp((-d * d) / (2 * width * width)),
            s = samples[f + d][j],
            sign = s.q.dot(centre) < 0 ? -w : w;
          q.set(q.x + s.q.x * sign, q.y + s.q.y * sign, q.z + s.q.z * sign, q.w + s.q.w * sign);
          p.addScaledVector(s.p, w);
          total += w;
        }
        node.quaternion.copy(q.normalize());
        node.position.copy(p.divideScalar(total));
      }
      store(first + f);
    }
  }
  return {
    nodes,
    arms: limb('arm', 'foreArm', 'hand'),
    legs: limb('leg', 'shin', 'foot'),
    load,
    store,
    soften,
    rest() {
      for (const name of order) adopt(name, bind[parts.indexOf(name)]);
      for (const name of order) nodes.get(name)!.quaternion.identity();
    },
    at: (name: string) => new Vector3().setFromMatrixPosition(nodes.get(name)!.matrixWorld),
    facing(name: string) {
      const q = new Quaternion();
      nodes.get(name)!.matrixWorld.decompose(new Vector3(), q, unit);
      return q;
    },
  };
}
function depth(name: string): number {
  return parents[name] ? 1 + depth(parents[name]) : 0;
}
