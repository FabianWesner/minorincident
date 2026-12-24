import { Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import { ease, pulse } from './motion/pose';
import type { CharacterRig } from './rig';
import type { CrowdLayers } from './CrowdLocomotion';
import type { GaitStyle } from './GaitStyle';

const X = new Vector3(1, 0, 0),
  Y = new Vector3(0, 1, 0),
  Z = new Vector3(0, 0, 1);
const turn = new Quaternion(),
  wrist = new Vector3();

/** Hip-to-head limit: the fitted chest already pitches about 32 degrees forward in bind space. */
export const heavyLean = (50 * Math.PI) / 180;
/** Metres per second above which the heavy body is fully running. */
const runs = (speed: number) => Math.max(0, Math.min(1, (speed - 1.5) / 1.5));
/** Step cycles per second of the broad boss body. */
export const heavyCadence = (speed: number) => 1.05 + (2.2 - 1.05) * runs(speed);
/** The smaller broad Alpha has shorter legs than the Mega: fewer, longer running steps keep him heavy, quicker ones the faster he goes. */
const alphaPace = (speed: number) => (1 - 0.28 * runs(speed)) * (1 + 0.09 * Math.max(0, Math.min(2, speed - 4.2)));
export const alphaCadence = (speed: number) => heavyCadence(speed) * alphaPace(speed);
/** Cycles per second of the ram (alpha.charge). */
export const chargeCadence = 3.9;
/** After heavyGait: slow his run and drop the pelvis onto each contact. */
export function alphaStride(style: GaitStyle, speed: number, phase: number, standing: number): void {
  const run = runs(speed);
  // His boots stand under the shoulders, not outside them.
  style.widen! *= 0.35;
  style.kneeOut! *= 0.6;
  if (!run) return;
  style.stepRate = alphaCadence(speed);
  // He picks his boots up instead of shuffling.
  style.knee! += 0.22 * run;
  style.maxLift! += 0.06 * run;
  style.pelvisHeight! -= 0.05 * run * standing * (0.5 + 0.5 * Math.cos((phase - 0.09) * Math.PI * 4));
}

/** How each locomotion clip carries the body: extra forward lean, fists up (+) or trailing (-), limp and arm swing. */
const carriage: Record<string, { lean: number; fists: number; back: number; limp: number; swing: number }> = {
  run: { lean: -0.1, fists: 0.75, back: 0, limp: 0, swing: 1.25 },
  'infected-run': { lean: 0.08, fists: 0, back: 0, limp: 0, swing: 1.5 },
  'infected-sprint': { lean: 0.3, fists: -0.45, back: 0.5, limp: 0, swing: 0.7 },
  'infected-frail': { lean: 0.02, fists: -0.55, back: 0, limp: 1, swing: 0.6 },
  'infected-lurch': { lean: 0.14, fists: 0.25, back: 0, limp: 0.55, swing: 1 },
  shamble: { lean: 0.06, fists: -0.7, back: 0, limp: 0.6, swing: 0.5 },
};
const plain = { lean: 0, fists: 0, back: 0, limp: 0, swing: 1 };

/** Refit the shared zombie clips to a broad, heavy body: a deep squat, long low
 * steps and flat shoe plants, with the pelvis sinking onto each landing foot. */
export function heavyGait(
  layers: CrowdLayers,
  style: GaitStyle,
  speed: number,
  moving: boolean,
  phase: number,
  standing: number,
  clip = '',
): void {
  const run = runs(speed),
    rate = heavyCadence(speed);
  layers.heavyGait = 1;
  layers.heavyClip = clip;
  layers.heavyStride = moving ? 0.55 + 0.45 * run : 0;
  layers.heavyRun = moving ? run : 0;
  layers.lurch = 0;
  style.drag = 0;
  style.stance = Math.min(0.56 - 0.24 * run, (0.8 * rate) / Math.max(1, speed));
  style.knee = 0.55 + 0.13 * run;
  style.stepRate = rate;
  style.maxLift = 0.08 + 0.06 * run;
  // Twice per cycle, just after each shoe lands.
  const sink = moving ? 0.5 + 0.5 * Math.cos((phase - 0.09) * Math.PI * 4) : 0.5 + 0.5 * Math.sin(phase * Math.PI * 2);
  heavySquat(
    style,
    moving ? 0.96 - 0.07 * sink : squat - (carrying.test(clip) ? 0.03 * sink : 0.1 * Math.sin(Math.PI * Math.min(1, phase * 1.15)) ** 2),
    moving ? 0.3 : 1,
    standing,
  );
  style.footRoll = 0;
  // A falling body rests on whatever touches the floor (heavyFloor).
  if (heavyFall(clip)) style.pelvisHeight = undefined;
}
/** Pelvis height of the resting squat, metres above the floor at standing scale 1. */
const squat = 0.86;
/** Low pelvis over feet set wide, knees pushed out over the toes. */
function heavySquat(style: GaitStyle, height: number, wide: number, standing: number): void {
  style.pelvisHeight = height * standing;
  style.pelvisAhead = undefined;
  style.widen = 0.1 * wide * standing;
  style.kneeOut = 0.28 * wide;
}

/** One key of a heavy pose, relative to the bind pose. Angles in radians: arms swing forward and up (+), out to the side
 * (+); elbows bend up (+); lean is forward (+); twist brings the right shoulder forward (+). */
interface HeavyKey {
  at: number;
  lean?: number;
  twist?: number;
  nod?: number;
  arms?: readonly [number, number];
  out?: readonly [number, number];
  elbows?: readonly [number, number];
  hip?: number;
}
const stance: Required<HeavyKey> = {
  at: 0,
  lean: 0.03,
  twist: 0,
  nod: 0,
  arms: [0, 0],
  out: [0.3, 0.3],
  elbows: [1.7, 1.7],
  hip: squat,
};
/** Left and right arm. Keys below 1 are the telegraph; 1..2 is the strike and its recovery (0.8 s). */
const heavyMoves: Record<string, readonly HeavyKey[]> = {
  // The ordinary blow: a right hook from the hip.
  strike: [
    { at: 0.75, lean: 0.02, twist: -0.6, hip: 0.7, arms: [0.55, -0.35], out: [0.15, 0.6], elbows: [1.9, 1.7] },
    { at: 1, lean: 0.05, twist: -0.7, hip: 0.69, arms: [0.6, -0.35], out: [0.1, 0.65], elbows: [1.9, 1.8] },
    { at: 1.24, lean: 0.36, twist: 0.65, hip: 0.7, arms: [-0.2, 1.3], out: [0.5, 0], elbows: [1.5, 0.3] },
    { at: 1.5, lean: 0.36, twist: 0.8, hip: 0.68, arms: [-0.25, 1.05], out: [0.5, -0.25], elbows: [1.5, 0.7] },
  ],
  // Both fists high over the head, then driven into the ground between the feet.
  'alpha.ground-slam': [
    { at: 0.25, lean: 0.25, hip: 0.66, arms: [-0.3, -0.3], elbows: [0.8, 0.8] },
    { at: 0.8, lean: -0.32, nod: 0.25, hip: 0.95, arms: [1.8, 1.8], out: [0.15, 0.15], elbows: [0.85, 0.85] },
    { at: 1, lean: -0.36, nod: 0.3, hip: 0.97, arms: [1.85, 1.85], out: [0.1, 0.1], elbows: [1.05, 1.05] },
    { at: 1.13, lean: 0.75, nod: -0.35, hip: 0.56, arms: [0.55, 0.55], out: [0.02, 0.02], elbows: [0.05, 0.05] },
    { at: 1.42, lean: 0.7, nod: -0.3, hip: 0.58, arms: [0.5, 0.5], out: [0.05, 0.05], elbows: [0.1, 0.1] },
  ],
  // Digs a load out of the ground on the right, hurls it one-handed across the body.
  'alpha.grab-throw': [
    { at: 0.4, lean: 0.62, twist: 0.3, nod: -0.2, hip: 0.58, arms: [0.1, 0.6], elbows: [0.9, 0.1] },
    { at: 1, lean: -0.22, twist: -0.6, nod: 0.1, hip: 0.82, arms: [1.0, 1.75], out: [0.1, 0.55], elbows: [0.5, 1.2] },
    { at: 1.14, lean: 0.35, twist: 0.6, hip: 0.72, arms: [-0.2, 1.2], out: [0.5, 0.0], elbows: [1.1, 0.1] },
    { at: 1.4, lean: 0.4, twist: 0.65, hip: 0.7, arms: [-0.1, 0.7], out: [0.5, -0.1], elbows: [1.2, 0.4] },
  ],
  // Arms open wide, then close around the victim and squeeze.
  'alpha.grab-human': [
    { at: 0.7, lean: 0.1, hip: 0.74, arms: [0.9, 0.9], out: [0.95, 0.95], elbows: [0.3, 0.3] },
    { at: 1, lean: 0.16, hip: 0.72, arms: [1.0, 1.0], out: [1.0, 1.0], elbows: [0.3, 0.3] },
    { at: 1.14, lean: 0.42, hip: 0.68, arms: [1.0, 1.0], out: [-0.1, -0.1], elbows: [1.0, 1.0] },
    { at: 1.5, lean: 0.12, nod: 0.2, hip: 0.8, arms: [0.75, 0.75], out: [-0.12, -0.12], elbows: [1.6, 1.6] },
  ],
  // A body held over the head in both hands, thrown straight ahead.
  'alpha.living-missile': [
    { at: 0.35, lean: 0.55, nod: -0.2, hip: 0.6, arms: [0.45, 0.45], out: [0.1, 0.1], elbows: [0.2, 0.2] },
    { at: 0.8, lean: -0.2, hip: 0.86, arms: [1.8, 1.8], out: [0.3, 0.3], elbows: [0.7, 0.7] },
    { at: 1, lean: -0.42, nod: 0.3, hip: 0.76, arms: [1.85, 1.85], out: [0.3, 0.3], elbows: [1.2, 1.2] },
    { at: 1.14, lean: 0.4, hip: 0.84, arms: [1.35, 1.35], out: [0.15, 0.15], elbows: [0.05, 0.05] },
    { at: 1.4, lean: 0.45, hip: 0.76, arms: [0.8, 0.8], out: [0.25, 0.25], elbows: [0.3, 0.3] },
  ],
  // Left, right, left: a volley of straight throws from the shoulder.
  'alpha.barrage': [
    { at: 0.5, lean: 0.0, twist: 0.4, hip: 0.78, arms: [0.3, 1.0], out: [0.6, 0.2], elbows: [2.0, 0.9] },
    { at: 1, lean: -0.08, twist: 0.65, hip: 0.76, arms: [0.5, 1.1], out: [0.7, 0.1], elbows: [2.1, 0.8] },
    { at: 1.12, lean: 0.2, twist: -0.5, hip: 0.74, arms: [1.4, 0.4], out: [0.0, 0.7], elbows: [0.1, 2.1] },
    { at: 1.36, lean: 0.2, twist: 0.5, hip: 0.74, arms: [0.4, 1.4], out: [0.7, 0.0], elbows: [2.1, 0.1] },
    { at: 1.6, lean: 0.2, twist: -0.5, hip: 0.74, arms: [1.4, 0.4], out: [0.0, 0.6], elbows: [0.1, 1.9] },
  ],
  // Chest out, arms thrown open, head back.
  'alpha.roar': [
    { at: 0.35, lean: 0.4, nod: -0.35, hip: 0.64, arms: [0.3, 0.3], out: [0.0, 0.0], elbows: [1.3, 1.3] },
    { at: 0.8, lean: -0.35, nod: 0.35, hip: 0.86, arms: [0.35, 0.35], out: [0.75, 0.75], elbows: [1.1, 1.1] },
    { at: 1.35, lean: -0.3, nod: 0.4, hip: 0.82, arms: [0.3, 0.3], out: [0.8, 0.8], elbows: [1.2, 1.2] },
  ],
  // Paws low like a bull, then rams with the right shoulder.
  'alpha.charge': [
    { at: 0.3, lean: 0.5, nod: -0.1, hip: 0.64, arms: [0.5, -0.3], out: [0.3, 0.3], elbows: [0.2, 0.7] },
    { at: 0.65, lean: 0.58, twist: 0.25, nod: -0.1, hip: 0.6, arms: [-0.35, 0.5], out: [0.3, 0.3], elbows: [0.7, 0.2] },
    { at: 1, lean: 0.6, twist: 0.45, hip: 0.84, arms: [-0.35, 0.5], out: [0.35, 0.1], elbows: [0.9, 1.9] },
    { at: 1.2, lean: 0.55, twist: 0.6, hip: 0.75, arms: [-0.4, 0.75], out: [0.4, 0.15], elbows: [0.8, 1.9] },
    { at: 1.5, lean: 0.1, twist: -0.25, hip: 0.8, arms: [0.3, 0.5], out: [0.6, 0.6], elbows: [1.0, 1.0] },
  ],
  // Coils into a deep crouch and springs, arms thrown ahead; draws both fists overhead over the top of the leap (1..landing in the
  // air, legs in flightLegs), lands on his shoes with the knees giving way under him and heaves himself up again.
  'alpha.pounce': [
    { at: 0.72, lean: 0.55, nod: 0.1, hip: 0.5, arms: [-0.55, -0.55], out: [0.4, 0.4], elbows: [0.4, 0.4] },
    { at: 1, lean: 0.22, nod: 0.1, hip: 0.98, arms: [0.9, 0.9], out: [0.4, 0.4], elbows: [0.6, 0.6] },
    { at: 1.05, lean: 0.12, twist: 0.15, nod: 0.1, hip: 0.98, arms: [1.25, 1.45], out: [0.5, 0.45], elbows: [0.4, 0.5] },
    { at: 1.13, lean: 0.0, twist: -0.08, nod: 0.12, hip: 0.95, arms: [1.75, 1.65], out: [0.3, 0.3], elbows: [0.95, 0.95] },
    { at: 1.2, lean: 0.38, hip: 1.02, arms: [1.2, 1.2], out: [0.2, 0.2], elbows: [0.3, 0.3] },
    { at: 1.33, lean: 0.78, nod: -0.1, hip: 0.48, arms: [0.5, 0.5], out: [0.2, 0.2], elbows: [0.1, 0.1] },
    { at: 1.46, lean: 0.74, twist: 0.1, nod: 0.05, hip: 0.54, arms: [0.42, 0.36], out: [0.25, 0.3], elbows: [0.25, 0.4] },
    { at: 1.72, lean: 0.34, twist: -0.16, nod: 0.12, hip: 0.74, arms: [0.3, 0.08], out: [0.35, 0.45], elbows: [0.8, 1.2] },
  ],
  // Left forearm up as the shield, driven forward with the whole side.
  'alpha.shield-bash': [
    { at: 0.8, lean: 0.12, twist: 0.6, hip: 0.68, arms: [0.55, -0.2], out: [0.05, 0.5], elbows: [2.0, 1.2] },
    { at: 1, lean: 0.12, twist: 0.7, hip: 0.66, arms: [0.5, -0.25], out: [0.05, 0.5], elbows: [2.1, 1.2] },
    { at: 1.12, lean: 0.38, twist: -0.6, hip: 0.76, arms: [1.25, -0.3], out: [0.0, 0.5], elbows: [1.2, 0.9] },
    { at: 1.4, lean: 0.34, twist: -0.55, hip: 0.74, arms: [1.1, -0.2], out: [0.05, 0.5], elbows: [1.4, 1.0] },
  ],
};
const mixed = { lean: 0, twist: 0, nod: 0, hip: 0, arms: [0, 0], out: [0, 0], elbows: [0, 0] };
/** The pose at `at` (0..1 telegraph, 1..2 strike and recovery), from and back to the resting stance. */
function heavyKey(move: string, at: number): typeof mixed {
  const keys = heavyMoves[move] ?? [];
  let a: HeavyKey = stance,
    b: HeavyKey = { at: 2 };
  for (const key of keys) {
    if (key.at <= at) a = key;
    else {
      b = key;
      break;
    }
  }
  const u = Math.max(0, Math.min(1, (at - a.at) / Math.max(1e-6, b.at - a.at))),
    // Blows accelerate into their key; everything else eases.
    k = a.at === 1 && move !== 'alpha.pounce' ? u * u : u * u * (3 - 2 * u);
  for (const name of ['lean', 'twist', 'nod', 'hip'] as const) {
    const from = a[name] ?? stance[name];
    mixed[name] = from + ((b[name] ?? stance[name]) - from) * k;
  }
  for (const name of ['arms', 'out', 'elbows'] as const)
    for (const side of [0, 1]) {
      const from = (a[name] ?? stance[name])[side];
      mixed[name][side] = from + ((b[name] ?? stance[name])[side] - from) * k;
    }
  return mixed;
}
/** One key of a fall or rise: hip pitch, legs, knees, trunk lean and arms (both sides alike). Angles as in HeavyKey. */
type FallKey = readonly [at: number, pitch: number, leg: number, knee: number, lean: number, arms: number, out: number, elbows: number];
/** The infection drops the body onto its knees, topples it forward onto its hands and lays it flat; it rises the same way. */
const falls: Record<string, readonly FallKey[]> = {
  'infection-collapse': [
    [0, 0, 0.72, 1.25, 0.03, 0, 0.3, 1.7],
    [0.14, -0.05, 0.6, 1.1, -0.2, 0.2, 0.55, 1.3],
    [0.42, 0.1, 0.3, 1.75, 0.3, 0.1, 0.35, 0.6],
    [0.56, 0.35, 0.2, 1.6, 0.35, 0.65, 0.35, 0.5],
    [0.78, 1.15, 0.0, 0.5, 0.12, 0.75, 0.9, 0.6],
    [0.93, 1.5, 0.05, 0.12, 0, 0.15, 1.25, 0.2],
    [1, 1.5, 0.05, 0.12, 0, 0.12, 1.3, 0.15],
  ],
  'infection-rise': [
    [0, 1.5, 0.05, 0.12, 0, 0.12, 1.3, 0.15],
    [0.16, 1.48, 0.08, 0.2, -0.05, 0.4, 1.0, 0.7],
    [0.4, 1.05, 0.75, 1.5, 0.05, 1.0, 0.5, 0.3],
    [0.62, 0.62, 1.35, 2.0, 0.25, 0.75, 0.35, 0.3],
    [0.82, 0.15, 1.0, 1.6, 0.35, 0.2, 0.3, 0.9],
    [1, 0, 0.72, 1.25, 0.03, 0, 0.3, 1.7],
  ],
};
/** Whether the heavy body falls or rises by its own keys in this clip. */
export const heavyFall = (clip?: string): boolean => !!clip && clip in falls;
const mixedKeys: number[] = [];
/** Monotone cubic through keys that begin with their time: no stop at each key, no overshoot into the floor. Reuses one array. */
function cubicKeys(keys: readonly (readonly number[])[], at: number): number[] {
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1][0] <= at) i++;
  const a = keys[i],
    b = keys[i + 1],
    span = b[0] - a[0],
    u = Math.max(0, Math.min(1, (at - a[0]) / span));
  const slope = (k: number, c: number) => {
    if (!k || k === keys.length - 1) return 0;
    const before = (keys[k][c] - keys[k - 1][c]) / (keys[k][0] - keys[k - 1][0]),
      after = (keys[k + 1][c] - keys[k][c]) / (keys[k + 1][0] - keys[k][0]);
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  };
  for (let c = 1; c < a.length; c++)
    mixedKeys[c] =
      a[c] * (1 + 2 * u) * (1 - u) ** 2 +
      b[c] * u * u * (3 - 2 * u) +
      span * (slope(i, c) * u * (1 - u) ** 2 - slope(i + 1, c) * u * u * (1 - u));
  return mixedKeys;
}
/** Clock of the ordinary blow for its clips; undefined for every other clip. */
export const heavyStrike = (clip: string, phase: number): number | undefined =>
  clip === 'windup' ? phase : clip === 'swing' ? 1 + phase : clip === 'alpha-strike' ? 2 * phase : undefined;
