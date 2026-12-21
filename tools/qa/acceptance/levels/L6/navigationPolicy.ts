/** Owns the level's route choices and physical pickup/interaction policy. */
import { createEscortClearance, trackEscort } from './playtest';
import { markerWalkKeys } from '../../../../playtest/input';
import { ordinaryNavigationPolicy, type NavigationGroupAction, type NavigationPolicy } from '../../../../playtest/navigation-policy';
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
          if (await walkPlatform(event)) return true;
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

/** In eye view W follows the heading. Projecting the courier onto the eye itself
 * gives an unstable bearing and can drive the escort straight into a wall. */
async function walkPlatform({ eyes, services: ctx }: NavigationGroupAction): Promise<boolean> {
  const player = eyes.player;
  if (!player || !eyes.step) return false;
  const eye = await ctx.page.evaluate(() => {
    const eye = window.__SCENE__!.game.view.view.eye;
    const prompt = document.querySelector<HTMLElement>('.platform-lamp-prompt:not([hidden])');
    return eye && { heading: eye.heading, lamp: prompt?.textContent?.startsWith('Walk to') };
  });
  if (!eye) return false;
  if (eyes.step === 'shelter') {
    await ctx.press(eye.lamp ? ['KeyW'] : []);
    await ctx.hold(180);
    return true;
  }
  if (eyes.step === 'retreat' && /Everyone through.*close/i.test(eyes.objective) && (eyes.distance ?? Infinity) < 2)
    return false;

  const enemy = eyes.enemies.find(b => b.drawn && b.hp > 0 && !b.corpse && b.d < 14);
  // Walk down to the tracks before turning east, as on the station map.
  const approach = player.x < 14 && player.z < 13.8 ? { x: 6, z: 15 } : null;
  const target = approach ?? groupCue(eyes) ?? ctx.ring;
  const goal = eyes.step === 'stop' ? null : target;
  // Turn back to the service door on the first alarm, even before an attacker enters the lens.
  const aim = enemy ?? (eyes.step === 'stop' ? { x: player.x, z: player.z - 1 } : goal);
  const angle = (at: { x: number; z: number }) => {
    const a = Math.atan2(at.z - player.z, at.x - player.x) - eye.heading;
    return Math.atan2(Math.sin(a), Math.cos(a));
  };
  const keys: string[] = [];
  const turn = aim ? angle(aim) : 0;
  if (Math.abs(turn) > 0.18) keys.push(turn > 0 ? 'ArrowRight' : 'ArrowLeft');
  if (enemy && Math.abs(turn) < 0.35) keys.push('KeyJ');
  // The stair marker changes only once we step onto the escalator. Its foot
  // is 0.6 m before the marker, inside the ordinary one-metre stopping radius.
  const stopDistance = eyes.step === 'exit' ? 0.3 : 1;
  if (goal && Math.hypot(goal.x - player.x, goal.z - player.z) > stopDistance) {
    const bearing = angle(goal);
    if (Math.abs(Math.cos(bearing)) > 0.38) keys.push(Math.cos(bearing) > 0 ? 'KeyW' : 'KeyS');
    if (Math.abs(Math.sin(bearing)) > 0.38) keys.push(Math.sin(bearing) > 0 ? 'KeyD' : 'KeyA');
  }
  await ctx.releaseAim();
  await ctx.press(keys);
  await ctx.hold(Math.abs(turn) > 0.18 ? Math.min(140, Math.abs(turn) * 260) : 140);
  return true;
}
