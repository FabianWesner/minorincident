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

export type SkirtJoints = { legL: number; legR: number; socket: number; seatL: Matrix4; seatR: Matrix4 };
export function skirtJoints(clip: CrowdClip): SkirtJoints | undefined {
  const [legL, legR, socket] = ['legL', 'legR', 'backpackSocket'].map(name => clip.parts.indexOf(name) * 16);
  if (socket < 0 || !clip.binds) return undefined;
  const rest = new Matrix4().fromArray(clip.binds, socket).invert(),
    seat = (leg: number) => new Matrix4().fromArray(clip.binds!, leg).multiply(rest);
  return { legL, legR, socket, seatL: seat(legL), seatR: seat(legR) };
}

const middle = new Matrix4(),
  other = new Matrix4();
/** Lay the cloth's joint between the thighs of one pose row. */
export function hangSkirt({ legL, legR, socket, seatL, seatR }: SkirtJoints, matrices: Float32Array, base = 0): void {
  // Height of each thigh's forward axis.
  const up = (matrices[base + legL + 1] + matrices[base + legR + 1]) / 2;
  middle.fromArray(matrices, base + legL).multiply(seatL);
  other.fromArray(matrices, base + legR).multiply(seatR);
  for (let i = 0; i < 16; i++) middle.elements[i] = (middle.elements[i] + other.elements[i]) / 2;
  middle.elements[13] -= sag * ease(0.25, 0.95, up);
  middle.toArray(matrices, base + socket);
}
