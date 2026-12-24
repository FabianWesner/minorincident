import { type BufferGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { framesPerClip } from '../crowdClipNames';
import { premultiplyRow, skinnedVertexMatrix } from '../skinnedCrowd';
import { ease } from './pose';
import type { ClothLayer } from './roadRest';
import { puppet } from './slightAlpha';

const last = framesPerClip - 1;
/** Farther above the lap than this a hand hovers; closer it already lies there by its own pose. */
const hover = 0.025;
/** Share of the hand's vertices that may press into the cloth. */
const soft = 0.2;
/** Places of the wrist along the thigh, from the hip: as far out as the arm reaches with a bent elbow. */
const places = [0.62, 0.54, 0.46, 0.38, 0.3];
/** Squares of the lap's height map. */
const cell = 0.03;
/** What hangs on the hip and stands higher than this over its joint is belly, belt or bag, not lap. */
const lapTop = 0.1;

/** The hand's own axes at rest: along the fingers and out of the palm, from the spread of its vertices. */
function handAxes(points: readonly number[], k: number) {
  const n = points.length / 3,
    mean = [0, 0, 0],
    spread = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ];
  points.forEach((v, i) => (mean[i % 3] += v / n));
  for (let i = 0; i < points.length; i += 3)
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) spread[a][b] += (points[i + a] - mean[a]) * (points[i + b] - mean[b]);
  const main = (m: number[][], from: Vector3) => {
    const v = from;
    for (let i = 0; i < 60; i++) v.set(...(m.map(r => r[0] * v.x + r[1] * v.y + r[2] * v.z) as [number, number, number])).normalize();
    return v;
  };
  // At rest the arm hangs: the fingers point down, the palm faces the thigh or backwards.
  const fingers = new Vector3(...(mean as [number, number, number])).normalize();
  const trace = spread[0][0] + spread[1][1] + spread[2][2];
  const thin = spread.map((r, a) => r.map((v, b) => (a === b ? trace : 0) - v + -2 * trace * fingers.getComponent(a) * fingers.getComponent(b)));
  const palm = main(thin.map((r, a) => r.map((v, b) => v + (a === b ? 2 * trace : 0))), new Vector3(-0.6, 0.1, -0.8 * k).normalize());
  palm.addScaledVector(fingers, -palm.dot(fingers)).normalize();
  if (palm.x * -0.6 + palm.z * -0.8 * k < 0) palm.negate();
  return new Matrix4().makeBasis(fingers, palm, fingers.clone().cross(palm)).transpose();
}

/**
 * Seated, both hands lie on the thighs. Measured on the drawn body (its skinned surface; `points`: vertices per
 * joint in its own frame), so thick trousers, skirts, aprons and short arms all find their own lap. Hands that already rest are left alone.
 */
