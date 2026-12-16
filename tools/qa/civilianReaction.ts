/**
 * Invariant observer for the shared threat reaction (PO 2026-12-16: "every pedestrian should react when there's a
 * zombie in any level, no matter what"): no living, unarmed person stays idle within `nearM` of a visible live infected
 * for longer than `maxIdleS`. Idle = calm, not fighting (swing/shoot/hurt clip), no fear (`dangerUntil`), no cower, no cover crouch and no movement between
 * samples. Armed allies and responders (officers, soldiers, firefighters: they fight), hidden people, vehicle passengers, zoo animals and pets are outside the rule.
 */
import { isLiveInfected } from '../../src/core/liveInfected';
import { dHypot } from '../../src/core/deterministicMath';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../src/sim/world/types';

export const civilianReactionLimits = { nearM: 5, maxIdleS: 3, everyTicks: 15 } as const;

export interface IdleOffender {
  id: number;
  model?: string;
  seconds: number;
  tick: number;
  x: number;
  z: number;
  story?: string;
  survivor: boolean;
}

/** Collects idle-near-infected streaks; `onTick` is a LevelRunHooks observer. */
export class CivilianReactionObserver {
  readonly offenders = new Map<number, IdleOffender>();
  private readonly streak = new Map<number, number>();
  private readonly last = new Map<number, { x: number; z: number }>();
  samples = 0;
  idleSamples = 0;
  constructor(private readonly limits = civilianReactionLimits) {}
  onTick(world: SimWorld): void {
    if (world.tick % this.limits.everyTicks) return;
    const ai = world.systems.infected;
    if (!ai) return;
    const query = world.systems.combat?.query;
    for (const e of world.entities.iterate()) {
      if (!subject(e)) continue;
      const c = e.civilian!,
        last = this.last.get(e.id);
      this.last.set(e.id, { x: e.transform.x, z: e.transform.z });
      let near = false;
      for (const a of ai.active)
        if (
          isLiveInfected(a) &&
          Math.abs(a.transform.y - e.transform.y) < 1.8 &&
          dHypot(a.transform.x - e.transform.x, a.transform.z - e.transform.z) < this.limits.nearM &&
          (query?.visible(a.transform, e.transform) ?? true)
        ) {
          near = true;
          break;
        }
      const moved = !!last && dHypot(last.x - e.transform.x, last.z - e.transform.z) > 0.1;
      const reacting =
        c.state !== 'calm' || ['npc-cower', 'swing', 'shoot', 'hurt'].includes(c.story?.clip ?? '') || (c.dangerUntil ?? 0) > world.tick || !!c.survivor?.cover || moved;
      if (!near || reacting) {
        if (near) this.samples++;
        this.streak.delete(e.id);
        continue;
      }
      this.samples++;
      this.idleSamples++;
      const seconds = (this.streak.get(e.id) ?? 0) + this.limits.everyTicks / 60;
      this.streak.set(e.id, seconds);
      if (seconds > this.limits.maxIdleS && seconds > (this.offenders.get(e.id)?.seconds ?? 0))
        this.offenders.set(e.id, {
          id: e.id,
          model: c.model,
          seconds,
          tick: world.tick,
          x: +e.transform.x.toFixed(1),
          z: +e.transform.z.toFixed(1),
          story: c.story?.clip,
          survivor: !!c.survivor,
        });
    }
  }
}

function subject(e: EntitySnapshot): boolean {
  const c = e.civilian;
  return (
    !!c &&
    e.id !== 1 &&
    c.adult &&
    !c.pet &&
    !c.enclosureAnimal &&
    !c.ally?.gun &&
    (!c.ally || c.ally.role === 'civilian') &&
    !e.hidden &&
    e.passengerOf === undefined &&
    e.health.current > 0 &&
    !e.infection &&
    (c.state === 'calm' || c.state === 'alarmed' || c.state === 'flee' || c.state === 'hide')
  );
}