/** Clips that carry the body or just stand: their hunch is replaced, while reactions keep most of their own motion. */
const carrying = /^(idle|infected-|walk|run|shamble)/;
/** Whether the heavy body has its own version of a signature move. */
export const heavyMove = (move: string): boolean => move in heavyMoves;
/** Own the body during a signature move. `at`: 0..1 over the telegraph, then 1..2 over 0.8 s. */
export function heavySpecial(layers: CrowdLayers, style: GaitStyle, move: string, at: number, moving: boolean, standing: number): void {
  layers.heavyMove = move;
  layers.heavyAt = Math.min(2, at);
  layers.attack = undefined;
  layers.lean = layers.lunge = layers.throwPose = layers.lurch = 0;
  style.footRoll = 0;
  // At ramming speed the short legs run flat out, low to the road: a slower step would outrun the planted shoe's reach.
  const ram = moving && move === 'alpha.charge';
  if (ram) {
    style.stepRate = chargeCadence;
    style.stance = 0.24;
    style.knee = 1.8;
    style.maxLift = 0.26;
    style.highStep = 0.26;
  }
  heavySquat(style, ram ? 0.8 : moving ? 0.9 : heavyKey(move, layers.heavyAt).hip, moving ? 0.3 : 1, standing);
  if (move === 'alpha.pounce' && !moving) style.pelvisAhead = carriedOn(layers.heavyAt);
}
/** Height of the pounce over its travel (0..1); the shoes leave the ground with it. */
export const heavyLeap = (move: string, flight: number): number =>
  move === 'alpha.pounce' && flight > 0 && flight < 1 ? 2.2 * flight * (1 - flight) : 0;
