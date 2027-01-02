/**
 * Melee strikes shared by both brains: windup, reach and lunge ranges, hit resolution against the courier,
 * followers, civilians and barricades.
 * Context (`MeleeContext`): director, hooks, infectedNav, nextAttackId, rules, world; plus what bodies.ts, physical.ts
 * need.
 */
import { isCorgi } from '../../targeting/storyProtection';
import { moveAgent } from '../../locomotion/AgentMotion';
import { animalSpine } from '../CharacterSeparation';
import { noise } from '../../../data/noise';
import { infectedDef, infectedTraits, ordinaryZombie } from '../../../data/infected';
import { campaignTuning } from '../../../data/campaignTuning';
import { combatHeightReachable } from '../../targeting/height';
import type { EntitySnapshot } from '../../world/types';
import { place, type BodiesContext } from './bodies';
import { physicalPropVisible, type PhysicalContext } from './physical';
import { lungeActiveTicks, movingReachBudget } from './constants';
import { ticks, ticksCeil } from '../../../core/maths';
import type { InfectedSystem } from './InfectedSystem';
import { dHypot, dAtan2, dSin, dCos } from '../../../core/deterministicMath';
import { grabGraceActive } from '../../npc/grabGrace';
import { chooseStrike } from './strike';
import { armsLeft, canGrab } from '../../body/bodyState';

export type MeleeContext = Pick<
  InfectedSystem,
  'contactDamage' | 'director' | 'hooks' | 'infectedNav' | 'nextAttackId' | 'population' | 'rules' | 'world'
> &
  BodiesContext &
  PhysicalContext;

