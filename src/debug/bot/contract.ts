import type { InputDriver } from '../../input/InputDriver';
import type { SimWorld } from '../../sim/root/SimWorld';
export type BotPolicy = 'complete' | 'newbie' | 'idle' | 'aggressive' | 'driver' | 'no-axe' | 'evade-only';
export interface BotOptions {
  street?: 'auto' | 'blvd' | 'commerce' | 'oak';
  route?: 'auto' | 'harbor' | 'lakeshore';
  opening?: 'side' | 'alarm' | 'direct';
}
export type BotFactory = (world: SimWorld, policy: BotPolicy | undefined, options: BotOptions | undefined) => InputDriver | undefined;
export interface BotRegistration {
  id: string;
  create: BotFactory;
  planner?(world: SimWorld): InputDriver;
  defaultPlanner?: boolean;
}

const PLAYER_PROFILES: readonly (BotPolicy | undefined)[] = ['complete', 'newbie', 'evade-only', 'idle'];
export const playerProfile = (policy: BotPolicy | undefined) => Boolean(policy) && PLAYER_PROFILES.includes(policy);