/** How far the shoes are off the road for heavyPose: the legs are free soon after take-off, long before the top. */
export const heavyAir = (leap: number): number => Math.min(1, leap / 0.22);
/** Legs of the leap over the way covered: they trail from the push, the knees come up over the top, the shoes reach down ahead of
 * him to land. Left then right thigh and knee, then the pitch of the whole body (+ leans back). */
const flightLegs: readonly (readonly number[])[] = [
  [0, -0.35, -0.6, 0.35, 0.55, -0.12],
  [0.22, -0.25, -0.75, 0.75, 0.85, 0.14],
  [0.52, 1.05, 0.5, 1.35, 1.25, 0.02],
  [0.8, 0.8, 0.45, 0.5, 0.45, -0.06],
  [1, 0.25, 0.1, 0.35, 0.3, -0.1],
];
/** Where on the pounce's strike clock the shoes touch down. */
const landing = 0.2;
/** He comes in at 10 m/s and his shoes stop within one tick: the hips go on over them (m) and settle back. */
const carriedOn = (at: number): number => {
  const since = at - 1 - landing;
  return since > 0 ? 10 * since * Math.exp(-since / 0.045) : 0;
};
/** Clock of heavySpecial. The strike waits for travel; `flight` is the share of the way covered, `struck` the tick the recovery
 * began. Its length differs between owners, so the sim's end tick says nothing about the strike. */
