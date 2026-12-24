import { Quaternion, Vector3, type BufferGeometry } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { alphaCrowdClips, framesPerClip } from '../crowdClipNames';
import { lowestVertex } from '../fallGround';
import { held, joints, strike, type Key, type Shoe, type Stance } from './slackBody';
import { puppet, type Rig } from './slightAlpha';

/**
 * The leap, the ground slam and the throw of every Alpha built like a person. The whole body does the work: knees and hips load, the legs
 * throw it, the trunk leads and the arms follow. The curve runs through every key without a stop. Runs once per loaded bake.
 */
const last = framesPerClip - 1;
type Move = Key & { /** Height of the lowest point over the road (m). */ lift?: number };
const stood = (feet: readonly number[], pitch = 0, heel = 0, stride = 0): [Shoe, Shoe] => [
  [feet[0] + stride, heel, pitch],
  [feet[1] - stride, heel, pitch],
];

/** Rows 9.2 to 18.4 are the flight (AlphaMoves plays them by the ground covered): he springs off his toes with the legs trailing,
 * draws the knees up over the top, swings the shoes through and gives way over them. Row 5 is the crouch in which a leaper waits. */
const pounce = (feet: readonly number[]): Move[] => [
  { at: 5, y: 0.72, x: -0.07, lean: 0.38, curl: 0.12, nod: 0.42, shoes: stood(feet), hands: [[0.5, 0.18, 0.5], [0.46, 0.1, 0.46]] },
  { at: 7.4, y: 0.52, x: -0.14, lean: 0.76, curl: 0.22, nod: 0.75, shoes: stood(feet, -0.35, 0.05), hands: [[0.02, -0.3, 0.6], [-0.02, -0.26, 0.62]] },
  { at: 9.2, y: 0.82, x: 0.08, lean: 0.62, curl: 0, nod: 0.6, shoes: stood(feet, -0.75, 0.12), hands: [[0.5, 0.1, 0.5], [0.46, 0.2, 0.5]] },
  { at: 10.8, y: 1, x: 0.08, lean: 0.85, curl: -0.16, nod: 0.75, air: true, lift: 0.27, shoes: [[-0.66, -0.4, -1.25], [-0.5, -0.52, -1.1]], hands: [[0.66, 0.34, 0.4], [0.62, 0.42, 0.38]] },
  { at: 13.6, y: 1, x: 0.06, lean: 0.92, curl: 0.18, nod: 0.75, air: true, lift: 0.5, shoes: [[-0.34, -0.36, -1.0], [-0.06, -0.4, -0.7]], hands: [[0.62, 0.2, 0.52], [0.6, 0.36, 0.5]] },
  { at: 16.4, y: 1, x: 0.02, lean: 0.5, curl: 0.24, nod: 0.5, air: true, lift: 0.3, shoes: [[0.16, -0.5, 0.1], [0.3, -0.46, 0.2]], hands: [[0.6, 0.2, 0.56], [0.62, 0.32, 0.54]] },
  { at: 18.4, y: 0.72, x: -0.04, lean: 0.6, curl: 0.24, nod: 0.5, shoes: stood(feet, 0, 0, 0.05), hands: [[0.6, -0.04, 0.46], [0.58, 0.04, 0.46]] },
  { at: 20, y: 0.5, x: -0.04, lean: 0.95, curl: 0.38, nod: 0.6, shoes: stood(feet, 0, 0, 0.05), hands: [[0.46, -0.34, 0.4], [0.5, -0.28, 0.38]] },
];
/** Row 12.65 is the end of the warning, 14.7 the blow (AlphaMoves). */
const slam = (feet: readonly number[]): Move[] => [
  { at: 4, y: 0.66, x: -0.08, lean: 0.5, curl: 0.14, nod: 0.45, shoes: stood(feet), hands: [[0.34, -0.3, 0.42], [0.32, -0.28, 0.42]] },
  { at: 8.8, y: 0.93, x: 0.02, lean: -0.1, curl: -0.14, nod: 0.05, shoes: stood(feet, -0.3, 0.05), hands: [[0.14, 0.86, 0.24], [0.14, 0.86, 0.24]] },
  { at: 10.7, y: 0.9, x: -0.02, lean: -0.16, curl: -0.24, nod: 0.12, shoes: stood(feet, -0.36, 0.06), hands: [[0.02, 0.86, 0.22], [0.02, 0.86, 0.22]] },
  // Hips and trunk lead; the fists are over the brow by now, so the blow gathers speed instead of dropping within two rows.
  { at: 12.65, y: 0.77, x: -0.07, lean: 0.32, curl: -0.02, nod: 0.3, shoes: stood(feet, -0.16, 0.025), hands: [[0.4, 0.58, 0.23], [0.4, 0.58, 0.23]] },
  { at: 14.7, y: 0.58, x: -0.12, lean: 0.86, curl: 0.3, nod: 0.6, shoes: stood(feet), hands: [[0.54, -0.33, 0.26], [0.54, -0.33, 0.26]] },
  { at: 16.2, y: 0.55, x: -0.12, lean: 0.92, curl: 0.36, nod: 0.66, shoes: stood(feet), hands: [[0.5, -0.31, 0.28], [0.5, -0.31, 0.28]] },
  { at: 19, y: 0.66, x: -0.07, lean: 0.66, curl: 0.24, nod: 0.5, shoes: stood(feet), hands: [[0.4, -0.24, 0.36], [0.42, -0.16, 0.36]] },
];
/** Row 13.8 is the end of the warning, 16.6 the throw. He digs the load out of the ground with his legs, straightens under it and
 * puts hips, chest and arms behind it one after the other. */