/** Id of the infected whose attack last reached `attackVictim` (the human brain's lunge-miss check). */
let lastAttacker = 0;
export function clearLastAttacker(): void {
  lastAttacker = 0;
}
export function lastAttackerWas(id: number): boolean {
  return lastAttacker === id;
}
export function victimOf(sys: MeleeContext, e: EntitySnapshot): EntitySnapshot {
  const b = e.infected!,
    pressure = b.pressureTarget;
  const assigned = pressure && sys.world.tick < pressure.until ? sys.world.entities.get(pressure.id) : undefined;
  const target =
    assigned && assigned.health.current > 0 && !assigned.hidden
      ? assigned
      : sys.world.entities.get(b.human?.targetId || b.heardTargetId || 1);
  return target && !isCorgi(target) ? target : sys.world.entities.get(1)!;
}
export function windup(sys: MeleeContext, e: EntitySnapshot, target = victimOf(sys, e)): void {
  const b = e.infected!,
    def = infectedDef(e.archetype);
  const tick = sys.world.tick;
  const technique =
    ordinaryZombie(e) &&
    !target.barricade &&
    target.kind !== 'physics-prop' &&
    !(b.special === 'revive' && !b.reviveUsed && revivable(sys, e));
  if (technique && target.id === 1 && tick < (target.survivor?.knockdown?.until ?? 0)) return;
  const active = technique
    ? chooseStrike(
        e,
        target,
        tick,
        sys.world.seed,
        !sys.world.systems.combat!.query.visible(e.transform, target.transform) || !physicalPropVisible(sys, e.transform, target.transform),
      )
    : undefined;
  if (!technique) delete b.strike;
  const duration = b.strike ? b.strike.windup / 60 : def.windup;
  b.state = 'attack';
  b.attackId = sys.nextAttackId();
  // Starting an ordinary attack consumes its cycle even if a hit interrupts
  // the windup. Otherwise a short flinch grants another immediate attempt.
  if (b.human) {
    b.cooldown = sys.world.tick + ticks(campaignTuning.infected.attackCycleS);
    b.human.attackReturnMode = b.human.mode === 'attack' ? (b.human.attackReturnMode ?? 'chase') : b.human.mode;
    b.human.mode = 'attack';
  }
  b.until = tick + (b.strike?.windup ?? ticksCeil(def.windup));
  e.combat!.attacking = true;
  // A runner's lunge is a short homing burst; charges, pounces and leaps keep
  // their committed line. Turning out of that line can still avoid a strike.
  b.activeUntil = b.until + (active !== undefined ? active - 1 : b.special === 'lunge' ? lungeActiveTicks : 120);
  delete b.chargeStep;
  const player = target;
  // Aim ahead of a moving victim, with a bounded ordinary lunge lead.
  // The strike still checks live position and obstruction at impact.
  const velocity = player.survivor?.velocity ?? player.motion?.velocity;
  const vx = velocity?.x ?? 0,
    vz = velocity?.z ?? 0,
    lead = capsMovingLunge(e) ? Math.min(duration, movingReachBudget / Math.max(0.001, dHypot(vx, vz))) : duration;
  const tx = player.transform.x - e.transform.x,
    tz = player.transform.z - e.transform.z;
  // A victim who runs right at him meets him before the strike lands: the point ahead of her would lie behind his back.
  const meets = (tx + vx * lead) * tx + (tz + vz * lead) * tz <= 0;
  const dx = tx + (meets ? 0 : vx * lead),
    dz = tz + (meets ? 0 : vz * lead),
    distance = dHypot(dx, dz);
  b.dx = distance ? dx / distance : 1;
  b.dz = distance ? dz / distance : 0;
  if (distance > 0.001) e.transform.yaw = -dAtan2(dz, dx);
  if (target.id === 1) delete b.spearheadUntil;
  sys.world.events.emit({
    type: 'telegraph',
    tick: sys.world.tick,
    sourceId: e.id,
    attackId: b.attackId,
    special: b.special,
    duration,
    target: { id: target.id, x: target.transform.x + vx * lead, z: target.transform.z + vz * lead },
  });
}
export function revivable(sys: MeleeContext, e: EntitySnapshot): EntitySnapshot | undefined {
  for (const other of sys.world.entities.iterate())
    if (
      !!infectedTraits(other.archetype)?.revivable &&
      other.health.current <= 0 &&
      other.infected!.recoverAt >= 0 &&
      !other.infected!.revived &&
      sys.world.tick - other.infected!.deadAt <= 2700 &&
      dHypot(e.transform.x - other.transform.x, e.transform.z - other.transform.z) <= 6
    )
      return other;
  return undefined;
}
export function capsMovingLunge(e: EntitySnapshot): boolean {
  return e.infected?.special === 'lunge';
}
/** Ordinary lunges must reach the live body; other attack families include their windup travel. */
export function strikeRange(sys: MeleeContext, e: EntitySnapshot, target: EntitySnapshot): number {
  const def = infectedDef(e.archetype),
    velocity = target.survivor?.velocity ?? target.motion?.velocity;
  const speed = dHypot(velocity?.x ?? 0, velocity?.z ?? 0);
  // Slow grabs/animal attacks retain their windup travel envelope. Ordinary
  // lunges already approach during the warning and active burst.
  const margin = e.infected?.special === 'lunge' ? 0 : speed * def.windup;
  return (
    def.range +
    (capsMovingLunge(e) ? Math.min(movingReachBudget, margin) : margin) +
    (target.survivor ? Math.max(0, e.combat!.radius - 0.35) + (animalSpine[e.archetype ?? ''] ?? 0) : 0)
  );
}
/** Start a reachable warning before the pursuer enters a moving courier's weapon ring. */
export function lungeStartRange(sys: MeleeContext, e: EntitySnapshot, target: EntitySnapshot, base: number): number {
  const velocity = target.survivor?.velocity;
  if (!velocity || dHypot(velocity.x, velocity.z) < 0.2) return base;
  const dx = target.transform.x - e.transform.x,
    dz = target.transform.z - e.transform.z,
    distance = Math.max(0.001, dHypot(dx, dz));
  const closing = Math.max(0, ((e.locomotion?.vx ?? 0) * dx + (e.locomotion?.vz ?? 0) * dz) / distance);
  const away = (velocity.x * dx + velocity.z * dz) / distance,
    windup = infectedDef(e.archetype).windup;
  const reach = strikeRange(sys, e, target),
    burst = lungeActiveTicks / 60;
  // Bound the extra approach by the existing burst's travel; an early cue
  // must still leave enough active time to catch the target at live reach.
  const reachable = reach + (closing - away) * windup + (7 - away) * burst;
  const approach = base + Math.max(0, closing - away) * windup;
  return Math.max(base, Math.min(Math.max(reach, approach), reachable));
}
/** Shared ordinary lunge acquisition distance; prediction remains physically bounded. */
export function lungeRangeM(): number {
  return campaignTuning.infected.lungeRangeM;
}
/** Resolves an attack at the end of its windup. False keeps the attack running (dives, lunges and charges in flight). */
export function resolve(sys: MeleeContext, e: EntitySnapshot): boolean {
  const b = e.infected!,
    player = victimOf(sys, e),
    def = infectedDef(e.archetype);
  if (b.strike && sys.world.tick > b.activeUntil) return true;
  if (b.targetId) {
    strikeAssignedTarget(sys, e, def.damage);
    return true;
  }
  if (b.special === 'scream') {
    sys.world.events.emit({
      type: 'noise',
      tick: sys.world.tick,
      sourceId: e.id,
      actionId: e.archetype,
      position: { ...e.transform },
      ...noise.scream,
      kind: 'scream',
    });
    return true;
  }
  if (b.special === 'revive' && !b.reviveUsed && reviveDowned(sys, e)) return true;
  if (b.special === 'dive') {
    if (sys.world.tick - b.until < 120) {
      if ((sys.world.tick - b.until) % 30 === 29) attackVictim(sys, e, 5);
      return false;
    }
    return true;
  }
  if (
    b.special === 'grab' ||
    b.special === 'lunge' ||
    b.special === 'charge' ||
    b.special === 'pounce' ||
    b.special === 'cling' ||
    (b.special === 'pin' && !infectedTraits(e.archetype)?.pinsBySpecial)
  ) {
    const ended = advanceStrike(sys, e, player);
    if (ended !== undefined) return ended;
  }
  return landStrike(sys, e, player, def.damage);
}

