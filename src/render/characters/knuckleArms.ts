/**
 * Arms of the infected gorilla: two-bone solve from the shoulder to a wrist target, so the knuckle walker plants its fists
 * instead of carrying a biped's arm swing. Used by the crowd bake (every clip) and at runtime (the four signature moves).
 * Only `inf.gorilla` is baked or posed with it. Figure space: x forward, y up, z to the figure's right.
 */
import { Matrix4, Quaternion, Vector3 } from 'three';
import { infectedSpecialMoves, infectedSpecialRecoveryTicks, type InfectedSpecialMove } from '../../data/infected';

/** Rest world matrices of one arm chain (arm, forearm, hand) and its joints. */
export interface ArmRest {
  side: number;
  world: [Matrix4, Matrix4, Matrix4];
  joint: [Vector3, Vector3, Vector3];
  /** Where the middle joint points; an elbow goes back and out. */
  pole?: Vector3;
  /** Where it points in this one pose, when that is not the way it points at rest. */
  bent?: Vector3;
}
export function armRest(side: number, arm: Matrix4, fore: Matrix4, hand: Matrix4, pole?: Vector3): ArmRest {
  return {
    side,
    pole,
    world: [arm.clone(), fore.clone(), hand.clone()],
    joint: [arm, fore, hand].map(m => new Vector3().setFromMatrixPosition(m)) as ArmRest['joint'],
  };
}
const pole = new Vector3(),
  along = new Vector3(),
  elbow = new Vector3(),
  wrist = new Vector3(),
  bend = new Vector3(),
  restBend = new Vector3(),
  shoulderAt = new Vector3(),
  basisA = new Matrix4(),
  basisB = new Matrix4(),
  u = new Vector3(),
  v = new Vector3(),
  w = new Vector3();
/** Orthonormal frame with x along the bone and y toward the elbow's side. */
function frame(out: Matrix4, bone: Vector3, side: Vector3): Matrix4 {
  u.copy(bone).normalize();
  v.copy(side).addScaledVector(u, -side.dot(u)).normalize();
  return out.makeBasis(u, v, w.crossVectors(u, v));
}
/** Direction from the shoulder-to-wrist line toward the elbow. */
function elbowSide(out: Vector3, line: Vector3, { side, pole: own }: Pick<ArmRest, 'side' | 'pole'>): Vector3 {
  if (own) pole.copy(own);
  else pole.set(-0.55, 0.1, side);
  return out.copy(pole).addScaledVector(line, -pole.dot(line)).normalize();
}
/** Turn a rest matrix by `turn` about its joint and put that joint at `at`. */
function place(out: Matrix4, rest: Matrix4, joint: Vector3, turn: Matrix4, at: Vector3): Matrix4 {
  return out
    .makeTranslation(at.x, at.y, at.z)
    .multiply(turn)
    .multiply(basisB.makeTranslation(-joint.x, -joint.y, -joint.z))
    .multiply(rest);
}
const turnArm = new Matrix4(),
  turnFore = new Matrix4(),
  turnHand = new Matrix4(),
  inverse = new Matrix4(),
  handQ = new Quaternion();
/**
 * New world matrices of the chain with the wrist at `target`. `lift` turns the fist with the forearm (0 keeps the planted
 * knuckles level). Returns how far the wrist falls short of the target.
 */
