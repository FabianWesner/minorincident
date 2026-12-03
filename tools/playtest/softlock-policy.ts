/** Defines browser-safe softlock observations supplied by the registered level policies. */
import type { Game } from '../../src/game/Game';
type Context = {
  w: Game['world'];
  m: NonNullable<Game['world']['systems']['missions']>;
  p: NonNullable<ReturnType<Game['world']['entities']['get']>>;
};
export interface SoftlockPolicy {
  level: string;
  invariant(ctx: Context): boolean;
  sample(ctx: Context, row: Record<string, unknown>, invariant: boolean): void;
}
export type SoftlockFactory = () => SoftlockPolicy;
