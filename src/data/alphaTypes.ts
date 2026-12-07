import type { InfectedSpecialMove } from './infected';

export type AlphaType = 'brute' | 'thrower' | 'screamer' | 'leaper' | 'armoured';
export interface AlphaTypeDefinition {
  readonly look: string;
  readonly moves: readonly InfectedSpecialMove[];
  readonly climbsLowBarricades?: boolean;
}

/** Alpha identities and available specials. Selection is a pure function of the level's mix and stable agent key. */
export const alphaTypes: Readonly<Record<AlphaType, AlphaTypeDefinition>> = {
  brute: { look: 'inf.alpha', moves: ['alpha.charge', 'alpha.ground-slam', 'alpha.grab-human'] },
  thrower: { look: 'inf.alpha-worker', moves: ['alpha.grab-throw', 'alpha.living-missile', 'alpha.barrage'] },
  screamer: { look: 'inf.alpha-hoodie', moves: ['alpha.roar'] },
  leaper: { look: 'inf.alpha-suit', moves: ['alpha.pounce'], climbsLowBarricades: true },
  armoured: { look: 'inf.alpha-fire', moves: ['alpha.shield-bash'] },
};
/** Specials of an alpha without a type, tried in this order. */
export const untypedAlphaMoves: readonly InfectedSpecialMove[] = ['alpha.ground-slam', 'alpha.charge'];
/** Support specials (AlphaSupportMoves) of an alpha without a type. */
export const untypedAlphaSupportMoves: readonly InfectedSpecialMove[] = ['alpha.grab-throw', 'alpha.roar'];

/** Stable per-agent pick from a level's Alpha mix (`LevelRules.infected.alphaMix`; authored encounters pick slot n as
 * mix[n % length] instead); without a mix every Alpha is a brute. */
export function alphaTypeFor(mix: readonly AlphaType[] | null, agentKey: number): AlphaType {
  if (!mix) return 'brute';
  return mix[(agentKey >>> 0) % mix.length]!;
}