export function heavyClock(
  move: string,
  { stage, startTick, activeTick }: { stage: string; startTick: number; activeTick: number },
  flight: number,
  struck: number,
  tick: number,
): number {
  const telegraph = (at: number) => Math.max(0, Math.min(1, (at - startTick) / Math.max(1, activeTick - startTick)));
  if (stage === 'telegraph') return telegraph(tick);
  // A leap stopped short still comes down (leapShare).
  const air = move === 'alpha.pounce' ? landing * flight : 0;
  if (stage === 'active') return 1 + air;
  const since = Math.max(0, tick - struck);
  // Broken off before the strike: the windup unwinds.
  if (struck < activeTick - 1) return telegraph(struck) * Math.max(0, 1 - since / 24);
  return 1 + air + ((1 - (air && landing)) * since) / 48;
}

/** What the Alpha adds to the resting stance: a deeper bow, the forearms lower. */
const slouch = { lean: 0.4, arms: 0.3, elbows: -0.5 };
/** What a broad body does on top of its stance. `sway`: standing, each fist rises and drops in turn; `look`: head, then trunk, then
 * the shoulders turn from side to side; `guard`: the fists sink from before the face; `drop`: moving, the forearms hang lower;
 * `beat`: a stronger arm swing; `heave`: once a cycle he draws himself up on a deep breath, jerks his head and sags again. */
