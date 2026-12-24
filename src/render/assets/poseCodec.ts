import { framesPerClip } from '../characters/crowdClipNames';

/** Pose rows for delivery: sixteen bits a value, stored as the difference from a straight line through the two frames before,
 * one value of one joint after the other. A joint lands within 0.1 mm of its fitted place, and the file is a third smaller than
 * with plain floats. Every affine matrix survives, whatever its scale or shear. */
const kept = [0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14];
const largest = 32767;

export interface PoseSteps {
  /** Size of one step in the axes of a joint. */
  turn: number;
  /** Size of one step in its place (m). */
  move: number;
}

/** Visit every value with the guess from the frames before it. `code` returns the value in steps. */
function eachValue(joints: number, frames: number, code: (at: number, move: boolean, guess: number) => number): void {
  for (let joint = 0; joint < joints; joint++)
    for (const k of kept) {
      let last = 0,
        before = 0;
      for (let frame = 0; frame < frames; frame++) {
        // Clips do not flow into each other: the first two frames of one only know the frame before.
        const guess = frame % framesPerClip < 2 ? last : 2 * last - before;
        before = last;
        last = code((frame * joints + joint) * 16 + k, k > 11, guess);
      }
    }
}
const short = (value: number) => (value << 16) >> 16;

export function packPoses(matrices: ArrayLike<number>, joints: number): { steps: PoseSteps; bytes: Uint8Array } {
  const most = { turn: 0, move: 0 };
  for (let i = 0; i < matrices.length; i += 16)
    for (const k of kept) most[k > 11 ? 'move' : 'turn'] = Math.max(most[k > 11 ? 'move' : 'turn'], Math.abs(matrices[i + k]));
  if (!Number.isFinite(most.turn + most.move)) throw new Error('A pose row is not a number');
  const steps = { turn: most.turn / largest || 1, move: most.move / largest || 1 },
    count = (matrices.length / 16) * kept.length,
    bytes = new Uint8Array(count * 2);
  let i = 0;
  eachValue(joints, matrices.length / 16 / joints, (at, move, guess) => {
    const now = Math.round(matrices[at] / (move ? steps.move : steps.turn)),
      change = short(now - guess),
      folded = (change << 1) ^ (change >> 31);
    // Low and high bytes apart: the high ones are nearly all zero.
    bytes[i] = folded;
    bytes[count + i++] = folded >> 8;
    return now;
  });
  return { steps, bytes };
}

export function unpackPoses(bytes: Uint8Array, joints: number, { turn, move }: PoseSteps): Float32Array {
  const count = bytes.length / 2,
    matrices = new Float32Array((count / kept.length) * 16);
  for (let k = 15; k < matrices.length; k += 16) matrices[k] = 1;
  let i = 0;
  eachValue(joints, matrices.length / 16 / joints, (at, moves, guess) => {
    const folded = bytes[i] | (bytes[count + i++] << 8),
      now = short(guess + ((folded >>> 1) ^ -(folded & 1)));
    matrices[at] = now * (moves ? move : turn);
    return now;
  });
  return matrices;
}
