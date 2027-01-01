// Where a weapon stands before her own eyes, and the way of a blow or a throw through the picture. Metres from the lens: left, up and
// ahead, the axes of the figure. A weapon lies along its model's X (barrel, blade), its Y is up.
import { clamp, cross, ease, mix, qbasis, qslerp, unit, type Vec } from '../../core/math';
import type { Weapon } from '../../core/weapons';

/** The point of the grip, and the turn of the weapon there. */
export type Frame = { at: number[]; turn: number[] };
/** Right, up and ahead: as one thinks of a picture. */
const to = (right: number, up: number, ahead: number) => [-right, up, ahead];

/** The weapon along `way`, its upper side as near to `up` as that allows. */
export function along(at: number[], way: Vec, up: Vec): Frame {
  const x = unit(Array.from(way)), z = unit(cross([], x, up));
  return { at, turn: Array.from(qbasis([], x, cross([], z, x), z)) };
}
/** The same for what strikes: `edge` goes ahead in the blow. */
function swung(w: Weapon, at: number[], way: number[], edge: number[]) {
  const ahead = edge.map(v => -v);
  // A long handle behind the hands stays away from her face.
  if ((w.back ?? 0) < -0.35) at = at.map((v, k) => v + [-0.02, -0.06, 0.15][k]);
  // The edge of a blade is on its side, the one of an axe below the handle.
  return along(at, way, w.blade ? cross([], ahead, way) : ahead);
}
export function between(a: Frame, b: Frame, t: number): Frame {
  return { at: a.at.map((x, k) => mix(x, b.at[k], t)), turn: Array.from(qslerp([], a.turn, b.turn, t)) };
}

/** What the cross lies on, for the line of a barrel. */
const aimed = 9;
const grips: Partial<Record<Weapon['kind'], number[]>> = { pistol: to(0.085, -0.125, 0.43), long: to(0.14, -0.215, 0.48), thrown: to(0.13, -0.15, 0.4) };
/** Those that are larger than the others of their kind. */
const own: Record<string, number[]> = { 'wpn.rocket-launcher': to(0.23, -0.34, 0.6), 'wpn.nail-gun': to(0.1, -0.16, 0.43), 'wpn.machine-gun': to(0.14, -0.215, 0.47), 'wpn.flamethrower': to(0.15, -0.23, 0.47) };

/** Ready: low on the right. `size`: of the weapon as it is drawn. */
export function stance(w: Weapon, size: number): Frame {
  if (w.kind === 'two') return swung(w, to(0.12, -0.15, 0.46), to(0.1, 0.66, 0.74), to(0, -0.5, 1));
  if (w.kind === 'one') return swung(w, to(0.14, -0.155, 0.42), to(-0.08, 0.66, 0.74), to(0, -0.5, 1));
  const at = own[w.model] ?? grips[w.kind]!;
  if (w.kind === 'thrown') return along(at.slice(), to(-0.15, 0.1, 1), to(0, 1, 0));
  // A tube leans to the right, or it would hide both hands below it.
  const up = unit(to(w.model === 'wpn.rocket-launcher' ? 0.55 : 0, 1, 0)), muzzle = at.map((v, k) => v + up[k] * w.hit[1] * size + [0, 0, w.hit[0] * size][k]);
  return along(at.slice(), [0, 0, aimed].map((v, k) => v - muzzle[k]), up);
}

type Blow = 'forehand' | 'backhand' | 'overhead';
export const isBlow = (name?: string): name is Blow => name === 'forehand' || name === 'backhand' || name === 'overhead';
/** Drawn back, at the hit and run out: the grip, the way the handle points, and where its edge goes. */
const blows: Record<Blow, [number[], number[], number[]][]> = {
  overhead: [
    [to(0.13, -0.07, 0.42), to(0.3, 0.6, 0.66), to(0, 0.5, 1)],
    [to(0.05, -0.145, 0.53), to(-0.03, 0.02, 1), to(0, -1, 0)],
    [to(0.03, -0.18, 0.5), to(-0.12, -0.36, 0.9), to(0, -1, -0.3)],
  ],
  forehand: [
    [to(0.19, -0.12, 0.42), to(0.7, 0.34, 0.56), to(-0.6, 0, 1)],
    [to(0.05, -0.135, 0.53), to(-0.02, 0.05, 1), to(-1, -0.1, 0)],
    [to(-0.05, -0.15, 0.45), to(-0.68, -0.04, 0.66), to(-0.6, 0, -1)],
  ],
  backhand: [
    [to(-0.03, -0.12, 0.43), to(-0.66, 0.34, 0.6), to(0.6, 0, 1)],
    [to(0.05, -0.135, 0.53), to(0.02, 0.05, 1), to(1, -0.1, 0)],
    [to(0.15, -0.15, 0.45), to(0.7, -0.04, 0.62), to(0.6, 0, -1)],
  ],
};
/** Seconds from the hit until the arms have run out, stay there, and are back. */
const out = 0.11, stay = 0.17, back = 0.45;
export const blowEnds = back;

/** `t`: seconds since it began; `hit`: when it lands; `from`: where the hands were; `mark`: what it meets, from the lens. */
export function blow(w: Weapon, name: Blow, t: number, hit: number, from: Frame, rest: Frame, mark?: number[]): Frame {
  const [drawn, lands, ends] = blows[name].map(([at, way, edge]) => swung(w, at, way, edge)), draw = 0.55 * hit;
  if (mark) {
    // The head of it goes to who is hit, as far as that is well inside the picture.
    const z = Math.max(0.8, mark[2]), goal = [clamp(mark[0], -0.4 * z, 0.4 * z), clamp(mark[1], -0.26 * z, 0.2 * z), z], [at, , edge] = blows[name][1];
    Object.assign(lands, swung(w, at, goal.map((v, k) => v - at[k]), edge));
  }
  if (t < draw) return between(from, drawn, ease(0, draw, t));
  if (t < hit) return between(drawn, lands, ((t - draw) / (hit - draw)) ** 1.7);
  const after = t - hit;
  if (after < stay) return between(lands, ends, 1 - (1 - Math.min(1, after / out)) ** 2);
  return between(ends, rest, ease(stay, back, after));
}

const thrown = [[to(0.07, -0.01, 0.56), to(-0.1, 0.25, 1)], [to(-0.02, -0.15, 0.55), to(-0.3, -0.5, 1)]] as const;
/** Seconds until it has left the hand, and until the empty hand is out of the picture. */
export const leaves = 0.07, empty = 0.32;
/** A hand that was empty brings it from below. */
export const below = (f: Frame): Frame => ({ at: [f.at[0], f.at[1] - 0.25, f.at[2]], turn: f.turn });
export function toss(t: number, from: Frame): Frame {
  const [up, down] = thrown.map(([at, way]) => along(at, way, to(0, 1, 0)));
  return t < leaves ? between(from, up, t / leaves) : between(up, down, ease(leaves, 0.24, t));
}
