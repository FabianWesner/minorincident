/** Owns the level's route choices and physical pickup/interaction policy. */
import { createEscortClearance, trackEscort } from './playtest';
import { markerWalkKeys } from '../../../../playtest/input';
import { ordinaryNavigationPolicy, type NavigationPolicy } from '../../../../playtest/navigation-policy';
import { groupCue, groupTarget, holdGroupMovement, closeGate, walkExitStairs, moveToGroup } from './playtest';
export const navigationPolicy: NavigationPolicy = {
  ...ordinaryNavigationPolicy,
  fork() {
    let clearanceController = createEscortClearance();
    return {
      ...navigationPolicy,
      reset() {
        clearanceController = createEscortClearance();
      },
      async act(event) {
        if (event.phase === 'group' && event.eyes.player) {
          const { eyes: e, services: ctx, state } = event,
            player = event.eyes.player;
          const clearance = clearanceController.sample(e.step, player, ctx.ring, e.allies, ctx.observedSeconds);
          if (clearance && !e.enemies.some(b => b.d < 3)) {
            await ctx.releaseAim();
            if (Math.hypot(clearance.x - player.x, clearance.z - player.z) > 0.5) {
              const points = await ctx.page.evaluate(
                ({ p, goal }) => [window.__SS__!.input.project(p, 'player'), window.__SS__!.input.project(goal, 'player')],
                { p: player, goal: clearance },
              );
              await ctx.press(markerWalkKeys(points[1].x - points[0].x, points[1].y - points[0].y, ctx.nextPhase()));
            } else await ctx.press([]);
            if (Date.now() - state.navLog > 3000) {
              state.navLog = Date.now();
              ctx.log({ visibleEscortClearance: clearance, tick: e.tick });
            }
            await ctx.hold(200);
            return true;
          }
        }
        return navigationPolicy.act(event);
      },
    };
  },
  decide(eyes, visibleOnly) {
    return {
      ...ordinaryNavigationPolicy.decide(eyes, visibleOnly),
      groupTarget: groupCue(eyes) ?? groupTarget(eyes),
      holdGroupMovement: !!holdGroupMovement(eyes),
    };
  },
  async act(event) {
    if (event.phase === 'landmark') {
      await trackEscort(event.eyes, { ...event.services, state: event.state });
      return false;
    }
    if (event.phase === 'group') {
      if (await walkExitStairs(event.eyes, event.services)) return true;
      if (event.services.groupTarget && !holdGroupMovement(event.eyes)) return !!(await moveToGroup(event.eyes, event.services));
      return false;
    }
    if (event.phase === 'interact') return !!(await closeGate(event.eyes, event.services));
    return false;
  },
};