export function solveArm(rest: ArmRest, shoulder: Vector3, target: Vector3, lift: number, out: [Matrix4, Matrix4, Matrix4]): number {
  const [rs, re, rw] = rest.joint;
  const upper = rs.distanceTo(re),
    lower = re.distanceTo(rw);
  shoulderAt.copy(shoulder);
  let distance = along.copy(target).sub(shoulderAt).length();
  // The shoulder rolls forward a little before the hand gives up on its target.
  const over = distance - (upper + lower - 0.004);
  if (over > 0) shoulderAt.addScaledVector(along.normalize(), Math.min(0.18, over));
  along.copy(target).sub(shoulderAt);
  distance = Math.max(Math.abs(upper - lower) + 0.02, Math.min(upper + lower - 0.004, along.length()));
  along.normalize();
  const reach = (upper * upper - lower * lower + distance * distance) / (2 * distance),
    height = Math.sqrt(Math.max(0, upper * upper - reach * reach));
  elbowSide(bend, along, rest.bent ? { side: rest.side, pole: rest.bent } : rest);
  elbow.copy(shoulderAt).addScaledVector(along, reach).addScaledVector(bend, height);
  wrist.copy(shoulderAt).addScaledVector(along, distance);
  const restLine = u.copy(rw).sub(rs).normalize().clone();
  elbowSide(restBend, restLine, rest);
  frame(turnArm, elbow.clone().sub(shoulderAt), bend).multiply(frame(inverse, re.clone().sub(rs), restBend).transpose());
  const fore = wrist.clone().sub(elbow),
    restFore = rw.clone().sub(re);
  if (rest.pole) {
    // A sharp fold brings the lower bone past the bend's own direction: measured from the plane of the limb it does not spin about.
    bend.crossVectors(v.crossVectors(along, bend), fore);
    restBend.crossVectors(v.crossVectors(restLine, restBend), restFore);
  }
  frame(turnFore, fore, bend).multiply(frame(inverse, restFore, restBend).transpose());
  turnHand.makeRotationFromQuaternion(handQ.identity().slerp(new Quaternion().setFromRotationMatrix(turnFore), lift));
  place(out[0], rest.world[0], rs, turnArm, shoulderAt);
  place(out[1], rest.world[1], re, turnFore, elbow);
  place(out[2], rest.world[2], rw, turnHand, wrist);
  return wrist.distanceTo(target);
}

/** One wrist key: seconds or clip phase, then forward and height in figure space, then distance from the middle. */
export type Key = readonly [at: number, x: number, y: number, z: number];
const ease = (t: number) => t * t * (3 - 2 * t);
/** Speed through key `i` for one coordinate (monotone cubic): a key on the way is passed, only a turning point stops the hand. */
function speed(keys: readonly Key[], i: number, c: 1 | 2 | 3): number {
  if (!i || i === keys.length - 1) return 0;
  const before = (keys[i][c] - keys[i - 1][c]) / (keys[i][0] - keys[i - 1][0]),
    after = (keys[i + 1][c] - keys[i][c]) / (keys[i + 1][0] - keys[i][0]);
  return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
}
function through(keys: readonly Key[], i: number, u: number, c: 1 | 2 | 3): number {
  const span = keys[i + 1][0] - keys[i][0],
    v = 1 - u;
  return keys[i][c] * (1 + 2 * u) * v * v + keys[i + 1][c] * u * u * (3 - 2 * u) + span * (speed(keys, i, c) * u * v * v - speed(keys, i + 1, c) * u * u * v);
}
/** Smooth curve through keys; `out.z` is mirrored for the left arm by the caller. */
export function keyed(keys: readonly Key[], at: number, side: number, out: Vector3): Vector3 {
  let i = 0;
  while (i < keys.length - 2 && at > keys[i + 1][0]) i++;
  const u = Math.max(0, Math.min(1, (at - keys[i][0]) / (keys[i + 1][0] - keys[i][0])));
  return out.set(through(keys, i, u, 1), through(keys, i, u, 2), side * through(keys, i, u, 3));
}
/** Where the fist rests: the sculpted stance. */
export const stanceWrist = { x: 0.516, y: 0.25, z: 0.649 };
const floorY = stanceWrist.y + 0.01;

/** Metres of one gallop bound. It is the same at every speed, so planted fists and feet never slide: only the cadence follows. */
export const gallopStride = 2.7;
/** Bounds per second once a knuckle walker gallops: few long ones, so its weight shows. Slower gaits keep the crowd's. */
export const gallopCadence = (speed: number): number | undefined => (speed < 2.6 ? undefined : speed / gallopStride);
/** Pelvis drop (m) and chest pitch (rad) of the gallop over one cycle: down onto the fists, then thrown up and forward. */
export function gallop(phase: number): { sink: number; pitch: number } {
  const beat = Math.cos((phase - 0.17) * Math.PI * 2);
  return { sink: 0.1 + 0.05 * beat, pitch: -0.13 * beat };
}

