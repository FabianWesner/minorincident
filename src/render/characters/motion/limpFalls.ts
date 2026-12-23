import { Matrix4, Quaternion, Vector3, type BufferGeometry } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { alphaCrowdClips, framesPerClip, infectedClips } from '../crowdClipNames';
import { falls, lowestVertex } from '../fallGround';
import { lyingAt, restLimbs } from './restLimbs';
import { ease } from './pose';
import { settlePackFalls } from './packFalls';
import { puppet } from './slightAlpha';
import { pace } from './slackBody';

/** How deep (m) hair, cloth and flesh press into the road under a lying body. */
const give = 0.015;
const chains = [
  { chain: ['head'], limit: 1.1, sink: 0 },
  ...['L', 'R'].flatMap(s => [
    { chain: ['arm', 'foreArm', 'hand', 'weaponSocket'].map(n => n + s), limit: 0.7, sink: give },
    { chain: ['leg', 'shin', 'foot'].map(n => n + s), limit: 0.5, sink: give },
  ]),
];

/** Lay a falling body down (`limpFalls`), after `groundFalls` has set its trunk on the road: raised limbs come to rest,
 * a thick head of hair props the head up instead of sinking, and no blow or landing crosses its whole arc in one sample. */
export function settleLimpFalls(clip: CrowdClip, geometry: BufferGeometry, paced = false): void {
  const names: readonly string[] | undefined = [infectedClips, alphaCrowdClips].find(list => list.length * framesPerClip === clip.frames);
  if (!clip.limpFalls || !names || !clip.binds) return;
  const matrices = clip.matrices as Float32Array,
    stride = clip.parts.length * 16,
    rig = puppet(clip, matrices);
  const crumple = names.indexOf('death-crumple') * framesPerClip;
  if (clip.limpFalls === 'rolled' && crumple >= 0) {
    // Rolling over, the arms of the lying pose swap sides of the body in three samples. Let them ride on the chest instead.
    const arms = ['L', 'R'].flatMap(s => ['arm', 'foreArm', 'hand'].map(n => n + s)),
      take = (f: number) => {
        rig.load(crumple + f);
        return rig.pose(arms);
      };
    const [start, end] = [take(0), take(framesPerClip - 1)];
    for (let f = 1; f < framesPerClip - 1; f++) {
      rig.load(crumple + f);
      rig.blend(start, 1);
      rig.blend(end, ease(0.1, 0.7, f / (framesPerClip - 1)));
      rig.store(crumple + f);
    }
  }
  if (paced) for (const name of ['die', 'death-back', 'death-side', 'death-crumple', 'knockdown']) if (names.includes(name)) pace(rig, names.indexOf(name) * framesPerClip);
  restLimbs(clip, names, falls);
  const limbs = chains.map(({ chain, limit, sink }) => {
    const parts = chain.map(name => clip.parts.indexOf(name)).filter(i => i >= 0);
    return { parts, limit, sink, low: lowestVertex({ ...clip, headSink: 0 }, geometry, new Set(parts)) };
  });
  const body = lowestVertex(clip, geometry);
  const m = new Matrix4(),
    q = new Quaternion(),
    pivot = new Vector3(),
    axis = new Vector3(),
    at = new Vector3();
  // Big shoes hold the ankles up: let the shin down about the knee until the shoe rests.
  const shins = ['L', 'R'].map(s => {
    const parts = ['shin' + s, 'foot' + s].map(name => clip.parts.indexOf(name));
    return { parts, low: lowestVertex({ ...clip, headSink: 0 }, geometry, new Set([parts[1]])) };
  });
  const dropShoe = ({ parts, low }: (typeof shins)[number], frame: number, lying: number) => {
    const base = frame * stride,
      from = parts.map(part => matrices.slice(base + part * 16, base + part * 16 + 16));
    pivot.fromArray(from[0], 12);
    axis.fromArray(from[1], 12).sub(pivot);
    axis.set(axis.z, 0, -axis.x);
    if (low(frame) < 0.004 || axis.lengthSq() < 1e-6) return;
    axis.normalize();
    const turnTo = (angle: number) => {
      const turn = new Matrix4().makeRotationFromQuaternion(q.setFromAxisAngle(axis, angle)).setPosition(at.copy(pivot).negate().applyQuaternion(q).add(pivot));
      for (const [i, part] of parts.entries()) m.fromArray(from[i]).premultiply(turn).toArray(matrices, base + part * 16);
      return low(frame);
    };
    let a = 0,
      b = 1;
    for (let i = 0; i < 6; i++) {
      const middle = (a + b) / 2;
      if (turnTo(middle) > 0) a = middle;
      else b = middle;
    }
    turnTo(a * lying);
  };
  for (const name of falls) {
    const first = names.indexOf(name) * framesPerClip;
    if (first < 0) continue;
    for (let frame = first; frame < first + framesPerClip; frame++) {
      const lying = lyingAt(clip, frame);
      if (!lying) continue;
      for (const { parts, limit, sink, low } of limbs) {
        if (low(frame) >= -sink) continue;
        // Turn the chain about its upper joint, in the upright plane it points along.
        const root = frame * stride + parts[0] * 16,
          from = parts.map(part => matrices.slice(frame * stride + part * 16, frame * stride + part * 16 + 16));
        pivot.fromArray(matrices, root + 12);
        if (parts.length > 1) axis.fromArray(matrices, frame * stride + parts[2] * 16 + 12).sub(pivot);
        else axis.fromArray(matrices, root + 4);
        axis.set(-axis.z, 0, axis.x);
        if (axis.lengthSq() < 1e-6) continue;
        axis.normalize();
        const turnTo = (angle: number) => {
          m.makeRotationFromQuaternion(q.setFromAxisAngle(axis, angle)).setPosition(at.copy(pivot).negate().applyQuaternion(q).add(pivot));
          const turn = m.clone();
          for (const [i, part] of parts.entries()) m.fromArray(from[i]).premultiply(turn).toArray(matrices, frame * stride + part * 16);
          return low(frame);
        };
        let a = 0,
          b = limit;
        for (let i = 0; i < 6; i++) {
          const middle = (a + b) / 2;
          if (turnTo(middle) < -sink) a = middle;
          else b = middle;
        }
        turnTo(b * lying);
      }
      if (clip.limpFalls === 'shins' || clip.limpFalls === 'rolled') for (const side of shins) dropShoe(side, frame, lying);
    }
    if (name !== 'get-up') rig.soften(first, 1.3);
    // Halfway down, a boot or a hip can still swing through the road: lift the whole body by what is left.
    for (let frame = first; frame < first + framesPerClip; frame++) {
      const deficit = -give - body(frame);
      if (deficit > 0)
        for (let part = 0; part < clip.parts.length; part++)
          if (clip.parts[part] !== 'root') matrices[frame * stride + part * 16 + 13] += deficit;
    }
  }
  if (clip.limpFalls === 'pack' || clip.limpFalls === 'sprawled') settlePackFalls(clip, geometry, names);
}
