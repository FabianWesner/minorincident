/** Counts the follower alarm event shared by the authored escort routes. */
import type { ProbeContext } from '../probe';
/** Follower alarm prompts ('l7.follower-alarm' is emitted by the L5, L6 and L7 escorts) counted into the wait receipt. */
export function countFollowerAlarms(ctx: ProbeContext): void {
  ctx.world.events.on('l7.follower-alarm', event => {
    if (event.type === 'l7.follower-alarm') ctx.prompts[event.kind]++;
  });
}
