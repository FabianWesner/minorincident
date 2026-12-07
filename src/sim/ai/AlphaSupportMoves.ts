import { humanInfected, infectedSpecialMoves, infectedTraits, type InfectedSpecialMove } from '../../data/infected';
import { alphaTypes, untypedAlphaSupportMoves } from '../../data/alphaTypes';
import type { EntitySnapshot } from '../world/types';
import type { InfectedSystem } from './infected/InfectedSystem';
import { dHypot } from '../../core/deterministicMath';
import { dropPath } from '../steering/route';

/** Alpha and zoo support moves use the shared scheduler and entity-owned checkpoint state. */
export class AlphaSupportMoves {
  private readonly regularTypes = new Set(humanInfected.filter(d => !d.alpha).map(d => d.id));
  constructor(private readonly ai: InfectedSystem) {}
  private regular(e: EntitySnapshot): boolean {
    return !!e.infected && this.regularTypes.has(e.archetype);
  }
  tryStart(e: EntitySnapshot, target: EntitySnapshot): boolean {
    const authored = this.ai.prepareSupport(e.id, target.id);
    if (authored !== undefined) return authored;
    const b = e.infected!,
      tick = this.ai.world.tick;
    if (
      !infectedTraits(e.archetype)?.alpha ||
      b.specialAttack ||
      tick < b.cooldown ||
      tick < (b.specialRecoveryUntil ?? 0)
    )
      return false;
    const moves: readonly InfectedSpecialMove[] = b.alphaType ? alphaTypes[b.alphaType].moves : untypedAlphaSupportMoves;
    const { p, t, distance, ready, start } = supportAttack(this.ai, e, target, moves, move => infectedSpecialMoves[move].windup);
    if (
      distance > 25 ||
      !(b.alphaType === 'thrower' ? this.ai.hearing.lineOfSight(e.transform, t) : this.ai.hearing.sees(e, t))
    )
      return false;
    if (b.alphaType === 'thrower') {
      if (distance <= 8 && ready('alpha.barrage') && this.ai.props.nearestLight(e, 2) && start('alpha.barrage')) return true;
      if (
        distance >= 4 &&
        distance <= 30 &&
        ready('alpha.living-missile') &&
        this.ai.props.nearestLiving(e, 2) &&
        start('alpha.living-missile')
      )
        return true;
    }
    if (
      distance >= 0 &&
      distance <= 25 &&
      ready('alpha.grab-throw') &&
      this.ai.props.nearestObject(e, 2) &&
      start('alpha.grab-throw')
    )
      return true;
    // Within melee range the ordinary contact attack takes priority over scavenging.
    if (b.alphaType === 'thrower' && distance > 8) {
      const object = ready('alpha.grab-throw') ? this.ai.props.nearestObject(e, 6) : undefined;
      const position = object
        ? this.ai.props.objectPosition(object.id)
        : ready('alpha.living-missile')
          ? this.ai.props.nearestLiving(e, 6)?.transform
          : undefined;
      if (position && dHypot(position.x - p.x, position.z - p.z) > 1.25) {
        this.ai.seek(e, position);
        this.ai.world.spatial.set(e.id, p.x, p.z);
        e.combat!.attacking = false;
        return true;
      }
    }
    if (
      distance <= (b.alphaType === 'screamer' ? 8 : 15) &&
      ready('alpha.roar') &&
      start('alpha.roar', b.alphaType === 'screamer' ? 8 : 18)
    )
      return true;
    return false;
  }
  update(e: EntitySnapshot): void {
    const a = e.infected!.specialAttack!,
      spec = infectedSpecialMoves[a.move];
    if (a.stage !== 'active') return;
    if (spec.roar) {
      this.roar(e, a, spec);
    } else if (spec.throwProp?.kind === 'light') {
      this.barrage(e, a);
    } else if (spec.throwProp) {
      if (!a.projectile && !this.ai.props.launchSpecial(e, a, spec.throwProp.radiusM)) {
        this.ai.cancelSpecial(e.id);
        return;
      }
      if (this.ai.props.updateSpecial(e, a)) this.ai.finishSpecial(e.id);
    }
  }
  /** An active roar: a screamer stuns the humans in sight, then the eligible infected nearby are called to the goal (rage buff). */
  private roar(
    e: EntitySnapshot,
    a: NonNullable<NonNullable<EntitySnapshot['infected']>['specialAttack']>,
    spec: (typeof infectedSpecialMoves)[keyof typeof infectedSpecialMoves],
  ): void {
    const roar = spec.roar!;
    this.ai.events.emit({ type: 'alpha.roar', tick: this.ai.world.tick, actorId: e.id });
    const screamer = e.infected!.alphaType === 'screamer',
      radius = roar.callM;
    if (screamer) {
      for (const human of this.ai.hearing.humans.within(a.area, 8)) {
        const target = this.ai.world.entities.get(human.id);
        if (
          target &&
          !target.companion &&
          !target.escort?.child &&
          target.health.current > 0 &&
          this.ai.hearing.lineOfSight(e.transform, target.transform)
        ) {
          this.ai.world.systems.combat!.status.apply(
            target,
            { kind: 'stunned', duration: 1, maxStacks: 1, dps: 0, slow: 0 },
            e.id,
            'infected.alpha.roar',
            a.attackId,
          );
          // NPC locomotion uses the shared stagger clock to stop its body.
          if (target.combat) target.combat.staggerUntil = Math.max(target.combat.staggerUntil, this.ai.world.tick + 60);
        }
      }
    }
    let called = 0;
    const limit = screamer ? 6 + ((e.agent!.key + a.attackId) % 5) : Infinity;
    for (const other of this.ai.active) {
      const eligible = this.regular(other);
      if (!eligible || called >= limit || !roarTargetReady(this.ai, e, other, a, radius)) continue;
      called++;
      // Screamer calls the group to the telegraphed player position; legacy/zoo roars converge on their caller.
      const goal = screamer ? a.target : a.area;
      const duration = 300;
      applyRoarBuff(this.ai, e, other, a, roar, goal, duration);
    }
    this.ai.finishSpecial(e.id);
  }
  /** A light-prop barrage: three throws, each picked up, telegraphed and launched while earlier flights land. */
  private barrage(e: EntitySnapshot, a: NonNullable<NonNullable<EntitySnapshot['infected']>['specialAttack']>): void {
    a.barrageRemaining ??= 3;
    const flights = (a.barrageProjectiles ??= []);
    for (let i = flights.length - 1; i >= 0; i--) {
      a.projectile = flights[i];
      if (this.ai.props.updateSpecial(e, a)) flights.splice(i, 1);
    }
    delete a.projectile;
    if (!a.barrageRemaining) {
      if (!flights.length) this.ai.finishSpecial(e.id);
      return;
    }
    if (!a.pickup) {
      if (!this.ai.props.pickupSpecial(e, a)) {
        a.barrageRemaining = 0;
        return;
      }
      a.barrageNextTick = this.ai.world.tick + 30;
      this.ai.world.events.emit({
        type: 'telegraph',
        tick: this.ai.world.tick,
        sourceId: e.id,
        attackId: a.attackId,
        special: a.move,
        move: a.move,
        duration: 0.5,
        startTick: this.ai.world.tick,
        activeTick: a.barrageNextTick,
        cooldownExpiry: a.cooldownExpiry,
        target: { ...a.target },
        area: { ...a.area },
      });
    }
    this.ai.props.holdSpecial(e, a);
    if (this.ai.world.tick < (a.barrageNextTick ?? a.activeTick)) return;
    if (!this.ai.props.launchSpecial(e, a, 2)) {
      a.barrageRemaining = 0;
      return;
    }
    flights.push(a.projectile!);
    delete a.projectile;
    this.ai.world.events.emit({
      type: 'infected.special',
      tick: this.ai.world.tick,
      sourceId: e.id,
      move: a.move,
      attackId: a.attackId,
      stage: 'active',
    });
    a.barrageRemaining--;
  }
}

