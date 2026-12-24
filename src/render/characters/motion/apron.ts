import { Matrix4, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { framesPerClip } from '../crowdClipNames';
import { DrapedSkirt } from './drapedSkirt';
import { ease } from './pose';
import { skirtSolver } from './skirtCloth';

/** In the hip's axes, metres of the model. */
const forward = new Vector3(1.25, 0.35, 0);
/** Half bent, the thighs lie lower than the cloth between belly and shin: there it sinks onto them. */
const sink = 2.4;

/**
 * The depot clerk's apron hangs by a small share on her unused backpack socket (assets/skin.depot-clerk/drape.py).
 * Bent far over both thighs, the socket goes forward and spreads the cloth over the lap; in a step it stays at the chest.
 */
export function layLap(clip: CrowdClip, matrices: Float32Array, names: readonly string[]): void {
  const at = (name: string) => clip.parts.indexOf(name) * 16;
  const [hip, legL, legR, socket] = ['hip', 'legL', 'legR', 'backpackSocket'].map(at);
  if (socket < 0) return;
  const size = clip.parts.length * 16,
    pelvis = new Matrix4(),
    inverse = new Matrix4(),
    thigh = new Matrix4(),
    down = new Vector3(),
    push = new Vector3();
  for (let frame = 0; frame < matrices.length / size; frame++) {
    // On all fours and getting up the thighs are bent just as far, but the cloth hangs.
    if (/crawl|get-up/.test(names[Math.floor(frame / framesPerClip)] ?? 'crawl')) continue;
    const base = frame * size;
    inverse.copy(pelvis.fromArray(matrices, base + hip)).invert();
    let bend = Infinity;
    for (const leg of [legL, legR]) {
      down.set(0, -1, 0).transformDirection(thigh.fromArray(matrices, base + leg).premultiply(inverse));
      bend = Math.min(bend, Math.atan2(down.x, -down.y));
    }
    const share = ease(0.7, 1.15, bend);
    if (!share) continue;
    push.copy(forward);
    push.y -= sink * (1 - share);
    push.multiplyScalar(share).applyMatrix4(pelvis);
    for (let axis = 0; axis < 3; axis++) matrices[base + socket + 12 + axis] += push.getComponent(axis) - matrices[base + hip + 12 + axis];
  }
}

/** Mrs Alvarez's apron (assets/skin.mrs-alvarez/figure.py): the waist it hinges at, and two heights of its front with the
 * sockets' share there. The share grows towards the hem, so a socket can fold the hem down and leave the cloth above it on the lap. */
const waist = new Vector3(0.145, 0.712, 0),
  upper = { at: new Vector3(0.173, 0.624, 0), share: 0.14 },
  hem = { at: new Vector3(0.18, 0.4234, 0), share: 0.5 };
/** Height of her hip joints and how far the cloth keeps from the axis of a thigh. */
const thighTop = 0.624,
  clear = 0.12,
  /** How far the hem stands out from the waist, as an angle. */
  flare = 0.15,
  /** Cloth keeps this far from the middle of a bent knee, and hangs this far below it. */
  knee = { room: 0.145, drop: 0.13 };

/** Either half of the front is held a hand's breadth beside her middle. */
const beside = 0.1;

const shinJoint = new Vector3(),
  shinWay = new Vector3();
/** Where the hem hangs, in the world, when the cloth falls over this knee. */
function hangOverKnee(matrices: Float32Array, shin: number, front: Vector3, unit: number, out: Vector3): void {
  shinJoint.fromArray(matrices, shin + 12);
  // A shin that slants forward pushes the hem ahead of it.
  shinWay.set(-matrices[shin + 4], -matrices[shin + 5], -matrices[shin + 6]).normalize();
  out.copy(shinJoint).addScaledVector(front, (Math.max(0, shinWay.dot(front)) * knee.drop + knee.room) * unit);
  out.y = Math.max(0.03, shinJoint.y - knee.drop * unit);
}

/** How far either place keeps from the axis of the thigh. */
const room = [0.112, 0.132];
const hipJoint = new Vector3(),
  axis = new Vector3();

const step = new Matrix4();
/** The sheet over one thigh, in the world: turned about the waist by how far the thigh is raised. Returns how much of a lap that makes. */
function foldSheet(sheet: Matrix4, body: Matrix4, raised: number, facing: number, unit: number): number {
  // The hem flares: over a level thigh, and on her back, the sheet would stand up by that much.
  const flat = flare * Math.max(ease(0.75, 1.3, raised), ease(0.3, 0.8, facing) * (0.95 - 0.25 * ease(0.4, 0.9, raised))),
    // Seated, the hem sinks over the knee. On all fours nothing is a lap: the cloth hangs, gathered so its hem clears the road.
    lap = ease(0.75, 1.1, raised) * (1 - ease(0.3, 0.7, -facing)),
    turn = Math.min(1.95, Math.max(-0.05, raised)) - flat - 0.15 * lap,
    // Crouched, the knees come up to her chest: the cloth lies close on the thighs and ends at the knees, or it would stand out like a board.
    tucked = ease(1.66, 2.25, raised),
    cos = Math.cos(turn),
    sin = Math.sin(turn),
    fall = (0.03 * ease(0.4, 0.9, facing) + 0.05 * ease(0.4, 0.9, -facing)) * (1 - ease(0.5, 1, turn)),
    lift =
      (Math.max(0, clear + 0.05 * ease(1.25, 1.6, raised) - waist.x * cos - (waist.y - thighTop) * sin) +
        0.014 * ease(0.4, 0.8, raised) -
        0.022 * ease(1.1, 1.35, raised) -
        fall) *
      unit;
  sheet
    .makeTranslation(waist.x * unit + cos * lift, waist.y * unit + sin * lift, 0)
    .multiply(step.makeRotationZ(turn))
    .multiply(
      step.makeScale(
        1,
        1 -
          0.12 * ease(0.8, 1.5, turn) -
          0.1 * ease(1.45, 2, raised) -
          0.15 * lap -
          0.05 * tucked -
          0.28 * ease(0.3, 0.7, -facing) * ease(0.6, 1.1, turn),
        1 + 0.04 * ease(0.3, 0.8, turn),
      ),
    )
    .multiply(step.makeTranslation(-waist.x * unit, -waist.y * unit, 0))
    .premultiply(body);
  return lap;
}

const fromHip = new Vector3();
/** Pushes both places of the cloth out along `off` until they clear the thigh by their room, by the share `held`. */
function keepOffThigh(
  matrices: Float32Array,
  leg: number,
  shin: number,
  off: Vector3,
  goals: readonly Vector3[],
  held: number,
  aslant: number,
  unit: number,
  size: number,
): void {
  hipJoint.fromArray(matrices, leg + 12);
  axis.fromArray(matrices, shin + 12).sub(hipJoint);
  for (const [i, goal] of goals.entries()) {
    fromHip.subVectors(goal, hipJoint);
    const along = fromHip.dot(axis) / axis.lengthSq(),
      short = (room[i] + 0.025 * aslant) * unit * size - fromHip.addScaledVector(axis, -Math.min(1, Math.max(0, along))).dot(off);
    if (short > 0) goal.addScaledVector(off, short * held * Math.max(aslant, ease(1.15, 0.95, along)));
  }
}

const across = new Vector3();
/** Where the hem hangs, in the world, below the place where the cloth lies on the thigh: clear of the knee, at its own length. */
function hangFromThigh(
  matrices: Float32Array,
  shin: number,
  front: Vector3,
  unit: number,
  length: number,
  [upper, hem]: readonly Vector3[],
  out: Vector3,
): Vector3 {
  across.set(-front.z, 0, front.x);
  const ahead = Math.min(hem.dot(front), shinJoint.fromArray(matrices, shin + 12).dot(front) + knee.room * unit) - upper.dot(front);
  out
    .copy(upper)
    .addScaledVector(across, hem.dot(across) - upper.dot(across))
    .addScaledVector(front, ahead);
  out.y -= Math.sqrt(Math.max(0, length ** 2 - ahead ** 2));
  return out;
}

/**
 * An apron whose front hangs, on either side, on that thigh and by a small share on a socket she never uses: the backpack's for the
 * right half, the left weapon's for the left one; down the middle one half passes into the other. The thigh alone would fold the sheet
 * into the belly, so its socket is set to what is missing: each half turns about the waist, lies over its own thigh, and falls over
 * the knee when she leans over it. So a knee that comes up alone lifts its half and never comes through. CrowdLocomotion lays it
 * again once strikes and planted feet have moved the legs.
 */
export function panelSolver(clip: CrowdClip): ((matrices: Float32Array, base: number) => void) | undefined {
  const at = (name: string) => clip.parts.indexOf(name) * 16;
  const hip = at('hip');
  if (at('backpackSocket') < 0 || at('weaponSocketL') < 0 || !clip.binds) return undefined;
  const bind = (part: number) => new Matrix4().fromArray(clip.binds!, part),
    hipBind = bind(hip),
    /** The drawn figure is fitted to her standing height. */
    unit = new Vector3().setFromMatrixPosition(bind(at('legL')).invert()).y / thighTop,
    halves = (['R', 'L'] as const).map(side => {
      const socket = at(side === 'R' ? 'backpackSocket' : 'weaponSocketL'),
        z = side === 'R' ? beside : -beside;
      return {
        leg: at('leg' + side),
        shin: at('shin' + side),
        socket,
        legBind: bind(at('leg' + side)),
        kneeRest: bind(at('shin' + side)).invert().elements[14],
        seat: bind(socket).invert(),
        rests: [upper.at, hem.at].map(v => v.clone().setZ(z).multiplyScalar(unit)),
      };
    }),
    body = new Matrix4(),
    inverse = new Matrix4(),
    thigh = new Matrix4(),
    sheet = new Matrix4(),
    part = new Matrix4(),
    [down, front, joint, fallen] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()],
    [x, y, z, origin] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()],
    goals = [new Vector3(), new Vector3()];
  return (matrices, base) => {
    body.fromArray(matrices, base + hip).multiply(hipBind);
    inverse.copy(body).invert();
    const size = Math.hypot(body.elements[0], body.elements[1], body.elements[2]),
      // On her back it sinks onto her, on her front the road holds it against her.
      facing = body.elements[1] / size,
      upright = ease(0.35, 0.7, body.elements[5] / size);
    front.set(body.elements[0], 0, body.elements[2]).normalize();
    for (const { leg, shin, socket, legBind, kneeRest, seat, rests } of halves) {
      thigh.fromArray(matrices, base + leg).multiply(legBind);
      down.set(0, -1, 0).transformDirection(part.multiplyMatrices(inverse, thigh));
      const raised = Math.atan2(down.x, -down.y);
      const lap = foldSheet(sheet, body, raised, facing, unit);
      for (const [i, goal] of goals.entries()) goal.copy(rests[i]).applyMatrix4(sheet);
      // Knees that part take their halves with them.
      const aside = joint.setFromMatrixPosition(part.fromArray(matrices, base + shin).premultiply(inverse)).z - kneeRest;
      z.setFromMatrixColumn(body, 2).multiplyScalar(
        ease(0.2, 0.6, raised) * Math.sign(rests[0].z) * Math.min(0.12 * unit, Math.max(-0.04 * unit, aside * Math.sign(rests[0].z))),
      );
      goals[0].addScaledVector(z, 0.45);
      goals[1].add(z);
      // Seated, its hem sinks a little over the edge of the knee.
      goals[1].y -= 0.04 * lap * ease(0.6, 0.9, body.elements[5] / size) * ease(0.3, 0.1, -facing) * unit * size;
      // On her feet, the cloth falls from the raised thigh: its hem hangs just clear of the knee instead of standing out like a board.
      const hangs = upright * ease(0.2, 0.5, raised) * ease(1.35, 1.0, raised);
      if (hangs)
        goals[1].lerp(hangFromThigh(matrices, base + shin, front, unit * size, rests[0].distanceTo(rests[1]) * size, goals, fallen), hangs);
      // Leaning over a bent knee, with her feet under her, the cloth falls over it.
      const over = ease(0.55, 1.0, raised) * ease(0.12, 0.42, -facing) * upright;
      if (over) {
        hangOverKnee(matrices, base + shin, front, unit * size, fallen);
        goals[1].lerp(fallen, over);
      }
      // Whatever the pose, neither place sinks into the thigh. On her side the hem is flung past the knee: held there as well,
      // or the knee comes through above it.
      const held = ease(0.15, 0.4, raised) * (1 - over);
      const aslant = (1 - upright) * ease(0.7, 0.4, Math.abs(facing));
      if (held) keepOffThigh(matrices, base + leg, base + shin, x.setFromMatrixColumn(sheet, 0).normalize(), goals, held, aslant, unit, size);
      // There the lower half lies on the road.
      for (const goal of goals) goal.y += Math.max(0, 0.09 - goal.y) * aslant;
      // The cloth faces away from the line between them, wherever that has gone. Over a raised
      // thigh it lies flat: its round front would hang down beside the knee in points.
      const thick = x.setFromMatrixColumn(sheet, 0).length();
      x.subVectors(goals[0], goals[1])
        .cross(z.setFromMatrixColumn(sheet, 2))
        .setLength(thick * (1 - 0.55 * ease(0.3, 1, raised)));
      // The socket's place for either point, then the sheet through both.
      for (const [i, { share }] of [upper, hem].entries())
        goals[i].addScaledVector(joint.copy(rests[i]).applyMatrix4(thigh), share - 1).divideScalar(share);
      x.addScaledVector(joint.setFromMatrixColumn(thigh, 0), hem.share - 1).divideScalar(hem.share);
      z.setFromMatrixColumn(sheet, 2)
        .addScaledVector(joint.setFromMatrixColumn(thigh, 2), hem.share - 1)
        .divideScalar(hem.share);
      y.subVectors(goals[0], goals[1])
        .addScaledVector(x, rests[1].x - rests[0].x)
        .divideScalar(rests[0].y - rests[1].y);
      origin.copy(goals[1]).addScaledVector(x, -rests[1].x).addScaledVector(y, -rests[1].y).addScaledVector(z, -rests[1].z);
      sheet
        .makeBasis(x, y, z)
        .setPosition(origin)
        .multiply(seat)
        .toArray(matrices, base + socket);
    }
  };
}