interface Habit {
  sway?: number;
  look?: number;
  guard?: number;
  drop?: number;
  beat?: number;
  lean?: number;
  heave?: number;
}
const alphaHabits: Record<string, Habit> = {
  idle: { sway: 0.3, look: 0.06 },
  'infected-idle': { sway: 0.42, look: 0.12 },
  'infected-search': { sway: 0.2, look: 0.5, guard: 0.45 },
  walk: { drop: 0.45, beat: 1.7 },
  shamble: { drop: 0.1, beat: 1.8, lean: 0.12 },
  run: { beat: 1.35, lean: -0.08 },
  'infected-run': { drop: 0.1, beat: 1.4 },
  'infected-lurch': { beat: 1.5, lean: 0.1 },
  'infected-frail': { beat: 1.6 },
};
const megaHabits: Record<string, Habit> = {
  idle: { sway: 0.24, look: 0.08, guard: 0.35, heave: 0.6 },
  'infected-idle': { sway: 0.34, look: 0.18, guard: 0.4, heave: 1 },
  'infected-search': { sway: 0.16, look: 0.6, guard: 0.95, heave: 0.9 },
};
/** A glance goes over quickly and rests on each side. */
const glance = (cycle: number) => {
  const s = Math.sin(cycle);
  return s * (1.5 - 0.5 * s * s);
};
const legLength = ({ shinL, footL }: CharacterRig) => (shinL?.position.length() ?? 1) + (footL?.position.length() ?? 1);
const shortLegs = (rig: CharacterRig) => legLength(rig) < 0.85;

/** Carry the shoulders wide over the squat, the weight on the standing leg and the fists on a slow pendulum.
 * Left lands at phase 0, right half a cycle later; +x is forward and the left side is -z. */
