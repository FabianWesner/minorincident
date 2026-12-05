import type { InputDriver } from '../../input/InputDriver';
import type { SimWorld } from '../../sim/root/SimWorld';
export type BotPolicy = 'complete' | 'newbie' | 'idle' | 'aggressive' | 'driver' | 'no-axe' | 'evade-only';
/** Shared transport only; option names and allowed values belong to the level policy that consumes them. */
export type BotOptions = Readonly<Record<string, string>>;
export type BotFactory = (world: SimWorld, policy: BotPolicy | undefined, options: BotOptions | undefined) => InputDriver | undefined;
export interface BotRegistration {
  id: string;
  create: BotFactory;
  planner?(world: SimWorld): InputDriver;
  defaultPlanner?: boolean;
}

const PLAYER_PROFILES: readonly (BotPolicy | undefined)[] = ['complete', 'newbie', 'evade-only', 'idle'];
export const playerProfile = (policy: BotPolicy | undefined) => Boolean(policy) && PLAYER_PROFILES.includes(policy);