/** The same for every row of an atlas. */
export function layPanel(clip: CrowdClip, matrices: Float32Array): void {
  const lay = panelSolver(clip);
  if (lay) for (let base = 0; base < matrices.length; base += clip.parts.length * 16) lay(matrices, base);
}

/** How far, in metres, the cloth's joint sinks when both thighs lie level. */
const sag = 0.34;

/**
 * A skirt whose front hangs by a small share on the unused backpack socket (assets/skin.civilian-woman-a/sculpt.py).
 * The socket rides between the thighs and sinks as the thighs turn their fronts up, so the cloth lies on her lap and on her legs
 * instead of standing over them like a shell.
 */
export function sinkSkirt(clip: CrowdClip, matrices: Float32Array): void {
  const skirt = skirtJoints(clip);
  if (skirt) for (let base = 0; base < matrices.length; base += clip.parts.length * 16) hangSkirt(skirt, matrices, base);
}

/** Whatever hangs over the legs of this figure, for passes that move the legs of a row afterwards. */
export function clothLayer(clip: CrowdClip, traits?: { hangingSkirt?: true | 'loose' | 'draped' | 'kneeFall'; lapApron?: boolean }) {
  if (traits?.lapApron) return panelSolver(clip);
  const skirt = traits?.hangingSkirt && skirtJoints(clip);
  return skirt ? (matrices: Float32Array, base: number) => hangSkirt(skirt, matrices, base) : undefined;
}

