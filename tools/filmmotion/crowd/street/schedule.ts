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
  ['mother-infected', 'jogger-infected'],
  ['trial-zombie', 'clerk-infected', 'student-infected', 'driver-infected', 'baseball-infected', 'barbecue-infected', 'skater-infected'],
];
type Pair = Pick<FilmFigure, 'file' | 'turned'>;
type RecordOfTime = Record<string, Record<string, Record<string, number>>>;
export function schedule(id: string, cast: string[], table: FigureTable, opening: Set<string>, times: RecordOfTime = arrivals, approach?: Map<string, number>) {
  if (approach) {
    const { first, later } = split(cast, approach);
    const ready = new Set(first);
    // Keep ownership even while a distant body loads. The same entity ID
    // selects the same variant on approach and when turning.
    function choose(_id: number, pair: Pair, infected: boolean) {
      return infected && pair.turned ? pair.turned : pair.file;
    }
    return { first, later, ready, choose, substitutions: [], ...priority(later, ready) };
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
  const reserve = new Map<string, Pair>();
  if (times[id])
    for (const family of groups) {
      const choices = family.flatMap(name => (pairs.has(name) ? [pairs.get(name)!] : []));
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
  const ready = new Set(first),
    fixed = new Map<number, { original: string; replacement: Pair }>();
  const substitutions: { id: number; requested: string; used: string }[] = [];
  function choose(id: number, pair: Pair, infected: boolean) {
    const name = infected && pair.turned ? pair.turned : pair.file;
    // A cured anonymous infected can be assigned a new civilian model.
    // Preserve the choice across a turn, but never give the cured person an infected body.
    const previous = fixed.get(id);
    let used = previous?.original === pair.file ? previous.replacement : undefined;
    if (!used) {
      if (ready.has(pair.file) && (!pair.turned || ready.has(pair.turned))) return name;
      used = reserve.get(pair.file) ?? reserve.get(name);
      if (!used) return name;
      fixed.set(id, { original: pair.file, replacement: used });
      const event = { id, requested: name, used: infected && used.turned ? used.turned : used.file };
      substitutions.push(event);
      console.info('[film substitution]', JSON.stringify(event));
    }
    return infected && used.turned ? used.turned : used.file;
  }
  return { first, later, ready, choose, substitutions, ...priority(later, ready) };
}
