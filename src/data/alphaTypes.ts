import type { InfectedSpecialMove } from './infected';

export type AlphaType = 'brute' | 'thrower' | 'screamer' | 'leaper' | 'armoured';
export interface AlphaTypeDefinition {
  readonly look: string;
  readonly moves: readonly InfectedSpecialMove[];
  readonly climbsLowBarricades?: boolean;
}

/** Alpha identities and available specials. Selection is a pure function of the level's mix and entity id. */
export const alphaTypes: Readonly<Record<AlphaType, AlphaTypeDefinition>> = {
  brute: { look: 'inf.alpha', moves: ['alpha.charge', 'alpha.ground-slam', 'alpha.grab-human'] },
  thrower: { look: 'inf.alpha-worker', moves: ['alpha.grab-throw', 'alpha.living-missile', 'alpha.barrage'] },
  screamer: { look: 'inf.alpha-hoodie', moves: ['alpha.roar'] },
  leaper: { look: 'inf.alpha-suit', moves: ['alpha.pounce'], climbsLowBarricades: true },
  armoured: { look: 'inf.alpha-fire', moves: ['alpha.shield-bash'] },
};
/** Specials of an alpha without a type, and the mega alpha's own special list (tried in this order). */
export const untypedAlphaMoves: readonly InfectedSpecialMove[] = ['alpha.ground-slam', 'alpha.charge'];
export const megaAlphaMoves: readonly InfectedSpecialMove[] = ['alpha.grab-throw', 'alpha.ground-slam', 'alpha.pounce', 'alpha.charge'];
/** Support specials (AlphaSupportMoves) of an alpha without a type and of the mega alpha, which adds the rage moves in its rage phase. */
export const untypedAlphaSupportMoves: readonly InfectedSpecialMove[] = ['alpha.grab-throw', 'alpha.roar'];
export const megaSupportMoves: readonly InfectedSpecialMove[] = ['alpha.grab-throw', 'alpha.living-missile', 'alpha.roar'];
export const megaRageSupportMoves: readonly InfectedSpecialMove[] = ['alpha.barrage'];

/** Stable per-entity pick from a level's Alpha mix (`LevelRules.infected.alphaMix`; authored encounters pick slot n as
 * mix[n % length] instead); without a mix every Alpha is a brute. */
export function alphaTypeFor(mix: readonly AlphaType[] | null, entityId: number): AlphaType {
  if (!mix) return 'brute';
  return mix[(entityId >>> 0) % mix.length]!;
}