export function heavyPose(
  rig: CharacterRig,
  rest: (node: Object3D) => Quaternion,
  home: Vector3,
  layers: CrowdLayers,
  phase: number,
  unit: number,
): void {
  const weight = 1,
    stride = layers.heavyStride ?? 0,
    run = layers.heavyRun ?? 0;
  const { hip, torso, head } = rig;
  if (!hip || !torso) return;
  const rotate = (node: Object3D, axis: Vector3, angle: number) => node.quaternion.premultiply(turn.setFromAxisAngle(axis, angle * weight));
  if (heavyFall(layers.heavyClip)) {
    const [, pitch, thigh, bend, bow, swung, out, bent] = cubicKeys(falls[layers.heavyClip!], phase),
      // The Alpha's shorter legs already stand bent in his bind pose: no squat on top of it at the standing end.
      upright = layers.heavyClip === 'infection-rise' ? (phase - 0.62) / 0.38 : 1 - phase / 0.42,
      slack = Math.max(0, Math.min(1, upright)) * (shortLegs(rig) ? 1 : 0),
      leg = thigh - 0.6 * slack,
      knee = bend - slack,
      lean = bow + slouch.lean * slack,
      arms = swung + slouch.arms * slack,
      elbows = bent + slouch.elbows * slack,
      set = (node: Object3D | undefined, axis: Vector3, angle: number) => {
        if (node) node.quaternion.copy(rest(node)).premultiply(turn.setFromAxisAngle(axis, angle));
      };
    // One knee and one hand lead; both meet at either end of the clip.
    const lead = Math.sin(Math.PI * Math.min(1, phase * (layers.heavyClip === 'infection-rise' ? 1.1 : 1))) ** 2;
    set(hip, Z, -pitch);
    hip.quaternion.premultiply(turn.setFromAxisAngle(X, 0.14 * lead));
    set(torso, Z, -lean);
    rotate(torso, X, -0.1 * lead);
    set(head, Z, 0.5 * lean + 0.3 * Math.min(1, pitch));
    for (const [legNode, shin, foot, arm, forearm, side] of [
      [rig.legL, rig.shinL, rig.footL, rig.armL, rig.foreArmL, 1],
      [rig.legR, rig.shinR, rig.footR, rig.armR, rig.foreArmR, -1],
    ] as const) {
      set(legNode, Z, leg + 0.12 * side * lead);
      if (legNode) rotate(legNode, X, side * 0.14);
      set(shin, Z, -knee);
      // Flat shoe while standing, toes stretched back once the shin lies.
      set(foot, Z, Math.max(-0.75, Math.min(0.9, pitch - leg + knee)) - 1.5 * Math.max(0, Math.min(1, (pitch - leg + knee - 0.9) / 0.6)));
      set(arm, X, side * out);
      if (arm) rotate(arm, Z, arms + 0.15 * side * lead);
      set(forearm, Z, elbows);
    }
    return;
  }
  // The clips' own hunch belongs to slimmer bodies: this one starts from the pose it was modelled in.
  const own = layers.heavyMove || carrying.test(layers.heavyClip ?? '') ? (stride ? 0.7 : 0.9) : 0.3;
  for (const node of [hip, torso]) node.quaternion.slerp(rest(node), own);
  // A clip change blends from the last drawn pose, which already holds the weight shift: measure it from the bind pose,
  // or every stage of an attack adds it again.
  if (!stride) {
    hip.position.x = home.x;
    hip.position.z = home.z;
  }
  if (layers.heavyMove) {
    const at = layers.heavyAt ?? 0,
      key = heavyKey(layers.heavyMove, at);
    // From and back to his own resting stance.
    const rested = shortLegs(rig) ? Math.max(0, 1 - at / 0.3, (at - 1.6) / 0.4) : 0;
    key.lean += slouch.lean * rested;
    for (const i of [0, 1]) {
      key.arms[i] += slouch.arms * rested;
      key.elbows[i] += slouch.elbows * rested;
    }
    // The pelvis counters the trunk: back under a bow, across onto the leg the blow is loaded on.
    if (!layers.heavyAir) {
      hip.position.x -= (0.13 * key.lean) / unit;
      hip.position.z -= (0.09 * key.twist) / unit;
    }
    rotate(hip, Y, key.twist * 0.25);
    rotate(torso, Y, key.twist * 0.75);
    rotate(torso, Z, -key.lean);
    if (head) {
      head.quaternion.slerp(rest(head), 0.8);
      rotate(head, Y, -key.twist * 0.7);
      rotate(head, Z, key.nod + key.lean * 0.45);
    }
    for (const [i, arm, forearm, side] of [
      [0, rig.armL, rig.foreArmL, 1],
      [1, rig.armR, rig.foreArmR, -1],
    ] as const) {
      if (arm) {
        arm.quaternion.copy(rest(arm));
        rotate(arm, X, side * key.out[i]);
        rotate(arm, Z, key.arms[i]);
      }
      if (forearm) {
        forearm.quaternion.copy(rest(forearm));
        rotate(forearm, Z, key.elbows[i]);
      }
    }
    if (layers.heavyAir)
      flightPose(rig, rotate, Math.max(0, Math.min(1, (at - 1) / landing)), layers.heavyAir);
    return;
  }
  const carry = (stride && carriage[layers.heavyClip ?? '']) || plain,
    cycle = phase * Math.PI * 2,
    support = Math.cos(cycle - 0.9) * stride,
    step = Math.cos(cycle) * stride,
    // A limp throws the body over the left leg only.
    limp = carry.limp * (0.5 + 0.5 * Math.cos(cycle - 0.6)) * stride,
    breath = stride ? 0 : Math.sin(cycle);
  // Standing, the weight wanders from one leg to the other over the planted shoes.
  hip.position.z -= (0.07 * support + (stride ? 0 : 0.055 * Math.sin(cycle + 0.6))) / unit;
  if (!stride) rotate(hip, X, 0.035 * Math.sin(cycle + 0.6));
  rotate(hip, Y, -0.065 * step);
  rotate(torso, X, -0.1 * support - 0.2 * limp);
  rotate(torso, Y, 0.195 * step * carry.swing);
  rotate(torso, Z, -(0.03 + 0.16 * run + carry.lean + 0.12 * limp + 0.02 * breath + 0.03 * Math.cos(cycle * 2) * stride));
  // The Alpha looks out from between his shoulders, fists before the chest.
  const low = shortLegs(rig) ? 1 - 0.5 * stride : 0;
  const arms = (shortLegs(rig) ? alphaHabits : megaHabits)[layers.heavyClip ?? ''] ?? {},
    look = (arms.look ?? 0) * glance(cycle - 0.2),
    // He leans his weight over the leg on the side he looks to.
    shift = (arms.look ?? 0) * Math.sin(cycle - 0.35);
  hip.position.z -= (0.14 * shift) / unit;
  if (arms.heave) {
    // Sags low first, then up; the head snaps round at the top and the fists clench up late.
    const at = (phase + 0.62) % 1,
      up = (ease(0, 0.3, at) - ease(0.42, 0.62, at)) * arms.heave,
      sag = pulse(0.5, 0.7, 0.92, at) * arms.heave,
      snort = pulse(0.24, 0.33, 0.46, at) * arms.heave;
    rotate(torso, Z, 0.24 * up - 0.13 * sag);
    rotate(torso, X, 0.09 * snort);
    if (head) {
      rotate(head, Z, 0.1 * up - 0.24 * snort);
      rotate(head, X, 0.2 * snort);
    }
  }
  if (arms.look) rotate(hip, X, 0.09 * shift);
  rotate(torso, Z, -slouch.lean * low - (arms.lean ?? 0) * stride);
  rotate(torso, Y, 0.45 * look);
  rotate(torso, Z, -0.2 * (arms.guard ?? 0) * (1 - stride));
  if (head) {
    rotate(head, Z, slouch.lean * 0.45 * low);
    rotate(head, X, 0.07 * support + 0.1 * limp);
    rotate(head, Y, -0.13 * step);
    rotate(head, Z, 0.6 * carry.lean + 0.5 * (arms.lean ?? 0) * stride);
    // The head leads the trunk to the side it searches.
    rotate(head, Y, (arms.look ?? 0) * glance(cycle + 0.55));
    rotate(head, Z, 0.16 * (arms.look ?? 0) * Math.sin(2 * cycle + 0.4));
  }
  for (const [arm, forearm, side] of [
    [rig.armL, rig.foreArmL, 1],
    [rig.armR, rig.foreArmR, -1],
  ] as const) {
    // Each fist swings against its own leg and trails the shoulder. The limping body lets its right arm hang.
    const swing = -side * Math.cos(cycle - 0.35) * stride * 0.38 * carry.swing * (arms.beat ?? 1),
      late = -side * Math.cos(cycle - 0.95) * stride * 0.38 * carry.swing * (arms.beat ?? 1),
      hang = side < 0 ? carry.limp * 0.5 : 0;
    // Standing, one fist sinks while the other comes up; the elbow follows late.
    const heave = side * Math.sin(cycle + 0.6) * (arms.sway ?? 0),
      follow = side * Math.sin(cycle) * (arms.sway ?? 0);
    if (arm) {
      arm.quaternion.slerp(rest(arm), weight);
      rotate(arm, X, side * (0.3 * (1 - 0.6 * stride) + 0.02 * breath + 0.3 * carry.back));
      // The shoulders come round after the trunk, one ahead and one drawn back.
      rotate(arm, Z, swing - carry.back + slouch.arms * low + 0.5 * heave - 0.25 * (arms.guard ?? 0) + side * 0.3 * (arms.look ?? 0) * Math.sin(cycle - 0.8));
    }
    if (forearm) {
      forearm.quaternion.slerp(rest(forearm), weight);
      rotate(forearm, Z, Math.max(0.05, 1.7 + slouch.elbows * low - (arms.guard ?? 0) - 0.95 * stride + (carry.fists - hang) * stride + late * 0.6 + 0.03 * breath + follow - (arms.drop ?? 0) * stride));
    }
  }
}

/** Trunk, thighs and shins of the leap at `flight` (0..1). */
function flightPose(rig: CharacterRig, rotate: (node: Object3D, axis: Vector3, angle: number) => void, flight: number, weight: number): void {
  const [, thighL, thighR, kneeL, kneeR, pitch] = cubicKeys(flightLegs, flight);
  // Short legs already stand bent in the bind pose.
  const reach = shortLegs(rig) ? 0.75 : 1;
  rotate(rig.hip, Z, pitch * weight);
  for (const [leg, shin, foot, thigh, knee] of [
    [rig.legL, rig.shinL, rig.footL, thighL, kneeL],
    [rig.legR, rig.shinR, rig.footR, thighR, kneeR],
  ] as const) {
    if (leg) rotate(leg, Z, thigh * reach * weight);
    if (shin) rotate(shin, Z, -knee * reach * weight);
    // Toes trail behind the push and level out for the landing.
    if (foot) rotate(foot, Z, (0.5 * (knee - thigh) * flight - 0.35 * (1 - flight)) * weight);
  }
}