const heave = (feet: readonly number[]): Move[] => [
  { at: 4.4, y: 0.58, x: -0.14, lean: 0.86, curl: 0.3, nod: 0.6, shoes: stood(feet), hands: [[0.44, -0.36, 0.34], [0.44, -0.36, 0.34]] },
  { at: 6.6, y: 0.62, x: -0.12, lean: 0.66, curl: 0.24, nod: 0.5, shoes: stood(feet), hands: [[0.42, -0.2, 0.32], [0.42, -0.2, 0.32]] },
  { at: 11, y: 0.92, x: 0.02, lean: -0.06, curl: -0.14, nod: 0.04, shoes: stood(feet), hands: [[0.14, 0.86, 0.28], [0.14, 0.86, 0.28]] },
  { at: 12.4, y: 0.8, x: -0.1, lean: -0.1, curl: -0.3, nod: 0.12, shoes: stood(feet), hands: [[-0.04, 0.84, 0.26], [-0.04, 0.84, 0.26]] },
  { at: 13.8, y: 0.78, x: -0.05, lean: 0.06, curl: -0.22, nod: 0.18, shoes: stood(feet, -0.06, 0.01), hands: [[0.06, 0.86, 0.26], [0.06, 0.86, 0.26]] },
  { at: 16.6, y: 0.74, x: 0.08, lean: 0.62, curl: 0.2, nod: 0.45, shoes: stood(feet, -0.2, 0.03), hands: [[0.68, 0.14, 0.24], [0.68, 0.14, 0.24]] },
  { at: 18.4, y: 0.7, x: 0.04, lean: 0.82, curl: 0.36, nod: 0.55, shoes: stood(feet, -0.1, 0.015), hands: [[0.52, -0.26, 0.3], [0.52, -0.26, 0.3]] },
];

const target = new Vector3(),
  pole = new Vector3();
type Beat = { at: number; stance: Stance; planted: boolean; lift: number };

