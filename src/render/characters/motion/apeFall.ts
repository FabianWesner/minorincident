import type { BufferGeometry } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { framesPerClip, infectedClips } from '../crowdClipNames';
import { lowestVertex } from '../fallGround';
import { contact } from './packFalls';
import { puppet } from './slightAlpha';
import { turn } from './turnoutPoses';

/** Time, then angles over the standing pose (radians). Trunk: roll (+ onto the right shoulder), yaw, pitch (+ over backwards), how far
 * the pelvis drops back; chest and head pitch; then per side (left, right) arm out and arm pitch, elbow; thigh and knee. */
type Key = readonly number[];
const shot: readonly Key[] = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  // The blow throws the chest up and the fists off the road.
  [0.16, 0.05, 0.1, 0.5, 0.08, 0.12, 0.25, 0.25, 0.35, 0.3, 0.3, 0.7, 0.5, 0.1, -0.2, -0.2, -0.5],
  // He sits down hard, reaching behind him with the right arm.
  [0.38, 0.28, 0.2, 1.05, 0.3, 0.2, 0.1, 0.55, 0.9, 0.4, 0.75, -0.2, 0.2, 0.75, -1.0, 0.6, -1.1],
  // Over onto the right shoulder, legs in the air.
  [0.56, 0.62, 0.26, 1.62, 0.55, 0.3, -0.25, 0.7, 1.3, 0.3, 0.95, 0.5, 0.2, 0.75, -0.9, 0.5, -0.8],
  [0.68, 0.72, 0.28, 1.86, 0.62, 0.36, 0.2, 0.75, 1.15, 0.4, 1.05, 0.7, 0.2, 0.35, -0.8, 0.05, -0.55],
  // The left arm comes over last and drops across the chest; the knees fall to the side, clear of the road: back and shoulder carry him.
  [0.82, 0.84, 0.28, 1.78, 0.62, 0.34, 0.42, 0.35, 1.75, 0.7, 1.1, 0.75, 0.15, -0.02, -0.85, -0.2, -0.5],
  [0.92, 0.8, 0.28, 1.8, 0.62, 0.34, 0.34, 0.2, 1.65, 0.6, 1.12, 0.78, 0.15, 0.08, -0.8, -0.08, -0.5],
  [1, 0.8, 0.28, 1.8, 0.62, 0.34, 0.36, 0.18, 1.7, 0.62, 1.12, 0.78, 0.15, 0.04, -0.8, -0.1, -0.5],
];
function at(t: number): number[] {
  let i = 0;
  while (i < shot.length - 2 && shot[i + 1][0] <= t) i++;
  const a = shot[i],
    b = shot[i + 1],
    span = b[0] - a[0],
    u = (t - a[0]) / span;
  const slope = (k: number, c: number) => {
    if (!k || k === shot.length - 1) return 0;
    const before = (shot[k][c] - shot[k - 1][c]) / (shot[k][0] - shot[k - 1][0]),
      after = (shot[k + 1][c] - shot[k][c]) / (shot[k + 1][0] - shot[k][0]);
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  };
  return a.map(
    (v, c) =>
      v * (1 + 2 * u) * (1 - u) ** 2 +
      b[c] * u * u * (3 - 2 * u) +
      span * (slope(i, c) * u * (1 - u) ** 2 - slope(i + 1, c) * u * u * (1 - u)),
  );
}

/** Shot from the front the great ape goes over backwards: sits, rolls onto one shoulder and lets the heavy arms drop last. Its
 * shared row lay it on its face like every other fall. Runs once per loaded bake. */
export function poseApeFall(clip: CrowdClip, matrices: Float32Array, geometry: BufferGeometry): void {
  const first = infectedClips.indexOf('death-back') * framesPerClip,
    last = framesPerClip - 1;
  if (!clip.binds || !clip.parts.includes('foreArmL')) return;
  const rig = puppet(clip, matrices),
    stride = clip.parts.length * 16;
  rig.load(first);
  const standing = new Map([...rig.nodes].map(([name, node]) => [name, { q: node.quaternion.clone(), p: node.position.clone() }]));
  for (let f = 1; f <= last; f++) {
    const [, roll, yaw, pitch, back, chest, nod, outL, armL, bendL, outR, armR, bendR, thighL, kneeL, thighR, kneeR] = at(f / last);
    rig.load(first + f);
    for (const [name, node] of rig.nodes) {
      const rest = standing.get(name)!;
      node.quaternion.copy(rest.q);
      node.position.copy(rest.p);
    }
    const bend = (name: string, x: number, y: number, z: number) => rig.nodes.get(name)!.quaternion.premultiply(turn(x, y, z));
    bend('hip', roll, yaw, pitch);
    bend('torso', 0, 0, chest);
    bend('head', 0, 0, nod);
    bend('armL', outL, 0, armL);
    bend('foreArmL', 0, 0, bendL);
    bend('armR', -outR, 0, armR);
    bend('foreArmR', 0, 0, bendR);
    bend('legL', -0.1, 0, thighL);
    bend('shinL', 0, 0, kneeL);
    bend('legR', 0.1, 0, thighR);
    bend('shinR', 0, 0, kneeR);
    rig.nodes.get('hip')!.position.x -= back;
    rig.store(first + f);
  }
  const height = lowestVertex({ ...clip, matrices }, geometry);
  for (let f = 1; f <= last; f++) {
    const gap = contact - height(first + f);
    for (const [part, name] of clip.parts.entries()) if (name !== 'root') matrices[(first + f) * stride + part * 16 + 13] += gap;
  }
}
