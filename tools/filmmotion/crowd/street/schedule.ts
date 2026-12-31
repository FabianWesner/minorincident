import { alternates } from './alternates';
import { priority } from './priority';
import { split } from './horizon';
import type { FigureTable, FilmFigure } from '../../../../src/render/characters/film/figureTable';
import arrivals from './arrivals.json' with { type: 'json' };

// Levels without measured approaches use the conservative schedule. Only
// interchangeable roles may wait on that path.
const groups = [
  ['resident-a', 'neighbour-man'],
  ['neighbour-woman', 'office-woman'],
  ['soldier', 'soldier-sergeant'],
  ['policeman', 'policewoman'],
  ['firefighter', 'firefighter-b', 'firefighter-c'],
  ['mother-infected', 'jogger-infected'],
  ['trial-zombie', 'clerk-infected', 'student-infected', 'driver-infected', 'baseball-infected', 'barbecue-infected', 'skater-infected'],
];
type Pair = Pick<FilmFigure, 'file' | 'turned'>;
type RecordOfTime = Record<string, Record<string, Record<string, number>>>;
export function schedule(id: string, cast: string[], table: FigureTable, opening: Set<string>, times: RecordOfTime = arrivals, approach?: Map<string, number>) {
  if (approach) {
    // A named part has no interchangeable understudy, including on a restored checkpoint.
    const due = new Map(approach);
    for (const [look, pair] of Object.entries(table)) {
      if (!look.startsWith('person.') || !cast.includes(pair.file)) continue;
      due.set(pair.file, 0);
      if (pair.turned) due.set(pair.turned, 0);
    }
    const { first, later } = split(cast, due);
    const ready = new Set(first);
    return { first, later, ready, ...alternates(ready), ...priority(later, ready) };
  }
  const ticks = new Map<string, number>(),
    pairs = new Map<string, Pair>();
  const includes = new Set(cast);
  const due = (file: string, tick: number) => ticks.set(file, Math.min(ticks.get(file) ?? Infinity, tick));
  for (const [look, entry] of Object.entries(table)) {
    const observed = times[id]?.[look];
    const tick = opening.has(look) ? 0 : Math.floor(Math.min(...Object.values(observed ?? {})) / 2);
    for (const pair of [entry, ...(entry.also ?? [])]) {
      if (!includes.has(pair.file) || (pair.turned && !includes.has(pair.turned))) continue;
      pairs.set(pair.file, pair);
      due(pair.file, tick);
      if (pair.turned) due(pair.turned, tick);
    }
  }
  // Some anonymous infected also belong to a resident. They cannot be deferred
  // independently of the healthy body that will turn into them.
  const twins = new Set([...pairs.values()].map(pair => pair.turned));
  const reserve = new Map<string, Pair>();
  if (times[id])
    for (const family of groups) {
      const choices = family.flatMap(name => (!twins.has(name) && pairs.has(name) ? [pairs.get(name)!] : []));
      const time = (p: Pair) => Math.min(ticks.get(p.file) ?? Infinity, p.turned ? (ticks.get(p.turned) ?? Infinity) : Infinity);
      choices.sort((a, b) => time(a) - time(b));
      for (const p of choices.slice(1))
        if (time(p) > 90 * 60) {
          reserve.set(p.file, choices[0]);
          if (p.turned) reserve.set(p.turned, choices[0]);
        }
    }
  const later = cast.filter(w => reserve.has(w)).sort((a, b) => ticks.get(a)! - ticks.get(b)!);
  const first = cast
    .filter(w => !reserve.has(w))
    .sort((a, b) => (a === 'heroine' ? -1 : (ticks.get(a) ?? 0)) - (b === 'heroine' ? -1 : (ticks.get(b) ?? 0)));
  const ready = new Set(first);
  return { first, later, ready, ...alternates(ready, reserve), ...priority(later, ready) };
}
