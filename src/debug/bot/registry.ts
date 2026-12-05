/** QA bot composition root. Level policies live beside this registry under bot/levels. */
import type { InputDriver } from '../../input/InputDriver';
import type { SimWorld } from '../../sim/root/SimWorld';
import { BarricadeBot } from './BarricadeBot';
import { Driver } from './Driver';
import type { BotOptions, BotPolicy, BotRegistration } from './contract';
export type { BotOptions, BotPolicy } from './contract';
import { qaBot as bot1 } from './levels/L1/bot';
import { qaBot as bot2 } from './levels/L2/bot';
import { qaBot as bot3 } from './levels/L3/bot';
import { qaBot as bot4 } from './levels/L4/bot';
import { qaBot as bot5 } from './levels/L5/bot';
import { qaBot as bot6 } from './levels/L6/bot';
import { qaBot as bot7 } from './levels/L7/bot';
import { qaBot as bot8 } from './levels/L8/bot';
import { qaBot as bot9 } from './levels/L9/bot';
import { qaBot as bot10 } from './levels/L10/bot';
const registrations: readonly BotRegistration[] = [bot1, bot2, bot3, bot4, bot5, bot6, bot7, bot8, bot9, bot10];
const bots: Record<string, BotRegistration> = {
  ...Object.fromEntries(registrations.map(bot => [bot.id, bot])),
  'barricade-lab': { id: 'barricade-lab', create: (world, policy) => (!policy || policy === 'complete' ? new BarricadeBot(world) : undefined) },
  'drive-course': { id: 'drive-course', create: (world, policy) => (policy === 'driver' ? new Driver(world) : undefined) },
};
const defaultPlanner = registrations.find(bot => bot.defaultPlanner)!.planner!;
export const startPlanner = (world: SimWorld): InputDriver => (bots[world.scenario ?? '']?.planner ?? defaultPlanner)(world);
export function startBot(world: SimWorld, policy?: BotPolicy, options?: BotOptions): InputDriver | undefined {
  return bots[world.scenario ?? '']?.create(world, policy, options);
}