/** Monotone cubic through the values `of` each key: no stop at a key, no overshoot. */
function through(keys: readonly Beat[], f: number, of: (k: number) => number): number {
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1].at <= f) i++;
  const span = keys[i + 1].at - keys[i].at,
    u = Math.min(1, (f - keys[i].at) / span),
    slope = (k: number) => {
      if (!k || k === keys.length - 1) return 0;
      const before = (of(k) - of(k - 1)) / (keys[k].at - keys[k - 1].at),
        after = (of(k + 1) - of(k)) / (keys[k + 1].at - keys[k].at);
      return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
    };
  return (
    of(i) * (1 + 2 * u) * (1 - u) ** 2 + of(i + 1) * u * u * (3 - 2 * u) + span * (slope(i) * u * (1 - u) ** 2 - slope(i + 1) * u * u * (1 - u))
  );
}

function play(rig: Rig, first: number, keys: readonly Beat[], low: (frame: number, soles: boolean) => number): void {
  const hip = rig.nodes.get('hip')!;
  const spots = keys.map(({ stance }) => {
    rig.rest();
    hip.position.copy(stance.at);
    rig.blend(stance.pose, 1);
    return ['L', 'R'].map(s => ({ at: rig.at('foot' + s), facing: rig.facing('foot' + s) }));
  });
  const vector = (f: number, of: (k: number) => Vector3) => new Vector3(...([0, 1, 2] as const).map(c => through(keys, f, k => of(k).getComponent(c))));
  // Neighbouring keys turn the short way round.
  const turns = (of: (k: number) => Quaternion) => {
    const near = keys.map((_, k) => of(k).clone());
    for (let k = 1; k < near.length; k++) if (near[k].dot(near[k - 1]) < 0) near[k].set(-near[k].x, -near[k].y, -near[k].z, -near[k].w);
    return (f: number) => new Quaternion(...(['x', 'y', 'z', 'w'] as const).map(c => through(keys, f, k => near[k][c]))).normalize();
  };
  const course = new Map(joints.map(name => [name, turns(k => keys[k].stance.pose.get(name)!)])),
    soles = [0, 1].map(i => turns(k => spots[k][i].facing));
  for (let f = 0; f <= last; f++) {
    const next = Math.max(1, keys.findIndex(({ at }) => at >= f)),
      planted = keys[next - 1].planted && keys[next].planted;
    rig.rest();
    hip.position.copy(vector(f, k => keys[k].stance.at));
    rig.blend(new Map([...course].map(([name, at]) => [name, at(f)])), 1);
    if (planted)
      for (const [i, leg] of rig.legs.entries()) {
        target.copy(vector(f, k => spots[k][i].at));
        pole.set(1, 0.4, i ? 0.35 : -0.35);
        leg.solve(target, pole, soles[i](f), 1, true);
      }
    // On his feet he stands on the soles; in the air the lowest point follows the arc.
    hip.position.y += through(keys, f, k => keys[k].lift) - low(first + f, planted);
    rig.store(first + f);
  }
}

export function poseAlphaSpecials(clip: CrowdClip, matrices: Float32Array, geometry: BufferGeometry, names: readonly string[] = alphaCrowdClips): void {
  if (names.length * framesPerClip > clip.frames) return;
  const rig = puppet(clip, matrices),
    lowest = (parts: string[]) => lowestVertex({ ...clip, matrices }, geometry, new Set(parts.map(name => clip.parts.indexOf(name)).filter(i => i >= 0))),
    body = lowest(joints),
    shoes = lowest(['footL', 'footR']);
  const low = (frame: number, soles: boolean) => {
    rig.store(frame);
    return (soles ? shoes : body)(frame);
  };
  rig.load(names.indexOf('infected-idle') * framesPerClip);
  const stand: Beat = { at: 0, stance: held(rig), planted: true, lift: 0 },
    feet = ['L', 'R'].map(s => rig.at('foot' + s)),
    floor = Math.min(feet[0].y, feet[1].y);
  for (const [name, move] of [['alpha-pounce', pounce], ['alpha-slam', slam], ['alpha-heave', heave]] as const) {
    const beats = move(feet.map(foot => foot.x)).map((key): Beat => ({ at: key.at, stance: strike(rig, key, floor), planted: !key.air, lift: key.lift ?? 0 }));
    play(rig, names.indexOf(name) * framesPerClip, [stand, ...beats, { ...stand, at: last }], low);
  }
}