export function restHandsOnLap(clip: CrowdClip, matrices: Float32Array, geometry: BufferGeometry, names: readonly string[], points: readonly number[][], cloth?: ClothLayer): void {
  const rig = puppet(clip, matrices),
    size = clip.parts.length * 16,
    v = new Vector3(),
    hip = clip.parts.indexOf('hip'),
    lap = new Map<number, number>();
  const { position, _skin: skin } = geometry.attributes,
    parts = geometry.getAttribute('_parts'),
    pose = new Float32Array(size),
    blended = new Float32Array(16);
  const square = (x: number, z: number) => Math.round(x / cell) * 4096 + Math.round(z / cell);
  /** Height map of the thigh and of the cloth that hangs over it. */
  const chart = (row: number, thigh: number, over: readonly number[]) => {
    lap.clear();
    premultiplyRow(matrices, pose, clip.binds!, row * size, clip.parts.length, 0);
    const ceiling = matrices[row * size + thigh * 16 + 13] + lapTop;
    for (const i of over) {
      const m = skinnedVertexMatrix(clip, row * size, parts as never, skin as never, i, blended, pose),
        x = position.getX(i),
        y = position.getY(i),
        z = position.getZ(i),
        h = m[1] * x + m[5] * y + m[9] * z + m[13];
      if (h > ceiling && parts.getX(i) === hip) continue;
      const at = square(m[0] * x + m[4] * y + m[8] * z + m[12], m[2] * x + m[6] * y + m[10] * z + m[14]);
      lap.set(at, Math.max(lap.get(at) ?? -Infinity, h));
    }
  };
  /** Height of the palm over the lap, and how much of the hand is above it. A thumb, a cuff or a crease may press in. */
  const height = (hand: readonly number[], frame: Matrix4) => {
    const gaps: number[] = [];
    for (let i = 0; i < hand.length; i += 3) {
      v.set(hand[i], hand[i + 1], hand[i + 2]).applyMatrix4(frame);
      const top = lap.get(square(v.x, v.z));
      if (top !== undefined) gaps.push(v.y - top);
    }
    gaps.sort((a, b) => a - b);
    return { gap: gaps[Math.floor(gaps.length * soft)] ?? 0, share: (gaps.length * 3) / hand.length };
  };
  for (const [j, arm] of rig.arms.entries()) {
    const side = 'LR'[j],
      k = j ? 1 : -1,
      hand = points[clip.parts.indexOf('hand' + side)];
    if (!hand?.length) continue;
    const axes = handAxes(hand, k),
      thigh = clip.parts.indexOf('leg' + side),
      // A sheet over both thighs counts for one of them, or for the socket it hangs on.
      bearing = ['legL', 'legR', 'hip', 'backpackSocket'].map(part => clip.parts.indexOf(part)),
      over: number[] = [];
    for (let i = 0; i < position.count; i++) if (bearing.includes(parts.getX(i)) && parts.getW(i) < 1024) over.push(i);
    for (const [index, name] of names.entries()) {
      if (!/^npc-(sit|stand-up)/.test(name)) continue;
      const first = index * framesPerClip,
        // The clip's own seated end decides for all of its rows.
        seated = name === 'npc-sit-down' ? first + last : first;
      rig.load(seated);
      chart(seated, thigh, over);
      const now = height(hand, arm.end.matrixWorld);
      if (now.share > 0.3 && Math.abs(now.gap) < hover) continue;
      const reach = (arm.middle.position.length() + arm.end.position.length()) * 0.94;
      const facing = new Quaternion(),
        frame = new Matrix4(),
        unit = new Vector3();
      const goalAt = (share: number) => {
        const hip = rig.at('leg' + side),
          along = rig.at('shin' + side).sub(hip),
          goal = along.clone().multiplyScalar(share).add(hip);
        // Fingers down the thigh and a little inwards, palm on it.
        along.normalize().add(new Vector3(0, -0.12, -0.2 * k)).normalize();
        const down = new Vector3(0, -1, 0).addScaledVector(along, along.y).normalize();
        frame.makeBasis(along, down, along.clone().cross(down)).multiply(axes);
        facing.setFromRotationMatrix(frame);
        frame.compose(goal, facing, unit.setFromMatrixScale(arm.end.matrixWorld));
        const { gap } = height(hand, frame);
        goal.y -= gap;
        return goal;
      };
      const share = places.find(s => goalAt(s).distanceTo(rig.at('arm' + side)) < reach) ?? places[places.length - 1];
      const moving = name === 'npc-sit-down' || name === 'npc-stand-up';
      let goal: Vector3 | undefined;
      for (let f = 0; f <= last; f++) {
        const t = f / last,
          weight = name === 'npc-sit-down' ? ease(0.6, 1, t) : name === 'npc-stand-up' ? 1 - ease(0, 0.4, t) : 1;
        if (!weight) continue;
        rig.load(first + f);
        // A seated body keeps its legs still, so its lap is measured once.
        if (moving || !goal) {
          chart(first + f, thigh, over);
          goal = goalAt(share);
        }
        arm.solve(goal, new Vector3(-0.8, -0.1, 0.8 * k), facing, weight, true);
        rig.store(first + f);
        // The sheet's joint is sheared, which the rig cannot keep.
        cloth?.(matrices, (first + f) * size);
      }
    }
  }
}