export function supportReady(ai: InfectedSystem, e: EntitySnapshot): boolean {
  const b = e.infected!, tick = ai.world.tick;
  return !!infectedTraits(e.archetype)?.alpha && !b.specialAttack && tick >= b.cooldown && tick >= (b.specialRecoveryUntil ?? 0);
}
export function supportAttack(ai: InfectedSystem, e: EntitySnapshot, target: EntitySnapshot,
  moves: readonly InfectedSpecialMove[], timing: (move: InfectedSpecialMove) => number) {
  const b = e.infected!, tick = ai.world.tick;
  const p = e.transform,
      t = target.transform,
      dx = t.x - p.x,
      dz = t.z - p.z,
      distance = dHypot(dx, dz);
    const ready = (move: (typeof moves)[number]) =>
      moves.includes(move) &&
      tick +
        timing(move) >=
        (b.specialCooldowns?.[move] ?? 0);
    const start = (move: (typeof moves)[number], radius = 1) =>
      ai.startSpecial(
        e.id,
        move,
        { id: target.id, x: t.x, z: t.z },
        { x: p.x, z: p.z, radius, dx: dx / (distance || 1), dz: dz / (distance || 1) },
      );
  return { p, t, distance, ready, start };
}

export function roarTargetReady(ai: InfectedSystem, source: EntitySnapshot, target: EntitySnapshot,
  a: NonNullable<NonNullable<EntitySnapshot['infected']>['specialAttack']>, radius: number): boolean {
  return target.health.current > 0 && target.attachedTo === undefined && !target.infected!.specialAttack &&
    (target.transform.x - a.area.x) ** 2 + (target.transform.z - a.area.z) ** 2 <= radius * radius && ai.specialHit(source.id, target.id);
}
export function applyRoarBuff(ai: InfectedSystem, e: EntitySnapshot, other: EntitySnapshot,
  a: NonNullable<NonNullable<EntitySnapshot['infected']>['specialAttack']>,
  roar: NonNullable<(typeof infectedSpecialMoves)[keyof typeof infectedSpecialMoves]['roar']>,
  goal: { x: number; z: number }, duration: number): void {
      other.infected!.roar = {
        sourceId: e.id,
        attackId: a.attackId,
        x: goal.x,
        z: goal.z,
        until: ai.world.tick + duration,
        speedScale: Math.max(other.infected!.roar?.speedScale ?? 1, roar.speedScale ?? 1),
        speedUntil:
          roar.speedScale !== undefined
            ? ai.world.tick + duration
            : (other.infected!.roar?.speedUntil ?? other.infected!.roar?.until ?? ai.world.tick),
      };
      other.infected!.state = 'idle';
      other.infected!.heardTargetId = 0;
      other.infected!.targetId = 0;
      other.infected!.grabUntil = 0;
      if (other.infected!.human) {
        other.infected!.human.targetId = 0;
        other.infected!.human.mode = 'wander';
        other.infected!.human.hasGoal = false;
        other.infected!.human.biteTargetId = 0;
      }
      delete other.infected!.escape;
      dropPath(other.infected!);
      ai.world.events.emit({
        type: 'infected.roar-buff',
        tick: ai.world.tick,
        sourceId: e.id,
        targetId: other.id,
        attackId: a.attackId,
        stage: 'active',
        until: ai.world.tick + duration,
      });
}
