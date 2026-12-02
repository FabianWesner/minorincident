/** Shared QA bot policy names and factory contract; implementations belong to their level QA packages. */
import type { InputDriver } from '../../../../src/input/InputDriver';
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import type { L3StreetChoice } from './L3/bot';
import type { L4RouteChoice } from './L4/bot';
import type { L2Opening } from './L2/bot';
export type BotPolicy = 'complete' | 'newbie' | 'idle' | 'aggressive' | 'driver' | 'no-axe' | 'evade-only';
export interface BotOptions {
  street?: L3StreetChoice;
  route?: L4RouteChoice;
  opening?: L2Opening;
}
export type BotFactory = (world: SimWorld, policy: BotPolicy | undefined, options: BotOptions | undefined) => InputDriver | undefined;

const PLAYER_PROFILES: readonly (BotPolicy | undefined)[] = ['complete', 'newbie', 'evade-only', 'idle'];
export const playerProfile = (policy: BotPolicy | undefined) => Boolean(policy) && PLAYER_PROFILES.includes(policy);

export interface BotRegistration {
  id: string;
  create: BotFactory;
  planner?(world: SimWorld): InputDriver;
  defaultPlanner?: boolean;
}
