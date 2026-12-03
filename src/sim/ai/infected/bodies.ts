/**
 * Body state: spatial placement, depenetration, knockdown, recovery, death and dismemberment.
 * Context (`BodiesContext`): director, infectedNav, nextAttackId, world; plus what specialLifecycle.ts needs.
 */
import { phaseOf } from '../../../core/agent';
import { keyed } from '../../world/AgentKeys';
import { infectedRecovery, infectedTraits } from '../../../data/infected';
import { Rng } from '../../../core/Rng';
import { ticks } from '../../../core/maths';
import type { EntitySnapshot } from '../../world/types';
import { cancelSpecial, releasePin, type SpecialLifecycleContext } from './specialLifecycle';
import type { InfectedSystem } from './InfectedSystem';
import { dCos, dSin, dHypot } from '../../../core/deterministicMath';
import { worldFlag } from '../../level/worldFlags';
import { dropPath } from '../../steering/route';

export type BodiesContext = Pick<InfectedSystem, 'director' | 'infectedNav' | 'nextAttackId' | 'population' | 'world'> &
  SpecialLifecycleContext;

export function place(sys: BodiesContext, e: EntitySnapshot): void {
  sys.world.spatial.set(e.id, e.transform.x, e.transform.z);
}
/** Walks a body that stands inside a collider or nav blocker out toward the nearest free spot (up to 3 m, ~4 m/s). */
export function depenetrate(sys: BodiesContext, e: EntitySnapshot): void {
  const t = e.transform,
    r = e.combat!.radius,
    nav = sys.infectedNav;
  if (nav.clear(t.x, t.z, r - 0.001)) return;
  for (let d = 0.25; d <= 3; d += 0.25)
    for (let k = 0; k < 16; k++) {
      const a = ((k + phaseOf(keyed(e), 16) * 0.5) * Math.PI) / 8,
        x = t.x + dCos(a) * d,
        z = t.z + dSin(a) * d;
      if (!nav.clear(x, z, r)) continue;
      const step = Math.min(d, 12 / 60); // every third tick: ~4 m/s
      t.x += dCos(a) * step;
      t.z += dSin(a) * step;
      sys.world.spatial.set(e.id, t.x, t.z);
      if (e.infected!.human) dropPath(e.infected!);
      return;
    }
}
/**
 * Called by Damage on the hit that drops an infected to 0 HP. Returns the tick it gets up, or -1
 * when it is dead for good (explosives, a lethal burn, a bursting bloater, a crow flock, an already settled corpse).
 * The down time is a deterministic per-entity draw (seed, id, knockdown count) that never consumes a shared stream.
 */