/** What a clip has to know of its figure's skirt: its front lies over the knees, and falls over them when she sits. */
export function skirtDrape(traits: { hangingSkirt?: true | 'loose' | 'draped' | 'kneeFall' } | undefined): boolean | 'kneeFall' {
  return traits?.hangingSkirt === 'kneeFall' ? 'kneeFall' : traits?.hangingSkirt === 'draped';
}

/** The joint that names all cloth of a skirt that bears no weight (`hangingSkirt: 'loose'`). */
export function looseClothJoint(
  traits: { hangingSkirt?: true | 'loose' | 'draped' | 'kneeFall' } | undefined,
  parts: readonly string[],
): number | undefined {
  return traits?.hangingSkirt === 'loose' ? parts.indexOf('backpackSocket') : undefined;
}

export type SkirtJoints = { hip: number; legL: number; legR: number; socket: number; rest: Matrix4; seatL: Matrix4; seatR: Matrix4; loose: boolean; drape?: (matrices: Float32Array, base: number) => void; cloth?: (matrices: Float32Array, base: number) => void };
export function skirtJoints(clip: CrowdClip): SkirtJoints | undefined {
  const [hip, legL, legR, socket] = ['hip', 'legL', 'legR', 'backpackSocket'].map(name => clip.parts.indexOf(name) * 16);
  if (socket < 0 || !clip.binds) return undefined;
  const rest = new Matrix4().fromArray(clip.binds, socket).invert(),
    seat = (leg: number) => new Matrix4().fromArray(clip.binds!, leg).multiply(rest);
  return { hip, legL, legR, socket, rest, seatL: seat(legL), seatR: seat(legR), loose: clip.looseCloth !== undefined, drape: clip.drapedSkirt ? drapeOf(clip) : undefined, cloth: skirtSolver(clip) };
}

