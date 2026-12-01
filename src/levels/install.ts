/**
 * Side-effect module: registers every level package with the mission engine. Imported once by each composition root
 * (src/main.ts, the Vitest setup, tools/sim-runner and tools that build worlds themselves), before any level loads.
 */
import { registerLevels } from '../sim/missions/levelRegistry';
import { levelPackages } from './registry';

registerLevels(levelPackages);
