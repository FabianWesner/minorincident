// What a situation does to a face: fear, resolve, grief, relief, hunger and rage as whole faces, bold enough to read from the game's camera, laid over each
// other by what matters more. `crowd/street/moods.ts` says from the game how much of each there is; `Face` mixes them in here before blows and wounds.
import { clamp, mix } from '../core/math';
import type { Persona } from './face';
import { shapes, type Shape } from './names';

/** 0 to 1 each. */
export type Mood = {
  fear: number; /** Attacks or aims. */ resolve: number; /** A blow just taken; the face makes a wince of its rise. */ pain: number; grief: number; relief: number;
  /** Danger is near, or was a moment ago: nobody smiles and nobody plays with his face. */
  guard: number;
  /** How much of the fear the body shows, back, shoulders and hands. */
  cower: number;
  /** Only the infected: after someone; at his throat. */
  hunger: number; rage: number;
  /** Present only for actors with simulation feelings. */
  bearing?: import('../core/bearing').Bearing;
  anger?: number; slow?: number; lurk?: number; focus?: number;
  /** Crouches behind what is there, arms over the head, while it stays where it is. */
  hides?: number;
  /** With the arms, standing or on the way: 1 waves others along, 2 cheers. */
  gesture?: number;
  /** The place in the world to look at. */
  watch?: number[];
};
export const peace = (): Mood => ({ fear: 0, resolve: 0, pain: 0, grief: 0, relief: 0, guard: 0, cower: 0, hunger: 0, rage: 0 });
/** `lids`: above 0 shut, below 0 torn open; `nod`: head down, radians. */
type Whole = { shape: Partial<Record<Shape, number>>; lids: number; nod: number };
export const wholes = {
  /** Keeps watch: no smile, the brows a little down. */
  guard: { shape: { browDown: 0.55, press: 0.25, frown: 0.4, smile: -0.2 }, lids: -0.04, nod: 0 },
  /** Cheers: laughs with the mouth open, brows up, nothing of the fright left. */
  joy: { shape: { smile: 1.2, open: 0.55, browUp: 0.9 }, lids: 0.12, nod: -0.1 },
  relief: { shape: { browUp: 1.5, fear: 0.5, open: 0.6, smile: -0.1 }, lids: 0.3, nod: -0.12 },
  grief: { shape: { fear: 1, browUp: 0.7, frown: 1, open: 0.08 }, lids: 0.2, nod: 0.02 },
  /** Eyes torn open, brows up and together, the mouth open with its corners down. */
  fear: { shape: { fear: 1.1, browUp: 2, open: 0.72, frown: 0.6, smile: -0.3 }, lids: -0.4, nod: -0.13 },
  resolve: { shape: { browDown: 2.4, press: 0.7, frown: 0.35, sneer: 0.35 }, lids: 0.08, nod: 0.02 },
  anger: { shape: { browDown: 2, sneer: 0.94, bare: 0.85, smile: -0.24 }, lids: 0.18, nod: 0.08 },
  hunger: { shape: { browDown: 1.15, bare: 0.9 }, lids: -0.08, nod: 0.08 },
  rage: { shape: { browDown: 1.7, open: 0.85, sneer: 0.75, bare: 0.1 }, lids: -0.2, nod: -0.02 },
} satisfies Record<string, Whole>;
type Name = keyof typeof wholes;
/** A child's mouth wide open under raised brows looks glad: its corners go down and it opens less. */
const child: Partial<Record<Name, Whole>> = { fear: { shape: { fear: 1.1, browUp: 2, open: 0.42, frown: 0.95 }, lids: -0.4, nod: -0.13 } };
const living: Name[] = ['guard', 'relief', 'grief', 'fear', 'resolve', 'anger', 'joy'], undead: Name[] = ['hunger', 'rage'];
/** How far a shape may go in such a face; the others as ever. */
const bold: Partial<Record<Shape, number>> = { browUp: 2.1, browDown: 2.4 }, B = shapes.map(n => bold[n] ?? 0);
const rows = (from: Partial<Record<Name, Whole>>) => Object.fromEntries(Object.entries(from).map(([n, w]) => [n, Float64Array.from(shapes, s => (w.shape as Partial<Record<Shape, number>>)[s] ?? 0)])) as Partial<Record<Name, Float64Array>>;
const all = rows(wholes), young = rows(child), first = shapes.indexOf('browUp'), press = shapes.indexOf('press'), open = shapes.indexOf('open'), smile = shapes.indexOf('smile');

const cheers = (m: Mood) => (m.gesture ?? 0) > 1.5;
/** Lays the moods over what a face wants; `lids`: how far they squeeze, how far they are torn open. Gives how much of it is a mood, 0 to 1. */
export function felt(m: Mood, p: Persona, want: Float64Array, lids: number[], lean: number[], breath: number, time: number) {
  let much = 0;
  for (const n of p.undead ? undead : living) {
    // Resolve drives fear out of a face, rage the hunger; a watchful face is only half a mood.
    const k = clamp(n === 'fear' ? m.fear * (1 - 0.9 * m.resolve) : n === 'guard' ? 0.8 * m.guard : n === 'joy' ? +cheers(m) : m[n] ?? 0, 0, 1);
    if (k < 0.01) continue;
    const { lids: l, nod } = (p.awake && child[n]) || wholes[n], face = (p.awake && young[n]) || all[n]!, keep = 1 - k;
    for (let i = first; i < want.length; i++) want[i] = want[i] * keep + face[i] * k;
    lids[0] = lids[0] * keep + Math.max(0, l) * k; lids[1] = lids[1] * keep + Math.max(0, -l) * k;
    lean[1] = lean[1] * keep + nod * k;
    // Short breaths through a trembling mouth; a sigh lets the jaw sink.
    if (n === 'fear') { want[open] += k * (0.1 * breath + 0.05 * Math.sin(time * 47)); lean[2] += 0.05 * k; }
    if (n === 'relief') want[open] -= 0.25 * k * breath;
    much = Math.max(much, n === 'guard' ? 0.5 * k : k);
  }
  return much;
}
/** The last word before the muscles: nobody smiles in danger, and pressed lips do not stand open. */
export function sober(m: Mood, want: Float64Array) {
  if (want[smile] > 0 && !cheers(m)) want[smile] *= 1 - m.guard;
  want[press] *= 1 - clamp(1.6 * want[open], 0, 1);
}
/** The most a shape may do, `usual` without a mood. */
export const most = (i: number, usual: number, much: number) => (B[i] ? mix(usual, B[i], much) : usual);
