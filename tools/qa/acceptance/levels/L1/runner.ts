import '../../../../../src/levels/install';
import { l1Frames, type L1Report } from '../../../../../src/levels/L1/debug/LevelOneBot';
export type { L1Profile, L1Report } from '../../../../../src/levels/L1/debug/LevelOneBot';
export { Walker } from '../../../../../src/sim/bot/Walker';

/**
 * L1 v2 bot policies (specs/90-test-concept.md section 5, epic-19 section 9). Bots read the sim like a player sees it
 * (positions, objective anchors) and write only InputFrame patches: no cheats, no teleports.
 */
export function runL1(...args: Parameters<typeof l1Frames>): L1Report {
  const frames = l1Frames(...args);
  let next = frames.next();
  while (!next.done) {
    args[0].update();
    next = frames.next();
  }
  return next.value;
}
