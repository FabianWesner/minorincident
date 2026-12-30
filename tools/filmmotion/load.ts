// Figures from their files, in node.
import { sheetOf, type Character } from './cast';
import { find } from './recipes';
import { Figure } from './core/figure';
import { calm } from './core/gait';
import type { Skeleton } from './core/skeleton';
import { World } from './core/world';
import { readGlb, skeletonOf, type Glb } from './measure';

/** Every third point, for the check only: the page takes all (page/joints.ts). The motion must be good with either: a fall is sensitive to a millimetre. */
const third = (g: Glb): Glb => ({ ...g, meshes: g.meshes.map(m => {
  const some = <A extends ArrayLike<number>>(a: A, n: number) => Array.from(a).filter((_, i) => Math.floor(i / n) % 3 === 0) as never;
  return { ...m, position: some(m.position, 3), joint: some(m.joint, 4), weight: some(m.weight, 4) };
}) });
const loaded = new Map<string, { glb: Glb; s: Skeleton }>();
export function load(name: Character) {
  let l = loaded.get(name);
  if (!l) {
    const glb = readGlb(find(name).file);
    loaded.set(name, (l = { glb, s: skeletonOf(name.endsWith('/3') ? third(glb) : glb, sheetOf(name).kg) }));
    sheetOf(name, l.s);
  }
  return l;
}
export const make = (name: Character, world = new World(), at = calm(), seed = 1) => new Figure(load(name).s, sheetOf(name), world, seed, at);
