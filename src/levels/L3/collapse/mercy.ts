/**
 * L3 mercy: easing pending emergences and delaying pursuit retries while the courier struggles. Functions of the
 * LevelThreeCollapse controller.
 */
import { l3 } from '../data';
import type { EntitySnapshot } from '../../../sim/world/types';
import { ticks } from '../../../core/maths';
import { thinEvenly } from '../../../sim/missions/kit/relief';
import type { LevelThreeCollapse, Pending } from '../LevelThreeCollapse';

export function mercyFraction(controller: LevelThreeCollapse, later = 0): number {
  return controller.relief.fraction(controller.mission.state.checkpoint ?? 'start', later);
}

/** Apply relief once to a new queue, or to the restored queue. Running IDs and entries outside its window stay intact. */
export function easePending(controller: LevelThreeCollapse, entries: Pending[]): Pending[] {
  const f = mercyFraction(controller);
  if (f <= 0 || (controller.s.phase !== 'corridor' && controller.s.phase !== 'fallback')) return entries;
  let i = 0;
  return entries.filter(q => {
    if (q.id !== 0 || q.home.x <= controller.retry.mercyFrom || q.home.x >= controller.retry.mercyTo) return true;
    const before = Math.floor(i++ * f);
    return Math.floor(i * f) === before;
  });
}

/** Keep the existing retry delay on the distant failed encounter, including its later arrivals. */
export function delayRetryPursuit(controller: LevelThreeCollapse, e: EntitySnapshot, x = e.transform.x): void {
  const b = e.infected?.human;
  if (
    !b ||
    e.corpse ||
    (e.health.current <= 0 && e.infected!.recoverAt < 0) ||
    x < controller.retry.approachX ||
    x > controller.retry.endX ||
    controller.world.tick >= controller.retry.ignoreUntil
  )
    return;
  b.ignoreId = 1;
  b.ignoreUntil = Math.max(b.ignoreUntil, controller.retry.ignoreUntil);
  if (b.targetId === 1 && b.mode === 'chase') {
    b.targetId = 0;
    b.mode = 'wander';
    if (e.health.current > 0) e.infected!.state = 'wander';
  }
}

export function mercy(controller: LevelThreeCollapse): void {
  controller.retry.mercyDue = false;
  const { world } = controller.mission,
    s = controller.s,
    ai = world.systems.infected;
  // Restore the first retry intact; repeated deaths ease the standing crowd. Downed bodies keep their timers/slots.
  const frac = mercyFraction(controller),
    live = mercyFraction(controller, 1);
  if (frac <= 0 || !ai || (s.phase !== 'corridor' && s.phase !== 'fallback')) return;
  // The window starts behindM behind the respawn (a crowd standing on the checkpoint, real-input run 10-12) and reaches 30 m past where the courier last died: a respawn far behind the death spot (the yard fallback
  // checkpoint) must still thin the pack that keeps killing her (real-input runs died 11x at the Boulevard corner).
  const p = world.entities.get(1)!.transform,
    [, b] = l3.mercy.aheadM,
    reach = Math.max(b, controller.lastDeathX - p.x + 30),
    ahead = (x: number) => x > p.x - l3.mercy.behindM && x < p.x + reach;
  controller.retry.mercyFrom = p.x - l3.mercy.behindM;
  controller.retry.mercyTo = p.x + reach;
  if (controller.lastDeathX - p.x > 30) {
    controller.retry.approachX = controller.lastDeathX - 30;
    controller.retry.endX = controller.lastDeathX + 30;
    controller.retry.ignoreUntil = world.tick + ticks(l3.mercy.respawnDelayS);
    for (const e of ai.active) delayRetryPursuit(controller, e);
  }
  if (live > 0)
    thinEvenly(
      live,
      [...ai.active].filter(e => e.health.current > 0 && ahead(e.transform.x)).sort((x, y) => x.id - y.id),
      e => ai.release(e),
    );
  s.pending = easePending(controller, s.pending as Pending[]);
}
