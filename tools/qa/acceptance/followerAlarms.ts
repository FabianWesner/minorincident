import type { ProbeContext } from './levels/probe';

/** Count alarm prompts from any authored follower event into the shared wait receipt. */
export function countFollowerAlarms(ctx: ProbeContext): void {
  ctx.world.events.on('sim.tick', tick => {
    for (const event of ctx.world.events.events(tick.tick - 1))
      if (event.tick === tick.tick && event.type.endsWith('alarm') && 'kind' in event && event.kind in ctx.prompts)
        ctx.prompts[event.kind as keyof ProbeContext['prompts']]++;
  });
}