/** An attack aimed at a barricade or physics prop (`b.targetId`) hits it once when still in reach. */
function strikeAssignedTarget(sys: MeleeContext, e: EntitySnapshot, damage: number): void {
  const b = e.infected!;
  const target = sys.world.entities.get(b.targetId);
  b.targetId = 0;
  if (
    target &&
    target.health.current > 0 &&
    (target.barricade || target.kind === 'physics-prop'
      ? sys.world.systems.barricades!.withinReach(e, target)
      : combatHeightReachable(e, target) && dHypot(e.transform.x - target.transform.x, e.transform.z - target.transform.z) <= 2)
  ) {
    const amount = sys.world.systems.combat!.damage.apply({
      sourceId: e.id,
      targetId: target.id,
      attackId: b.attackId,
      actionId: e.archetype,
      origin: e.transform,
      direction: { x: 0, z: 0 },
      base: barricadeDamage(sys, e.id, damage) * (!infectedTraits(e.archetype)?.alpha ? (target.barricade?.slot.hordeShare ?? 1) : 1),
      multiplier: 1,
      type: 'melee',
      knockback: 0,
      stagger: 0,
    });
    sys.world.events.emit({
      type: 'infected.attack',
      tick: sys.world.tick,
      sourceId: e.id,
      targetId: target.id,
      attackId: b.attackId,
      special: 'barricade',
      amount,
    });
  }
}

/** A reviver raises one downed runner nearby when the director has room. True when it did. */
function reviveDowned(sys: MeleeContext, e: EntitySnapshot): boolean {
  const downed = revivable(sys, e);
  if (!downed || sys.population.room('ceiling') < (sys.population.strict && !sys.population.downedExcluded ? 0 : 1)) return false;
  downed.health.current = downed.health.max;
  downed.infected!.recoverAt = -1;
  downed.infected!.revived = true;
  downed.infected!.deadAt = -1;
  downed.infected!.state = 'chase';
  e.infected!.reviveUsed = true;
  sys.world.events.emit({ type: 'infected.revived', tick: sys.world.tick, sourceId: e.id, targetId: downed.id });
  return true;
}

/**
 * Moving strikes (grab, lunge, charge, pounce, cling, pin) travel one step toward the victim. Returns the attack's
 * result when it ends here, or undefined when the victim is in reach and the strike lands this tick.
 */