/** Per-figure joint springs: the massive body takes a few frames to follow a clip and settles with a small overshoot. */
export interface HeavyJoints {
  time: number;
  /** Falls or rises by its own keys: always resting on its lowest point, ankles where it stood. */
  fall?: boolean;
  /** Plays a rise whose palms, seat and shoes bear on the road joint by joint (supportedRise.ts): the springs only follow it, and the arms still
   * lie where the fall left them by this share. */
  laid?: number;
  /** Where the pelvis was drawn last, in its parent's plane; unset while no heavy pose owns it. */
  pelvis?: { x: number; z: number };
  joints: Map<string, { q: Quaternion; spin: Vector3 }>;
}
const springJoints = ['torso', 'head', 'armL', 'armR', 'foreArmL', 'foreArmR'] as const;
/** Natural frequency (rad/s), damping ratio and top joint speed (rad/s). */
const stiffness = 26,
  damping = 0.68,
  topSpin = 15;
const direction = new Vector3(),
  restDirection = new Vector3(),
  swing = new Quaternion(),
  error = new Quaternion(),
  inverse = new Matrix4();

/** Keep each shoulder inside the range its vest and sleeve can follow. */
export function heavyShoulders(rig: CharacterRig, rest: (node: Object3D) => Quaternion): void {
  if (rig.torso) {
    const base = rest(rig.torso),
      bend = rig.torso.quaternion.angleTo(base);
    if (bend > torsoBend) rig.torso.quaternion.slerp(base, 1 - torsoBend / bend);
  }
  for (const [arm, forearm] of [
    [rig.armL, rig.foreArmL],
    [rig.armR, rig.foreArmR],
  ] as const) {
    if (!arm || !forearm) continue;
    const base = rest(arm);
    restDirection.copy(forearm.position).applyQuaternion(base).normalize();
    direction.copy(forearm.position).applyQuaternion(arm.quaternion).normalize();
    // Split into the swing of the upper arm and the twist about it.
    swing.setFromUnitVectors(restDirection, direction);
    error.copy(swing).invert().multiply(arm.quaternion).multiply(turn.copy(base).invert());
    if (error.w < 0) error.set(-error.x, -error.y, -error.z, -error.w);
    const twist = 2 * Math.acos(Math.min(1, error.w));
    if (twist > shoulderTwist) error.slerp(turn.identity(), 1 - shoulderTwist / twist);
    // Never further behind the back than the hanging fist.
    if (direction.x < shoulderBack) {
      direction.x = shoulderBack;
      const side = Math.hypot(direction.y, direction.z) || 1,
        k = Math.sqrt(1 - shoulderBack * shoulderBack) / side;
      direction.y *= k;
      direction.z *= k;
      swing.setFromUnitVectors(restDirection, direction);
    }
    arm.quaternion.copy(swing).multiply(error).multiply(base);
  }
}

/** Ease every joint toward the clip, and with `posed` the pelvis over the planted shoes. */
export function heavyJoints(rig: CharacterRig, state: HeavyJoints, time: number, posed: boolean): void {
  const dt = Math.min(0.1, time - state.time);
  state.time = time;
  if (posed && rig.hip) {
    const at = rig.hip.position,
      last = (state.pelvis ??= { x: at.x, z: at.z }),
      k = 1 - Math.exp(-dt / 0.06);
    at.x = last.x += (at.x - last.x) * k;
    at.z = last.z += (at.z - last.z) * k;
  } else state.pelvis = undefined;
  for (const name of springJoints) {
    const node = rig[name];
    if (!node) continue;
    const joint = state.joints.get(name);
    if (!joint) {
      state.joints.set(name, { q: node.quaternion.clone(), spin: new Vector3() });
      continue;
    }
    if (state.laid !== undefined) {
      joint.q.copy(node.quaternion);
      joint.spin.set(0, 0, 0);
      continue;
    }
    const steps = Math.max(1, Math.ceil(dt * 90)),
      h = dt / steps;
    for (let i = 0; i < steps && h > 0; i++) {
      error.copy(node.quaternion).multiply(turn.copy(joint.q).invert());
      if (error.w < 0) error.set(-error.x, -error.y, -error.z, -error.w);
      const sine = Math.hypot(error.x, error.y, error.z),
        angle = 2 * Math.atan2(sine, error.w);
      direction.set(error.x, error.y, error.z).multiplyScalar(sine > 1e-6 ? angle / sine : 0);
      joint.spin
        .multiplyScalar(1 / (1 + 2 * damping * stiffness * h))
        .addScaledVector(direction, (stiffness * stiffness * h) / (1 + 2 * damping * stiffness * h));
      joint.spin.clampLength(0, topSpin);
      const speed = joint.spin.length();
      if (speed > 1e-6) joint.q.premultiply(turn.setFromAxisAngle(direction.copy(joint.spin).divideScalar(speed), speed * h)).normalize();
    }
    node.quaternion.copy(joint.q);
  }
}
const shoulderTwist = 0.6,
  shoulderBack = -0.45,
  torsoBend = 0.95;

/** Limb size against the Mega's, which the radii below were measured on. Needs current world matrices. */
function limbSize(rig: CharacterRig): number {
  return shortLegs(rig) ? (legLength(rig) * direction.setFromMatrixScale(rig.hip!.matrixWorld).y) / 0.786 : 1;
}

/** Bent over a shoe that stands flat, the body is not lying on anything. */
function flatShoe(foot: Object3D | undefined): boolean {
  return !!foot && foot.matrixWorld.elements[5] > 0.94 * Math.hypot(foot.matrixWorld.elements[4], foot.matrixWorld.elements[5], foot.matrixWorld.elements[6]);
}