/** The four signature moves: wrist paths in ticks from the start of the windup; the sim's hit is at `windup`. */
const home: Key = [0, stanceWrist.x, stanceWrist.y, stanceWrist.z];
const at = (tick: number, k: Key = home): Key => [tick, k[1], k[2], k[3]];
function moveKeys(move: InfectedSpecialMove, side: number): readonly Key[] | undefined {
  const windup = infectedSpecialMoves[move].windup,
    end = windup + 1 + infectedSpecialRecoveryTicks;
  if (move === 'gorilla.pound')
    return [
      home,
      [16, 0.62, 0.95, 0.66],
      // Beside the crest, not in front of the face; the fists come down around the jaw.
      [windup - 16, 0.16, 1.96, 0.74],
      [windup - 12, 0.12, 2.0, 0.72],
      [windup - 7, 0.4, 1.66, 0.74],
      // Down with the hit: the row changes there, and the crossfade would hold a fist still in the air.
      [windup, 0.86, floorY, 0.56],
      [windup + 14, 0.86, floorY, 0.56],
      at(end),
    ];
  if (move === 'gorilla.grab-slam')
    return [
      home,
      [14, 0.85, 0.85, 0.72],
      [windup - 16, 0.62, 1.72, 0.32],
      [windup - 12, 0.52, 1.78, 0.32],
      [windup - 7, 0.72, 1.46, 0.31],
      [windup, 0.92, floorY, 0.3],
      [windup + 16, 0.92, floorY, 0.34],
      at(end),
    ];
  if (move === 'gorilla.grab-throw')
    return [
      home,
      [14, 0.92, 0.5, 0.26],
      [24, 0.86, 0.66, 0.24],
      // Held over the right shoulder, thrown across the body: the right fist carries through past the middle.
      [windup - 14, side > 0 ? 0.0 : 0.4, 1.8, side > 0 ? 0.62 : 0.02],
      [windup - 10, side > 0 ? -0.06 : 0.36, 1.82, side > 0 ? 0.62 : 0.02],
      [windup + 6, side > 0 ? 1.2 : 1.0, 1.2, side > 0 ? 0.1 : 0.42],
      [windup + 13, side > 0 ? 1.12 : 0.72, side > 0 ? 0.6 : floorY + 0.12, side > 0 ? 0.08 : 0.62],
      [windup + 22, side > 0 ? 0.96 : 0.6, floorY, side > 0 ? 0.4 : 0.66],
      at(end),
    ];
  if (move === 'gorilla.roar') {
    // Rear up and drum the chest beside the open jaws, one fist after the other, then drop back onto the knuckles.
    const keys: Key[] = [home, [12, 0.5, 0.95, 0.8]];
    for (let beat = 0, tick = 20; tick <= windup + 6; beat++, tick += 9) {
      const hit = (beat % 2 === 0) === side < 0;
      keys.push(hit ? [tick, 0.4, 1.12, 0.2] : [tick, 0.3, 1.5, 1.0]);
    }
    keys.push([windup + 20, 0.72, 0.85, 0.66], [windup + 28, 0.6, floorY, 0.65], at(end));
    return keys;
  }
  return undefined;
}
/** The signature move being played, if any. */
export interface KnuckleMove {
  move?: InfectedSpecialMove;
  /** Ticks since the windup started. */
  tick: number;
}
const tracks = new Map<string, readonly Key[]>();
export function moveWrist(m: KnuckleMove, side: number, out: Vector3): { weight: number; lift: number } | undefined {
  if (!m.move) return undefined;
  const key = m.move + side;
  let keys = tracks.get(key);
  if (!keys) {
    keys = moveKeys(m.move, side);
    if (!keys) return undefined;
    tracks.set(key, keys);
  }
  const end = keys[keys.length - 1][0];
  keyed(keys, Math.min(end, m.tick), side, out);
  return {
    weight: ease(Math.max(0, Math.min(1, Math.min(m.tick / 10, (end + 8 - m.tick) / 12)))),
    lift: Math.max(0, Math.min(1, (out.y - stanceWrist.y - 0.1) / 0.8)),
  };
}
/** Body rear of the roar (radians about the level axis, positive raises the chest). */
export function roarRear(m: KnuckleMove): number {
  if (m.move !== 'gorilla.roar') return 0;
  const windup = infectedSpecialMoves['gorilla.roar'].windup;
  return 0.72 * ease(Math.max(0, Math.min(1, Math.min(m.tick / 22, (windup + 28 - m.tick) / 18))));
}