function advanceStrike(sys: MeleeContext, e: EntitySnapshot, player: EntitySnapshot): boolean | undefined {
  const b = e.infected!;
  const distance = dHypot(player.transform.x - e.transform.x, player.transform.z - e.transform.z);
  if (b.special === 'lunge' && distance > 0.01 && lungeOvershot(e, player, distance)) return true;
  if (b.special === 'grab' && distance > 0.01) {
    b.dx = (player.transform.x - e.transform.x) / distance;
    b.dz = (player.transform.z - e.transform.z) / distance;
  }
  let step = Math.min(
    Math.max(0, distance - strikeRange(sys, e, player)),
    (b.special === 'grab' ? b.speed : b.special === 'charge' ? 8 : b.special === 'cling' ? 6 : b.special === 'pin' ? 7.5 : 7) / 60,
  );
  if (b.special === 'pounce' || b.special === 'pin') step = sys.world.solids.sweep(e, { x: b.dx, z: b.dz }, step);
  if (b.special === 'cling') e.transform.y = 0.7 + dSin(Math.min(1, (sys.world.tick - b.until) / 60) * Math.PI) * 1.5;
  const blocked = b.special === 'charge' && chargeHeldBack(sys, e, step);
  // Authored leap/charge timing is a combat impulse, like knockback.
  if (!blocked) {
    moveAgent(e, b.dx * step * 60, b.dz * step * 60, sys.infectedNav, sys.world.tick, e.combat!.radius, true);
    place(sys, e);
  }
  if (distance > strikeRange(sys, e, player) + 0.15) return blocked || sys.world.tick >= b.activeUntil;
  return undefined;
}

/** The lunge homes on the courier (bounded turn, 7 rad/s) and ends once she is behind it (returns true then). */
function lungeOvershot(e: EntitySnapshot, player: EntitySnapshot, distance: number): boolean {
  const b = e.infected!;
  const tx = (player.transform.x - e.transform.x) / distance,
    tz = (player.transform.z - e.transform.z) / distance;
  if (tx * b.dx + tz * b.dz < 0) return true;
  const turn = dAtan2(b.dx * tz - b.dz * tx, b.dx * tx + b.dz * tz),
    a = dAtan2(b.dz, b.dx) + Math.max(-7 / 60, Math.min(7 / 60, turn));
  b.dx = dCos(a);
  b.dz = dSin(a);
  return false;
}

/** A charge its own packed crowd pushes back (two ticks) ends; the strike still lands when the victim is in reach. */
function chargeHeldBack(sys: MeleeContext, e: EntitySnapshot, step: number): boolean {
  const b = e.infected!,
    last = b.chargeStep,
    tick = sys.world.tick;
  const held =
    !!last &&
    last.tick === tick - 1 &&
    last.step > 0.01 &&
    (e.transform.x - last.x) * b.dx + (e.transform.z - last.z) * b.dz < last.step * 0.25;
  const count = held ? last!.blocked + 1 : 0;
  b.chargeStep = { x: e.transform.x, z: e.transform.z, step, tick, blocked: count };
  return count >= 2;
}

