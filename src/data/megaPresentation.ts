import type { EntitySnapshot } from '../sim/world/types';
export type PursuitBand = 'distant' | 'approaching' | 'near';
/** Information exposed to presentation has no bearing or world position. */
export const megaBands: Record<PursuitBand, { gain: number; ringPercent: number; label: string }> = {
  distant: { gain: 0.125, ringPercent: 88, label: 'Mega Alpha: distant' },
  approaching: { gain: 0.28, ringPercent: 68, label: 'Mega Alpha: approaching' },
  near: { gain: 0.63, ringPercent: 44, label: 'Mega Alpha: near' },
};
/** Seeded 20–35 s interval, independent of audio wall time and other RNG consumers. */
export function megaCueInterval(seed: number, index: number): number {
  let hash = Math.imul(seed ^ index, 0x45d9f3b);
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
  return 1200 + (((hash ^ (hash >>> 16)) >>> 0) % 901);
}

/** Protect every HUD path, including authored/debug Mega models before pursuit is attached. */
export function isMega(entity: EntitySnapshot | undefined): boolean {
  return (
    !!entity && (!!entity.infected?.pursuit || entity.infected?.variant === 'inf.mega-alpha' || entity.archetype === 'infected.mega-alpha')
  );
}
