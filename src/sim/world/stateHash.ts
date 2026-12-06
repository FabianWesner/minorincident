import { fnv1a } from '../../core/Rng';
import type { GameStateSnapshot } from './types';
import { writeRuntimeLevelNumber } from '../level/level';

const canonicalPosition = (value: unknown) => {
  return writeRuntimeLevelNumber(value) ?? value;
};

/** Canonical, key-sorted JSON with floats rounded to 1e-4; excludes perf counters. */
export function canonicalJson(value: unknown): string {
  if (typeof value === 'number') return JSON.stringify(Math.round(value * 1e4) / 1e4);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const normalized = typeof record.completedLevels === 'number' && typeof record.unlockedLevel === 'number'
      ? {
          ...record,
          completedLevels: canonicalPosition(record.completedLevels),
          unlockedLevel: canonicalPosition(record.unlockedLevel),
          ...(record.pending && typeof record.pending === 'object' && typeof (record.pending as Record<string, unknown>).level === 'number'
            ? { pending: { ...(record.pending as Record<string, unknown>), level: canonicalPosition((record.pending as Record<string, unknown>).level) } }
            : {}),
        }
      : record;
    return `{${Object.entries(normalized)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}
export function stateHash(state: GameStateSnapshot): string {
  const { tick, seed, scenario, entities, mission, progression, rng } = state;
  return fnv1a(
    canonicalJson({
      tick,
      seed,
      scenario,
      entities,
      mission,
      progression,
      rng,
      ...(state.destruction ? { destruction: state.destruction } : {}),
      ...(state.controls ? { controls: state.controls } : {}),
      ...(state.combat ? { combat: state.combat } : {}),
      ...(state.interactions ? { interactions: state.interactions } : {}),
      ...(state.props?.length ? { props: state.props } : {}),
    }),
  )
    .toString(16)
    .padStart(8, '0');
}
