/** Step rates, foot style and signature moves of the broad bodies (the Mega and the Alpha built like him): keys and clocks.
 * heavyPose.ts turns them into joints, heavyJoints.ts gives those joints their weight. */
import type { CrowdLayers } from './crowdLayers';
import type { GaitStyle } from './GaitStyle';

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
    { at: 1.2, lean: 0.38, hip: 0.95, arms: [1.2, 1.2], out: [0.2, 0.2], elbows: [0.3, 0.3] },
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
export function heavyKey(move: string, at: number): typeof mixed {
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
export const falls: Record<string, readonly FallKey[]> = {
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
/** Clock of the ordinary blow for its clips; undefined for every other clip. */
export const heavyStrike = (clip: string, phase: number): number | undefined =>
  clip === 'windup' ? phase : clip === 'swing' ? 1 + phase : clip === 'alpha-strike' ? 2 * phase : undefined;
/** Clips that carry the body or just stand: their hunch is replaced, while reactions keep most of their own motion. */
export const carrying = /^(idle|infected-|walk|run|shamble)/;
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
/** Where on the pounce's strike clock the shoes touch down. */
export const landing = 0.2;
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
