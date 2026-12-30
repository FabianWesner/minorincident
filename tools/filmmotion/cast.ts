// The figures there are, each with its files. How they move stands in their recipes (filmfig/figures) and nowhere else; the test bodies
// have none and leave it to the body. Nothing else in the tools asks for a name.
import { pixar } from '../filmlab/root';
import data from './cast.json' with { type: 'json' };
import heroine from '../filmfig/figures/heroine.json' with { type: 'json' };
import resident from '../filmfig/figures/resident-a.json' with { type: 'json' };
import alpha from '../filmfig/figures/trial-alpha.json' with { type: 'json' };
import zombie from '../filmfig/figures/trial-zombie.json' with { type: 'json' };
import { character, type Motion, type Sheet } from './core/characters';
import { fit } from './core/nature';
import type { Skeleton } from './core/skeleton';

const home = pixar + '/';
/** `file`: what the page plays (play/models.ts writes play-src); the tools in node measure the same. */
export type Entry = { file: string; light?: string; motion: Motion };
const recipes = Object.fromEntries([heroine, resident, alpha, zombie].map(r => [r.name, r.motion as Motion]));
export const cast = Object.fromEntries(Object.entries(data as Record<string, { file: string; recipe?: string; motion?: Motion }>).map(([n, e]) => [n, { file: home + e.file, motion: e.motion ?? recipes[e.recipe!] }])) as Record<string, Entry>;
export type Character = string;
const made = new Map<string, Sheet>();
/** `body`: its skeleton, once that is known. A recipe without a sheet is complete only then; from then on everybody gets that one. */
export function sheetOf(name: Character, body?: Skeleton): Sheet {
  let s = made.get(name);
  if (!s) {
    if (!cast[name]) throw new Error(`no figure "${name}" in cast.json. Known: ${Object.keys(cast).join(', ')}`);
    made.set(name, (s = character(cast[name].motion)));
  }
  if (s && s.byBody && body) made.set(name, (s = fit(s, body)));
  return s;
}
/** One more figure while the program runs: a recipe that was built (recipes.ts, filmfig/lineup). */
export function enlist(name: Character, entry: Entry) {
  cast[name] = entry;
  made.delete(name);
}