/** On its back or side the body lets its arms fall to the floor. Needs current world matrices. */
export function heavyRepose(rig: CharacterRig, floor: number, state: HeavyJoints): void {
  const { hip, head, torso } = rig;
  if (!hip || !head) return;
  const upright = direction.setFromMatrixPosition(head.matrixWorld).sub(restDirection.setFromMatrixPosition(hip.matrixWorld)).normalize().y,
    lying = Math.max(0, Math.min(1, (0.7 - upright) / 0.35)) * (state.laid ?? 1);
  if (upright > 0.9) return;
  // The clip rests on whatever limb is lowest, often an arm that moves below: settle the trunk itself.
  let gap = Infinity;
  for (const [node, radius] of [
    [rig.armL, 0.44],
    [rig.armR, 0.44],
    [head, 0.2],
    [hip, 0.37],
    [rig.shinL, 0.2],
    [rig.shinR, 0.2],
    [rig.footL, 0.19],
    [rig.footR, 0.19],
  ] as const)
    if (node) gap = Math.min(gap, node.matrixWorld.elements[13] - floor - radius);
  // Only where a limb that moves below carried the body, never where the trunk already rests.
  let support = Infinity;
  for (const [node, radius] of [
    [rig.foreArmL, 0.2],
    [rig.foreArmR, 0.2],
    [rig.handL, 0.45],
    [rig.handR, 0.45],
  ] as const)
    if (node) support = Math.min(support, node.matrixWorld.elements[13] - floor - radius);
  if (state.fall || state.laid !== undefined || flatShoe(rig.footL) || flatShoe(rig.footR)) gap = 0;
  gap *= Math.max(0, Math.min(1, 1.5 - support / 0.2)) * Math.min(1, (0.9 - upright) / 0.2);
  if (gap > 0) {
    hip.position.y -= gap / direction.setFromMatrixScale(hip.parent!.matrixWorld).y;
    hip.updateWorldMatrix(false, true);
  }
  const size = state.fall ? limbSize(rig) : 1;
  for (const [node, tip] of [
    [rig.armL, rig.foreArmL],
    [rig.armR, rig.foreArmR],
    [rig.foreArmL, rig.handL],
    [rig.foreArmR, rig.handR],
  ] as const) {
    if (!lying || !node?.parent || !tip) continue;
    const from = restDirection.setFromMatrixPosition(node.matrixWorld),
      height = from.y - floor;
    direction.setFromMatrixPosition(tip.matrixWorld).sub(from);
    // The fist reaches well past the wrist joint.
    const length = direction.length(),
      reach = tip === rig.handL || tip === rig.handR ? length + 0.35 * size : length;
    direction.divideScalar(length);
    // Rest the far end a limb's radius above the ground, without folding the arm through the chest.
    const y = Math.max(-0.55, Math.min(0.9, (0.24 * size - height) / reach)),
      target = wrist.copy(direction);
    if (direction.y > y) target.y += (y - target.y) * lying;
    else target.y = y;
    // An arm pointing straight up falls to the front of the body.
    if (torso) {
      const front = torso.matrixWorld.elements,
        lift = Math.max(0, direction.y) * lying;
      const span = Math.hypot(front[0], front[1], front[2]) || 1;
      target.x += (front[0] / span) * lift;
      target.z += (front[2] / span) * lift;
    }
    const k = Math.sqrt(Math.max(0, 1 - target.y * target.y)) / (Math.hypot(target.x, target.z) || 1);
    target.x *= k;
    target.z *= k;
    inverse.copy(node.parent.matrixWorld).invert();
    node.quaternion.premultiply(turn.setFromUnitVectors(direction.transformDirection(inverse), target.transformDirection(inverse)));
    node.updateWorldMatrix(false, true);
  }
}

/** Where the ankles stand along the figure's own x axis. */
const ankles = 0;

/** A sprung arm lags its clip: lift a falling body by whatever its limbs still push into the floor. */
export function heavyFloor(rig: CharacterRig, floor: number, fall = false): void {
  const { hip, head } = rig;
  if (!hip?.parent || !head) return;
  const lean = direction.setFromMatrixPosition(head.matrixWorld).sub(restDirection.setFromMatrixPosition(hip.matrixWorld)).normalize().y;
  if (lean > 0.93 && !fall) return;
  const size = limbSize(rig);
  let sunk = fall ? -Infinity : 0;
  for (const [node, tip, along, radius] of [
    [rig.armL, rig.foreArmL, 0, 0.37],
    [rig.armR, rig.foreArmR, 0, 0.37],
    [rig.foreArmL, rig.handL, 0, 0.16],
    [rig.foreArmR, rig.handR, 0, 0.16],
    [rig.foreArmL, rig.handL, 1.45, fall ? 0.3 : 0.2],
    [rig.foreArmR, rig.handR, 1.45, fall ? 0.3 : 0.2],
    [head, head, 0, 0.24],
    [hip, hip, 0, 0.4],
    [rig.shinL, rig.shinL, 0, fall ? 0.13 : 0.27],
    [rig.shinR, rig.shinR, 0, fall ? 0.13 : 0.27],
  ] as const) {
    if (!node || !tip) continue;
    const y = node.matrixWorld.elements[13];
    sunk = Math.max(sunk, floor + radius * size - (y + (tip.matrixWorld.elements[13] - y) * along));
  }
  for (const foot of [rig.footL, rig.footR]) {
    if (!foot) continue;
    const m = foot.matrixWorld.elements,
      ahead = m[1] / Math.hypot(m[0], m[1], m[2]),
      up = m[5] / Math.hypot(m[4], m[5], m[6]),
      across = Math.abs(m[9]) / Math.hypot(m[8], m[9], m[10]);
    // Toe and heel of the boot, at its lower side edge.
    for (const reach of [fall ? 0.3 : 0.4, -0.16])
      sunk = Math.max(sunk, floor - (m[13] + (ahead * reach - up * (fall ? 0.25 : 0.14) - across * 0.2) * size));
  }
  if (fall && rig.footL && rig.footR) {
    // Pinned between the ankles' standing place and the hip.
    inverse.copy(hip.parent.matrixWorld).invert();
    const left = direction.setFromMatrixPosition(rig.footL.matrixWorld).applyMatrix4(inverse).x,
      right = direction.setFromMatrixPosition(rig.footR.matrixWorld).applyMatrix4(inverse).x;
    hip.position.x -= (left + right) / 2 - ankles;
  }
  if (sunk) {
    hip.position.y += (sunk * (fall ? 1 : Math.min(1, (0.93 - lean) / 0.05))) / direction.setFromMatrixScale(hip.parent.matrixWorld).y;
    hip.updateWorldMatrix(false, true);
  }
}