/** The strike lands on a visible victim in reach; auras poison, grabbing families hold on. Always ends the attack. */
function landStrike(sys: MeleeContext, e: EntitySnapshot, player: EntitySnapshot, damage: number): boolean {
  const b = e.infected!;
  if (
    dHypot(player.transform.x - e.transform.x, player.transform.z - e.transform.z) >
      (b.special === 'aura' ? 3 : strikeRange(sys, e, player)) + 0.15 ||
    !sys.world.systems.combat!.query.visible(e.transform, player.transform) ||
    !physicalPropVisible(sys, e.transform, player.transform)
  )
    return true;
  attackVictim(sys, e, damage);
  if (b.special === 'aura')
    sys.world.systems.combat!.status.apply(
      player,
      { kind: 'toxic', duration: 2, dps: 3, maxStacks: 1, slow: 0.25 },
      e.id,
      e.archetype,
      b.attackId,
    );
  // Without arms there is no hold (combat/bodyState): the strike lands as a bite only.
  if (
    canGrab(e) &&
    (b.special === 'grab' ||
      b.special === 'combo-grab' ||
      b.special === 'cling' ||
      b.special === 'pounce' ||
      (b.special === 'pin' && !infectedTraits(e.archetype)?.pinsBySpecial))
  ) {
    b.grabUntil = sys.world.tick + (b.special === 'cling' ? 120 : b.special === 'pounce' ? 36 : 90);
    b.grabHits = 0;
    b.grabNextTick = sys.world.tick + 60;
    b.grabX = player.transform.x;
    b.grabZ = player.transform.z;
  }
  return true;
}
export function attackVictim(sys: MeleeContext, e: EntitySnapshot, damage: number): void {
  const b = e.infected!,
    targetId = victimOf(sys, e).id;
  lastAttacker = e.id;
  const target = victimOf(sys, e);
  if (!combatHeightReachable(e, target)) return;
  if (nativeCivilianContact(sys, e, target, dHypot(target.transform.x - e.transform.x, target.transform.z - e.transform.z))) {
    sys.world.events.emit({
      type: 'infected.attack',
      tick: sys.world.tick,
      sourceId: e.id,
      attackId: b.attackId,
      targetId,
      special: b.special,
      amount: 0,
    });
    return;
  }
  // The Alpha's ordinary attack is a rake followed by a bite. The bite
  // accounts for a fifth of the damage, the two claws for the rest.
  if (infectedTraits(e.archetype)?.alpha && e.body?.missing.length) damage *= (1 + 2 * armsLeft(e)) / 5;
  const contactScale = sys.contactDamage.get(targetId)?.meleeScale ?? 0;
  if (contactScale > 0) {
    hitSquadMember(sys, e, target, damage * e.combat!.damageMultiplier * contactScale);
    return;
  }
  const amount = sys.world.systems.combat!.damage.apply({
    attackId: b.attackId,
    actionId: e.archetype,
    sourceId: e.id,
    targetId,
    origin: e.transform,
    direction: { x: b.dx, z: b.dz },
    base: damage,
    multiplier: e.combat!.damageMultiplier,
    type: 'melee',
    knockback: b.special === 'charge' ? 3.2 : 0,
    stagger: 0,
  });
  sys.world.events.emit({
    type: 'infected.attack',
    tick: sys.world.tick,
    sourceId: e.id,
    attackId: b.attackId,
    targetId,
    special: b.special,
    amount,
  });
}
/** Native humans (the level's `nativeContactArchetypes` rule) share the outbreak contact hold, rescue and turning rules. */
export function nativeCivilianContact(sys: MeleeContext, e: EntitySnapshot, target: EntitySnapshot, distance: number): boolean {
  const c = target.civilian;
  if (
    e.infected!.human ||
    !sys.world.rules.infected.nativeContactArchetypes.includes(e.archetype) ||
    !c?.panic ||
    !canGrab(e) ||
    target.health.current <= 0 ||
    target.infection ||
    !combatHeightReachable(e, target)
  )
    return false;
  // A neighbour's attack must not invoke the generic civilian hit reaction:
  // that reaction releases an existing grab as though the player rescued it.
  if (c.state === 'grabbed') return true;
  if (
    grabGraceActive(sys.world, target) ||
    !['calm', 'alarmed', 'flee'].includes(c.state) ||
    distance > strikeRange(sys, e, target) ||
    !sys.world.systems.combat!.query.visible(e.transform, target.transform)
  )
    return false;
  sys.world.systems.npcs?.civilians.outbreak?.grab(target, e);
  return true;
}
/** E26 uses the same authored attack damage when resolving barricades. */
export function barricadeDamage(sys: MeleeContext, sourceId: number, base: number): number {
  const traits = infectedTraits(sys.world.entities.get(sourceId)?.archetype);
  return traits?.barricadeFlat ?? base * (traits?.barricadeFactor ?? 1);
}
/** A normal melee hit on a following squad member (Damage ignores civilians): same damage as on the courier; the last hit kills. */
export function hitSquadMember(sys: MeleeContext, e: EntitySnapshot, target: EntitySnapshot, amount: number): void {
  const prev = target.health.current;
  target.health.current = Math.max(0, prev - amount);
  const amountDealt = prev - target.health.current;
  // The last hit turns him like a bite (fatalByInfected); he only stays dead where turning is impossible.
  if (target.health.current <= 0 && target.civilian && !sys.world.systems.npcs?.civilians.outbreak?.fatalByInfected(target, e.id)) {
    target.civilian.state = 'finished';
    target.civilian.entered = sys.world.tick;
    target.civilian.story = null;
  }
  sys.world.events.emit({
    type: 'infected.attack',
    tick: sys.world.tick,
    sourceId: e.id,
    attackId: e.infected!.attackId,
    targetId: target.id,
    special: e.infected!.special,
    amount: amountDealt,
  });
}
