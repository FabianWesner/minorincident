/** Defines read-only browser ledger extensions installed by a level's playtest lifecycle. */
import type { Game } from '../../src/game/Game';
import type { EntitySnapshot } from '../../src/sim/world/types';
export interface LedgerRecord {
  level: string;
  steps: Record<string, { ticks: number; playerWindups: number; groupWindups: number; playerDamage: number; peakAlive: number }>;
  samples: unknown[];
  events: unknown[];
  audioCues: unknown[];
  corpseLife?: unknown[];
  corpseSamples?: unknown[];
  cellarAudio?: { voices: unknown[]; samples: unknown[] };
}
export interface LedgerContext {
  world: Game['world'];
  mission: NonNullable<Game['world']['systems']['missions']>;
  game: Game;
  record: LedgerRecord;
  corpseVertices: boolean;
  roster(at: { x: number; z: number } | undefined, entry: object | undefined): object | null;
  nearbyInfected(living: EntitySnapshot[], player: EntitySnapshot): unknown;
  population(): unknown;
}
export interface LedgerExtension {
  attack(phase: 'before' | 'after', source: number, target: number): void;
  sample(phase: 'before' | 'capture', living: EntitySnapshot[]): object;
}
export type LedgerFactory = (context: LedgerContext) => LedgerExtension;
