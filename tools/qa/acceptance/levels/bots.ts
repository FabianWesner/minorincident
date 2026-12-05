/** Compatibility exports for native QA runners; the browser debug registry owns bot dispatch. */
export { startPlanner, startBot } from '../../../../src/debug/bot/registry';
export type { BotOptions, BotPolicy } from './botContract';
