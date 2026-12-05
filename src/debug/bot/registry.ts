/**
 * The QA bot registry: which InputDriver plays a level or a fixture arena under a policy. testApi (bot.start) and
 * Inspection (bot courier) start bots only through `startBot`, so neither they nor the Game name a bot class. QA-only:
 * reached from src/debug alone, never from the public bundle.
 */
import type { InputDriver } from '../../input/InputDriver';
import type { SimWorld } from '../../sim/root/SimWorld';
import { BarricadeBot } from './BarricadeBot';
import { Driver } from './Driver';
import type { BotOptions, BotPolicy, BotRegistration } from '../../../tools/qa/acceptance/levels/botContract';
export type { BotOptions, BotPolicy } from '../../../tools/qa/acceptance/levels/botContract';
import { qaBot as bot1 } from '../../../tools/qa/acceptance/levels/L1/bot';
import { qaBot as bot2 } from '../../../tools/qa/acceptance/levels/L2/bot';
import { qaBot as bot3 } from '../../../tools/qa/acceptance/levels/L3/bot';
import { qaBot as bot4 } from '../../../tools/qa/acceptance/levels/L4/bot';
import { qaBot as bot5 } from '../../../tools/qa/acceptance/levels/L5/bot';
import { qaBot as bot6 } from '../../../tools/qa/acceptance/levels/L6/bot';
import { qaBot as bot7 } from '../../../tools/qa/acceptance/levels/L7/bot';
import { qaBot as bot8 } from '../../../tools/qa/acceptance/levels/L8/bot';
import { qaBot as bot9 } from '../../../tools/qa/acceptance/levels/L9/bot';
import { qaBot as bot10 } from '../../../tools/qa/acceptance/levels/L10/bot';
/** Keyed by `world.scenario` (a level id or a fixture arena name). A factory returns undefined for a policy it does not play. */
const registrations: readonly BotRegistration[] = [bot1, bot2, bot3, bot4, bot5, bot6, bot7, bot8, bot9, bot10];
const bots: Record<string, BotRegistration> = {
  ...Object.fromEntries(registrations.map(bot => [bot.id, bot])),
  'barricade-lab': {
    id: 'barricade-lab',
    create: (world, policy) => (!policy || policy === 'complete' ? new BarricadeBot(world) : undefined),
  },
  'drive-course': { id: 'drive-course', create: (world, policy) => (policy === 'driver' ? new Driver(world) : undefined) },
};
const defaultPlanner = registrations.find(bot => bot.defaultPlanner)!.planner!;
export const startPlanner = (world: SimWorld): InputDriver => (bots[world.scenario ?? '']?.planner ?? defaultPlanner)(world);

/** The bot for the loaded scenario under `policy`, or undefined when none plays it. */
export function startBot(world: SimWorld, policy?: BotPolicy, options?: BotOptions): InputDriver | undefined {
  return bots[world.scenario ?? '']?.create(world, policy, options);
}
