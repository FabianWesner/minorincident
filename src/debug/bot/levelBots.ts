/**
 * The QA bot registry: which InputDriver plays a level or a fixture arena under a policy. testApi (bot.start) and
 * Inspection (bot courier) start bots only through `startBot`, so neither they nor the Game name a bot class. QA-only:
 * reached from src/debug alone, never from the public bundle.
 */
import type { InputDriver } from '../../input/InputDriver';
import type { SimWorld } from '../../sim/root/SimWorld';
import { BarricadeBot } from './BarricadeBot';
import { Driver } from './Driver';
import { LevelOneBot, type L1Profile } from '../../levels/L1/debug/LevelOneBot';
import { LevelTwoBot, type L2Opening, type L2Profile } from '../../levels/L2/debug/LevelTwoBot';
import { LevelThreeBot, type L3Profile, type L3StreetChoice } from '../../levels/L3/debug/LevelThreeBot';
import { LevelFourBot, type L4Profile, type L4RouteChoice } from '../../levels/L4/debug/LevelFourBot';
import { LevelFiveBot, type L5Profile } from '../../levels/L5/debug/LevelFiveBot';
import { LevelSixBot, type L6Profile } from '../../levels/L6/debug/LevelSixBot';
import { LevelSevenBot } from '../../levels/L7/debug/LevelSevenBot';
import { LevelEightBot } from '../../levels/L8/debug/LevelEightBot';
import { LevelNineBot } from '../../levels/L9/debug/LevelNineBot';
import { LevelTenBot } from '../../levels/L10/debug/LevelTenBot';

export type BotPolicy = 'complete' | 'newbie' | 'idle' | 'aggressive' | 'driver' | 'no-axe' | 'evade-only';
export interface BotOptions {
  street?: L3StreetChoice;
  route?: L4RouteChoice;
  opening?: L2Opening;
}
type BotFactory = (world: SimWorld, policy: BotPolicy | undefined, options: BotOptions | undefined) => InputDriver | undefined;

const PLAYER_PROFILES: readonly (BotPolicy | undefined)[] = ['complete', 'newbie', 'evade-only', 'idle'];
const playerProfile = (policy: BotPolicy | undefined) => Boolean(policy) && PLAYER_PROFILES.includes(policy);

/** Keyed by `world.scenario` (a level id or a fixture arena name). A factory returns undefined for a policy it does not play. */
const bots: Record<string, BotFactory> = {
  'barricade-lab': (world, policy) => (!policy || policy === 'complete' ? new BarricadeBot(world) : undefined),
  'drive-course': (world, policy) => (policy === 'driver' ? new Driver(world) : undefined),
  L1: (world, policy) =>
    !policy || ['complete', 'newbie', 'idle'].includes(policy) ? new LevelOneBot(world, policy as L1Profile | undefined) : undefined,
  L2: (world, policy, options) =>
    policy && policy !== 'driver' && policy !== 'evade-only' ? new LevelTwoBot(world, policy as L2Profile, options?.opening) : undefined,
  L3: (world, policy, options) => (playerProfile(policy) ? new LevelThreeBot(world, policy as L3Profile, options?.street) : undefined),
  L4: (world, policy, options) => (playerProfile(policy) ? new LevelFourBot(world, policy as L4Profile, options?.route) : undefined),
  L5: (world, policy) => (playerProfile(policy) ? new LevelFiveBot(world, policy as L5Profile) : undefined),
  L6: (world, policy) => (playerProfile(policy) ? new LevelSixBot(world, policy as L6Profile) : undefined),
  L7: (world, policy) => new LevelSevenBot(world, policy),
  L8: (world, policy) => new LevelEightBot(world, policy),
  L9: (world, policy) => new LevelNineBot(world, 'road', true, 0.7, policy),
  L10: (world, policy) => new LevelTenBot(world, policy),
};

/** The bot for the loaded scenario under `policy`, or undefined when none plays it. */
export function startBot(world: SimWorld, policy?: BotPolicy, options?: BotOptions): InputDriver | undefined {
  return bots[world.scenario ?? '']?.(world, policy, options);
}
