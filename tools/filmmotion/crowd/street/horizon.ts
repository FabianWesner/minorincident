import type { EntitySnapshot } from '../../../../src/sim/world/types';
import times from './opening.json' with { type: 'json' };

const forecast: Record<string, Record<string, number>> = times;
export const openingTicks = 20 * 60;
export function expected(id: string) {
  return Object.entries(forecast[id] ?? {}).filter(([, tick]) => tick <= openingTicks).map(([name]) => name);
}

// The measured approaches include arrivals from scripted encounters. Live positions
// take precedence, particularly on checkpoint restore and with different seeds.
export function horizon(id: string, entities: Iterable<EntitySnapshot>, here: { x: number; z: number }, file: (e: EntitySnapshot) => string | undefined) {
  if (!forecast[id]) return;
  const due = new Map(Object.entries(forecast[id]));
  due.set('heroine', 0);
  for (const e of entities) {
    const who = file(e);
    if (!who) continue;
    const distance = Math.hypot(e.transform.x - here.x, e.transform.z - here.z);
    if (e.companion || distance <= 32) due.set(who, 0);
  }
  return due;
}

export function split(cast: string[], due: Map<string, number>) {
  const time = (file: string) => due.get(file) ?? Infinity;
  const sorted = [...cast].sort((a, b) => time(a) - time(b));
  return { first: sorted.filter(f => time(f) <= openingTicks), later: sorted.filter(f => time(f) > openingTicks) };
}