export function down(sys: BodiesContext, e: EntitySnapshot, permanent: boolean): number {
  const b = e.infected!;
  if (b.specialAttack) cancelSpecial(sys, e.id);
  if (b.special === 'pin' || b.alphaType === 'leaper') releasePin(sys, e);
  if (permanent || e.corpse || b.special === 'explode' || infectedTraits(e.archetype)?.flock) return (b.recoverAt = -1);
  const [low, high] = infectedRecovery.downS;
  const u = new Rng(sys.world.seed, `infected-recover:${e.id}:${b.downs++}`).next();
  b.downedAt = sys.world.tick;
  return (b.recoverAt = sys.world.tick + ticks(low + (high - low) * u));
}
/** Downed infected stay active and groan once on the ground; at `recoverAt` they get up at full health and hunt by sight again. */
export function recover(sys: BodiesContext, e: EntitySnapshot): void {
  const b = e.infected!,
    c = e.combat!,
    tick = sys.world.tick,
    getUp = ticks(infectedRecovery.getUpS);
  // Low (downed excluded from the living cap): a get-up is an admission and waits for a free living slot.
  if (sys.population.downedExcluded && !sys.population.recoveryRoom()) {
    b.recoverAt = tick + 30;
    return;
  }
  // A body stands up only on a clear footprint (a living body may have stepped onto it while it lay): the nearest clear
  // spot within 1.5 m, else it waits. Bodies emerging from cover (tent residents) wait for their own spot to clear.
  if (
    !sys.world.solids.clear(e.transform, c.radius, e.id) &&
    (e.emerging || !sys.world.solids.relocate(e, e.transform, 'infected.recover', 1.5))
  )
    return;
  e.health.current = e.health.max;
  b.recoverAt = -1;
  b.downedAt = undefined;
  b.deadAt = -1;
  b.grabUntil = 0;
  b.until = 0;
  b.cooldown = tick + getUp;
  b.targetId = 0;
  b.heardTargetId = 0;
  // The risen body now holds a living slot: shrink the elastic low-tier reservations to keep the caps.
  if (sys.population.downedExcluded) sys.population.clampReserved();
  c.attacking = false;
  c.statuses.length = 0;
  c.staggerUntil = tick + getUp;
  // The CrowdView heavy reaction plays `get-up` from its 0.7 s mark: start the reaction there and hold still meanwhile.
  c.reaction = {
    index: c.reaction?.index ?? 0,
    started: tick - 42,
    until: tick + getUp,
    direction: { x: 0, z: 0 },
    from: { x: e.transform.x, z: e.transform.z },
    to: { x: e.transform.x, z: e.transform.z },
    heavy: true,
  };
  const brain = b.human;
  if (brain) {
    // Back to calm wandering at the spot it lay: only a fresh sighting (cone + LOS) starts a chase again, never a memory.
    Object.assign(brain, {
      mode: 'wander',
      hearingUntil: 0,
      targetId: 0,
      biteTargetId: 0,
      distractionId: 0,
      cueUntil: 0,
      hasGoal: false,
      looking: true,
      lookYaw: e.transform.yaw,
      pauseUntil: tick + getUp,
      homeX: e.transform.x,
      homeZ: e.transform.z,
      headingX: 0,
      headingZ: 0,
    });
    brain.search.until = 0;
    b.state = 'wander';
  } else b.state = 'idle';
  dropPath(b, 'path');
  b.goal = -1;
  sys.world.events.emit({ type: 'infected.recovered', tick, sourceId: e.id, targetId: e.id });
}
export function dead(sys: BodiesContext, e: EntitySnapshot): void {
  const b = e.infected!;
  if (b.recoverAt >= 0) {
    if (sys.world.tick >= b.recoverAt) {
      recover(sys, e);
      return;
    }
    // One groan from the ground roughly halfway through the down time: "down, not dead".
    if (b.state === 'dead' && sys.world.tick === b.deadAt + ((b.recoverAt - b.deadAt) >> 1))
      sys.world.events.emit({ type: 'infected.groan', tick: sys.world.tick, sourceId: e.id, targetId: e.id });
  }
  if (b.state !== 'dead') {
    b.state = 'dead';
    b.deadAt = sys.world.tick;
    b.grabUntil = 0;
    // A killed ambusher is a visible ground body, even if it died on a perch
    // or while clinging. The living-only reveal path no longer runs for it.
    if (b.special === 'cling') {
      b.hidden = false;
      b.perched = false;
      e.transform.y = (sys.world.systems.districts?.supportBelow(e.transform.x, e.transform.z, e.transform.y - 0.7) ?? 0) + 0.7;
    }
    if (infectedTraits(e.archetype)?.flock) {
      for (let i = 0; i < 20; i++) if (b.birdAlive[i]) b.birdDeadMask = (b.birdDeadMask ?? 0) | (1 << i);
      b.birds = 0;
      b.birdAlive.fill(0);
    }
    if (b.special === 'explode' && !worldFlag(sys.world, 'hostilesCalmed')) {
      b.attackId = sys.nextAttackId();
      b.until = sys.world.tick + 60;
      sys.world.events.emit({
        type: 'telegraph',
        tick: sys.world.tick,
        sourceId: e.id,
        attackId: b.attackId,
        special: 'explode',
        duration: 1,
      });
    }
  }
  if (b.special === 'explode' && !worldFlag(sys.world, 'hostilesCalmed') && sys.world.tick === b.until) {
    for (const target of sys.world.entities.iterate()) {
      if (
        target.civilian?.adult === false ||
        target.escort?.child ||
        target === e ||
        target.health.current <= 0 ||
        dHypot(target.transform.x - e.transform.x, target.transform.z - e.transform.z) > 3 ||
        !sys.world.systems.combat!.query.visible(e.transform, target.transform)
      )
        continue;
      const amount = sys.world.systems.combat!.damage.apply({
        attackId: b.attackId,
        actionId: e.archetype,
        sourceId: e.id,
        targetId: target.id,
        origin: e.transform,
        direction: { x: 0, z: 0 },
        base: 35,
        multiplier: 1,
        type: 'explosive',
        radius: 3,
        knockback: 0,
        stagger: 0,
      });
      sys.world.events.emit({
        type: 'infected.attack',
        tick: sys.world.tick,
        sourceId: e.id,
        attackId: b.attackId,
        targetId: target.id,
        special: 'explode',
        amount,
      });
    }
  }
}
/** Gameplay conversion is independent of gore; renderer reads only the detached flag. */
export function loseLeg(sys: BodiesContext, id: number, gore: 'Full' | 'Reduced' | 'Off'): void {
  const e = sys.world.entities.get(id);
  if (!e?.infected || e.health.current <= 0 || !infectedTraits(e.archetype)?.revivable) return;
  e.infected.legLost = true;
  e.infected.detached = gore === 'Full';
  e.infected.speed = 2;
  e.infected.special = 'grab';
  sys.world.events.emit({ type: 'infected.leg-lost', tick: sys.world.tick, sourceId: id, targetId: id });
}
/** Individual blast/cone/ray bird damage, with survivors scattered for five seconds. */
export function hitFlock(
  sys: BodiesContext,
  e: EntitySnapshot,
  origin: { x: number; z: number },
  direction: { x: number; z: number },
  radius: number,
  spread: number,
): number {
  const b = e.infected!;
  let killed = 0;
  for (let i = 0; i < 20; i++)
    if (b.birdAlive[i]) {
      const dx = b.birdPositions[i * 3] - origin.x,
        dz = b.birdPositions[i * 3 + 2] - origin.z,
        distance = dHypot(dx, dz);
      const along = dx * direction.x + dz * direction.z;
      const inside =
        spread === 0
          ? along >= 0 && Math.abs(dx * direction.z - dz * direction.x) <= 0.2
          : spread >= 360 || !distance || along / distance >= dCos((spread * Math.PI) / 360);
      if (distance <= radius && inside) {
        b.birdAlive[i] = 0;
        b.birdDeadMask = (b.birdDeadMask ?? 0) | (1 << i);
        killed++;
        if (spread === 0) break;
      }
    }
  b.birds -= killed;
  if (b.birds > 0) {
    b.state = 'scatter';
    b.scatterUntil = sys.world.tick + 300;
  }
  return killed;
}
