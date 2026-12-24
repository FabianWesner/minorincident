import { Matrix4, Vector3 } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { framesPerClip } from '../crowdClipNames';
import { ease } from './pose';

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

/** Mrs Alvarez's apron (assets/skin.mrs-alvarez/figure.py): the socket's share of the front sheet, and the waist it hinges at. */
const panel = 0.25,
  waist = new Vector3(0.145, 0.712, 0);
/** Height of her hip joints and how far the cloth keeps from the axis of a thigh. */
const thighTop = 0.624,
  clear = 0.12,
  /** How far the hem stands out from the waist, as an angle. */
  flare = 0.15;

/**
 * An apron whose front hangs on both thighs and, by a small share, on the unused backpack socket. The thighs alone would fold the
 * sheet into the belly, so the socket is set to what is missing: the sheet turns about the waist, lies over the lap, and in a
 * step leans towards either leg. CrowdLocomotion lays it again once strikes and planted feet have moved the legs.
 */
export function panelSolver(clip: CrowdClip): ((matrices: Float32Array, base: number) => void) | undefined {
  const at = (name: string) => clip.parts.indexOf(name) * 16;
  const [hip, legL, legR, socket] = ['hip', 'legL', 'legR', 'backpackSocket'].map(at);
  if (socket < 0 || !clip.binds) return undefined;
  const bind = (part: number) => new Matrix4().fromArray(clip.binds!, part),
    [hipBind, bindL, bindR] = [hip, legL, legR].map(bind),
    seat = bind(socket).invert(),
    /** The drawn figure is fitted to her standing height. */
    unit = new Vector3().setFromMatrixPosition(bind(legL).invert()).y / thighTop,
    body = new Matrix4(),
    inverse = new Matrix4(),
    left = new Matrix4(),
    right = new Matrix4(),
    sheet = new Matrix4(),
    part = new Matrix4(),
    down = new Vector3();
  const pitch = (leg: Matrix4) => {
    down.set(0, -1, 0).transformDirection(part.multiplyMatrices(inverse, leg));
    return Math.atan2(down.x, -down.y);
  };
  return (matrices, base) => {
    body.fromArray(matrices, base + hip).multiply(hipBind);
    left.fromArray(matrices, base + legL).multiply(bindL);
    right.fromArray(matrices, base + legR).multiply(bindR);
    inverse.copy(body).invert();
    const a = pitch(left),
      b = pitch(right),
      mean = (a + b) / 2,
      // On her back it sinks onto her, on her front the road holds it against her.
      facing = body.elements[1] / Math.hypot(body.elements[0], body.elements[1], body.elements[2]),
      // The hem flares: over level thighs, and on her back, the sheet would stand up by that much.
      flat = flare * Math.max(ease(0.85, 1.35, mean), 0.45 * ease(0.4, 0.9, facing)),
      turn = Math.min(1.7, Math.max(-0.05, mean + 0.75 * (Math.max(a, b) - mean))) - flat,
      cos = Math.cos(turn),
      sin = Math.sin(turn),
      fall = (0.03 * ease(0.4, 0.9, facing) + 0.05 * ease(0.4, 0.9, -facing)) * (1 - ease(0.5, 1, turn)),
      lift = (Math.max(0, clear - waist.x * cos - (waist.y - thighTop) * sin) + 0.014 * ease(0.4, 0.8, Math.max(a, b)) - fall) * unit;
    sheet
      .makeTranslation(waist.x * unit + cos * lift, waist.y * unit + sin * lift, 0)
      .multiply(part.makeRotationZ(turn))
      .multiply(part.makeScale(1, 1 - 0.12 * ease(0.8, 1.5, turn) - 0.2 * ease(1.45, 2, mean), 1 + 0.04 * ease(0.3, 0.8, turn)))
      .multiply(part.makeTranslation(-waist.x * unit, -waist.y * unit, 0))
      .premultiply(body);
    for (let i = 0; i < 16; i++) sheet.elements[i] = (sheet.elements[i] - ((1 - panel) * (left.elements[i] + right.elements[i])) / 2) / panel;
    sheet.multiply(seat).toArray(matrices, base + socket);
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
export function clothLayer(clip: CrowdClip, traits?: { hangingSkirt?: true | 'loose' | 'draped'; lapApron?: boolean }) {
  if (traits?.lapApron) return panelSolver(clip);
  const skirt = traits?.hangingSkirt && skirtJoints(clip);
  return skirt ? (matrices: Float32Array, base: number) => hangSkirt(skirt, matrices, base) : undefined;
}

/** The Grove woman's skirt (assets/skin.civilian-adult-f/figure.py), in her standing metres: the socket's share of its front,
 * her hip joint, the waist it turns about, the length of a thigh, how far cloth keeps from the thigh's axis, the flare of the hem. */
const drape = { share: 0.45, hip: 0.72, waist: new Vector3(0.146, 0.712, 0), thigh: 0.39, clear: 0.115, flare: 0.232 };

/**
 * A skirt front that runs from the waist over whichever knee stands further out, and hangs straight below it. Both thighs and the
 * socket bear it, so the socket is set to what the thighs leave out of that sheet, and either side still leans towards its own leg.
 */
function drapeSolver(clip: CrowdClip): (matrices: Float32Array, base: number) => void {
  const [hip, legL, legR, socket] = ['hip', 'legL', 'legR', 'backpackSocket'].map(name => clip.parts.indexOf(name) * 16);
  const bind = (part: number) => new Matrix4().fromArray(clip.binds!, part),
    [hipBind, bindL, bindR] = [hip, legL, legR].map(bind),
    seat = bind(socket).invert(),
    unit = new Vector3().setFromMatrixPosition(bind(legL).invert()).y / drape.hip,
    { waist, share } = drape,
    body = new Matrix4(),
    inverse = new Matrix4(),
    left = new Matrix4(),
    right = new Matrix4(),
    sheet = new Matrix4(),
    part = new Matrix4(),
    down = new Vector3();
  const pitch = (leg: Matrix4) => {
    down.set(0, -1, 0).transformDirection(part.multiplyMatrices(inverse, leg));
    return Math.atan2(down.x, -down.y);
  };
  /** The turn that takes the cloth just over a knee, less what that thigh already adds on its own side. */
  const over = (thigh: number, mean: number) => {
    const sin = Math.sin(thigh),
      cos = Math.cos(thigh),
      x = drape.thigh * sin + drape.clear * cos - waist.x,
      y = drape.hip - drape.thigh * cos + drape.clear * sin - waist.y;
    return Math.atan2(x, -y) - drape.flare - (1 - share) * (thigh - mean);
  };
  return (matrices, base) => {
    body.fromArray(matrices, base + hip).multiply(hipBind);
    left.fromArray(matrices, base + legL).multiply(bindL);
    right.fromArray(matrices, base + legR).multiply(bindR);
    inverse.copy(body).invert();
    const a = pitch(left),
      b = pitch(right),
      mean = (a + b) / 2,
      size = Math.hypot(body.elements[0], body.elements[1], body.elements[2]),
      facing = body.elements[1] / size,
      level = (left.elements[1] + right.elements[1]) / 2 / size,
      // As she falls back it drops into her lap instead of standing up over her.
      back = ease(0.05, 0.55, facing),
      // On her back it sinks onto her, on her front the road holds it against her.
      // On one knee it hangs across from the raised thigh to the other.
      across = 0.4 * ease(1, 1.6, Math.abs(a - b)) * Math.abs(over(a, mean) - over(b, mean)),
      wrap = Math.min(1.9 - 1.6 * back, Math.max(over(a, mean), over(b, mean), -0.4 * ease(0.4, 0.9, Math.abs(facing))) - across),
      // On her lap it sags between the thighs.
      turn = wrap - 0.42 * ease(0.6, 1, level) * ease(0.6, 1.2, wrap),
      // It is drawn up where a thigh runs ahead of it, or its middle would hang below the sides like a tongue.
      // Over level thighs it bunches up instead of standing out past the knees, and on all fours it gathers on the road.
      long = 1 - 0.26 * ease(0, 0.5, Math.max(a, b) - wrap) * (1 - ease(0.3, 0.8, Math.abs(facing))) - 0.3 * ease(0.35, 0.9, level) * ease(0.6, 1.4, wrap) - 0.24 * ease(0.3, 0.8, -facing) * ease(0.5, 1.1, wrap) - 0.35 * back * ease(0.3, 0.7, wrap);
    sheet
      .makeTranslation(waist.x * unit, waist.y * unit, 0)
      .multiply(part.makeRotationZ(turn))
      .multiply(part.makeScale(1, long, 1))
      .multiply(part.makeTranslation(-waist.x * unit, -waist.y * unit, 0))
      .premultiply(body);
    for (let i = 0; i < 16; i++) sheet.elements[i] = (sheet.elements[i] - ((1 - share) * (left.elements[i] + right.elements[i])) / 2) / share;
    sheet.multiply(seat).toArray(matrices, base + socket);
  };
}

/** The joint that names all cloth of a skirt that bears no weight (`hangingSkirt: 'loose'`). */
export function looseClothJoint(traits: { hangingSkirt?: true | 'loose' | 'draped' } | undefined, parts: readonly string[]): number | undefined {
  return traits?.hangingSkirt === 'loose' ? parts.indexOf('backpackSocket') : undefined;
}

export type SkirtJoints = { legL: number; legR: number; socket: number; seatL: Matrix4; seatR: Matrix4; loose: boolean; drape?: (matrices: Float32Array, base: number) => void };
export function skirtJoints(clip: CrowdClip): SkirtJoints | undefined {
  const [legL, legR, socket] = ['legL', 'legR', 'backpackSocket'].map(name => clip.parts.indexOf(name) * 16);
  if (socket < 0 || !clip.binds) return undefined;
  const rest = new Matrix4().fromArray(clip.binds, socket).invert(),
    seat = (leg: number) => new Matrix4().fromArray(clip.binds!, leg).multiply(rest);
  return { legL, legR, socket, seatL: seat(legL), seatR: seat(legR), loose: clip.looseCloth !== undefined, drape: clip.drapedSkirt ? drapeSolver(clip) : undefined };
}

const middle = new Matrix4(),
  other = new Matrix4();
/** Lay the cloth's joint between the thighs of one pose row. */
export function hangSkirt({ legL, legR, socket, seatL, seatR, loose, drape }: SkirtJoints, matrices: Float32Array, base = 0): void {
  if (drape) return drape(matrices, base);
  // Height of each thigh's forward axis.
  const up = (matrices[base + legL + 1] + matrices[base + legR + 1]) / 2;
  middle.fromArray(matrices, base + legL).multiply(seatL);
  other.fromArray(matrices, base + legR).multiply(seatR);
  for (let i = 0; i < 16; i++) middle.elements[i] = (middle.elements[i] + other.elements[i]) / 2;
  middle.elements[13] -= sag * ease(0.25, 0.95, up);
  // Face down, the front lies between her and the road.
  middle.elements[13] += 0.4 * ease(0.45, 0.9, -up);
  middle.toArray(matrices, base + socket);
}
