/**
 * PO UAT 2026-12-12 (UAT 7): "The animales are only on attack mode, after I walked into the yellow circle BUT I can already
 * shot them before.... they should attack as soon as they get aware of me (like any regular Zombie)".
 * An arena animal notices the courier like an ordinary infected does: the shared infected vision (`seesPlayer`), her shot
 * within hearing range, or her hit on one of them. The arena then starts its fight wherever she stands (L8 fight.ts).
 */
import { seesPlayer } from '../../../sim/ai/infected/awareness';
import { dHypot } from '../../../core/deterministicMath';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { SimWorld } from '../../../sim/root/SimWorld';
import { l8AnimalAwareness } from '../data/bosses';

/** True while a hit by the courier on one of this arena's animals is still remembered. */
export function recentlyHit(tick: number, awareAt: number | undefined): boolean {
  return awareAt !== undefined && tick >= awareAt && tick - awareAt < l8AnimalAwareness.memoryTicks;
}

/** Whether one of `live` (the arena's turned animals) has noticed the courier this tick. */
export function courierNoticed(w: SimWorld, awareAt: number | undefined, live: readonly EntitySnapshot[], player: EntitySnapshot): boolean {
  if (player.health.current <= 0 || player.hidden) return false;
  if (recentlyHit(w.tick, awareAt)) return true;
  if (w.tick % l8AnimalAwareness.lookEveryTicks !== 0) return false;
  const ai = w.systems.infected!;
  const shot = ai.hearing.shotActive(1);
  return live.some(
    e =>
      !e.hidden &&
      !e.emerging &&
      ((shot && dHypot(player.transform.x - e.transform.x, player.transform.z - e.transform.z) <= l8AnimalAwareness.shotHearingM) ||
        seesPlayer(ai, e, player)),
  );
}