function drapeOf(clip: CrowdClip) {
  const skirt = new DrapedSkirt(clip);
  return (matrices: Float32Array, base: number) => skirt.lay(matrices, base);
}

/** How steeply the joint of a loose skirt leans, and how far ahead of her middle the front hem hangs, in metres. */
const behind = { fall: 1.7, lift: 1, front: 0.24 };
const middle = new Matrix4(),
  other = new Matrix4();
/** Lay the cloth's joint between the thighs of one pose row. */
export function hangSkirt(skirt: SkirtJoints, matrices: Float32Array, base = 0): void {
  if (skirt.drape) skirt.drape(matrices, base);
  else hangBetween(skirt, matrices, base);
  skirt.cloth?.(matrices, base);
}
function hangBetween({ hip, legL, legR, socket, rest, seatL, seatR, loose }: SkirtJoints, matrices: Float32Array, base: number): void {
  // Height of each thigh's forward axis.
  const up = (matrices[base + legL + 1] + matrices[base + legR + 1]) / 2;
  middle.fromArray(matrices, base + legL).multiply(seatL);
  other.fromArray(matrices, base + legR).multiply(seatR);
  for (let i = 0; i < 16; i++) middle.elements[i] = (middle.elements[i] + other.elements[i]) / 2;
  middle.elements[13] -= sag * ease(0.25, 0.95, up);
  // Face down, the front lies between her and the road.
  middle.elements[13] += 0.4 * ease(0.45, 0.9, -up);
  // The joint leans about the front hem: on all fours the back of a loose skirt falls over her seat and thighs, under a lap it stays up.
  if (loose) {
    const bowed = -matrices[base + hip + 1],
      fours = ease(0.45, 0.85, bowed) * (1 - ease(0.3, 0.6, -up)) * (1 - ease(0.35, 0.65, up)),
      lean = behind.fall * fours - behind.lift * ease(0.25, 0.95, up) * (1 - ease(0.05, 0.35, bowed));
    if (lean) for (let i = 0; i < 16; i += 4) middle.elements[i + 1] += lean * (rest.elements[i] - (i === 12 ? behind.front : 0));
  }
  middle.toArray(matrices, base + socket);
}
