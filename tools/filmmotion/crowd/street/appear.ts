// Which film figures a level can show, read from the level itself: whom its crowd registers, who stands in it, its own data, and the town's people, any of whom may turn.
import { openingTicks } from './horizon';
import { lookModelOf } from '../../../../src/render/npc/civilian/shared';
import type { FigureTable } from '../../../../src/render/characters/film/figureTable';
import { pedestrianBodies } from '../../../../src/data/npcs';
import { presentationOf, viewConfigOf } from '../../../../src/presentation/levelPresentation';
import type { EntitySnapshot } from '../../../../src/sim/world/types';
import type { SimWorld } from '../../../../src/sim/root/SimWorld';

/** What the game's crowd registers for a level (CrowdView.definitions): an infected is always drawn as one of these. */
type Registered = Iterable<readonly [string, { asset: string }]>;
export function identityOf(world: SimWorld, entity: EntitySnapshot) {
  return presentationOf(world).cast?.identity?.(world, entity);
}

/** A scripted lurker walks as a civilian in the simulation. Its glowing
 * eyes and shamble call for the same twin as a real turn. */
export function looksInfected(e: EntitySnapshot): boolean {
  const c = e.civilian;
  return !!e.infected || (!!c?.eyesGlow && c.adult !== false && c.story?.clip === 'shamble');
}

/** Every look named anywhere in plain data. */
function named(data: unknown, looks: Set<string>, table: FigureTable) {
  const seen = new Set<unknown>(), left = [data];
  while (left.length) {
    const x = left.pop();
    if (typeof x === 'string') { if (x in table) looks.add(x); continue; }
    // Rows of numbers are maps and ways.
    if (!x || typeof x !== 'object' || seen.has(x) || ArrayBuffer.isView(x) || (Array.isArray(x) && typeof x[0] === 'number')) continue;
    seen.add(x);
    for (const v of x instanceof Map ? [...x.keys(), ...x.values()] : x instanceof Set ? x : Object.values(x)) left.push(v);
  }
}
/** The looks of the game that a level can show. */
export function looksOf(world: SimWorld, registered: Registered, table: FigureTable) {
  const looks = new Set<string>([...pedestrianBodies, 'npc.civilian-kid']);
  for (const [key, { asset }] of registered) looks.add(key).add(asset);
  for (const e of world.entities.iterate()) { const look = lookModelOf(e); if (look) looks.add(look); }
  named([presentationOf(world).cast?.looks?.(world), viewConfigOf(world).crowd, world.level, world.rules], looks, table);
  return looks;
}
/** The files for them, twins included, of those that are `there`: a person without his twin stays the game's (who.ts). */
export function castOf(looks: Iterable<string>, table: FigureTable, there: Record<string, unknown>) {
  const cast = new Set(['heroine']);
  for (const look of looks) for (const { file, turned } of table[look] ? [table[look], ...(table[look].also ?? [])] : [])
    if (there[file] && (!turned || there[turned])) { cast.add(file); if (turned) cast.add(turned); }
  return [...cast].filter(who => there[who]);
}

const restores = new WeakSet<SimWorld>();
export function restoring(world: SimWorld, active: boolean) {
  if (active) restores.add(world);
  else restores.delete(world);
}

export function restoredCast(world: SimWorld, cast: string[]) {
  const started = Object.values(world.systems.missions?.state.steps ?? {}).some(step => step.status === 'completed');
  if (restores.has(world) || started) return new Map(cast.map(file => [file, 0]));
}

/** The files of whom the level needs first from where it is now. */
export function firstFiles(world: SimWorld, table: FigureTable) {
  return (presentationOf(world).cast?.looks?.(world) ?? []).flatMap(({ look, first }) =>
    (first && table[look] ? [table[look], ...(table[look].also ?? [])] : []).flatMap(({ file, turned }) => (turned ? [file, turned] : [file])),
  );
}

/** Prioritise the first arrivals without delaying anyone already in range. */
export function reserveOpening(world: SimWorld, due: Map<string, number>, table: FigureTable) {
  for (const { look, first, soon } of presentationOf(world).cast?.looks?.(world) ?? []) {
    const entry = table[look];
    if (!entry) continue;
    if (soon) due.set(entry.file, Math.min(due.get(entry.file) ?? Infinity, openingTicks + 1));
    if (!first) continue;
    for (const pair of [entry, ...(entry.also ?? [])]) {
      due.set(pair.file, 0);
      if (pair.turned) due.set(pair.turned, 0);
    }
  }
}
