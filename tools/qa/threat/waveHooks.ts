import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../src/sim/world/types';
import type { WaveReceipt } from './waves';

/** Shared callbacks and cursors used by the level-owned wave admission hooks. */
export interface Wave {
  key: string;
  source: string;
  start: number;
  expected: number | null;
  members: Map<string, number>;
  firstAttack: number | null;
  births: Map<string, number>;
  visible: Set<string>;
  scheduledUntil: number;
}
export interface WaveHookContext {
  world: SimWorld;
  identity(entity: EntitySnapshot): string;
  wave(key: string, start: number, source: string, expected?: number | null): Wave;
  findWave(key: string): Wave | undefined;
  add(wave: Wave, id: number, ledger: string): boolean;
  cursors: Record<string, number>;
  edgeQueues: Map<number, { wave: Wave; remaining: number }[]>;
}
/** Read position in a level's append-only admission log (L4 `emergedIds`, L6 `spawnLog`, L8 `arrivals`), resumed after a
 * retry. A checkpoint retry restores the log to its checkpoint copy, dropping the rows admitted after it; a cursor left past
 * the restored end skips that many rows of every later cohort (g-l8-globals round 4, L8 G-22: a cohort of 3 counted 2).
 * Returns the index to read from and stores it under `key`. */
export function resumeCursor(cursors: Record<string, number>, key: string, logLength: number): number {
  return (cursors[key] = Math.min(cursors[key] ?? 0, logLength));
}
export interface LevelWaveHook {
  bind?(context: WaveHookContext): void;
  beforeTick?(context: WaveHookContext): void;
  afterTick?(context: WaveHookContext): void;
  finish?(context: WaveHookContext, receipt: WaveReceipt, baseFlags: string[]): string[] | undefined;
}

export interface WavePrefix {
  prefix: string;
  exact: boolean;
}
export interface WavePolicy {
  hooks: LevelWaveHook;
  shared: boolean;
  acceptance: WavePrefix[];
  verifyFixtures?(): void;
}
export const ordinaryWaves: WavePolicy = { hooks: {}, shared: false, acceptance: [] };
