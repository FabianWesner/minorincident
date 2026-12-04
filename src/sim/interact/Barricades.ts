import { barricadeTraitsOf } from '../../data/barricades';
import { dropPath } from '../steering/route';
import * as RAPIER from '@dimforge/rapier3d-compat';
import { infectedDef, infectedTraits } from '../../data/infected';
import { isLevelId } from '../level/levelRegistry';
import type { CoverWall } from '../combat/HitQuery';
import type { EntitySnapshot } from '../world/types';
import { actorRadius } from '../world/SolidRegistry';
import type { SimWorld } from '../root/SimWorld';
import type { PushProp } from './PropSystem';
import { dHypot, dAtan2, dCos, dSin } from '../../core/deterministicMath';

/** World-space authored rail. inward points toward the defended side; IDs remain stable for missions. */
export interface BarricadeSlot {
  id: string;
  groupId: string;
  a: { x: number; z: number };
  b: { x: number; z: number };
  height: number;
  depth?: number;
  boardUp?: boolean;
  inward?: { x: number; z: number };
  /** Already braced obstacles (e.g. the bridge blockade), rather than a build interaction. */
  initialHp?: number;
  /** Low sandbag cover permits runners to cross in 72 ticks. */
  sandbag?: boolean;
  /** Army/destructible cover can break without exposing a player rebuild interaction. */
  playerBuildable?: boolean;
  /** Share of their damage that attackers other than the Alpha deal to this slot (military wall: the horde scratches, an Alpha tears it down). */
  hordeShare?: number;
}
/** Serialized on the slot entity: checkpoints preserve HP, coverage and participating prop IDs. */
export interface BarricadeState {
  slot: BarricadeSlot;
  coverage: number;
  props: string[];
  carId?: number;
  intact: boolean;
  hitTick: number;
  breaks: number;
}
export type BarricadeEvent =
  | {
      type: 'barricade.damaged';
      tick: number;
      id: number;
      sourceId: number;
      attackId: number;
      slotId: string;
      groupId: string;
      previousHp: number;
      hp: number;
      amount: number;
      props: string[];
    }
  | { type: 'barricade.built' | 'barricade.broken' | 'barricade.repaired'; tick: number; id: number; slotId: string; groupId: string };

/** Coverage, brace/board/repair and blocker lifecycle. Uses E11 interactions and E07 damage/navigation. */
export class Barricades {
  private readonly detour: number[] = [];
  private readonly obstacles: [EntitySnapshot, CoverWall, number][] = [];
  private obstacleTick = -1;
  private readonly decisions = new Map<number, { until: number; id: number; attack: boolean; goalX: number; goalZ: number }>();
  constructor(private readonly world: SimWorld) {
    world.events.on('interact.completed', e => {
      if (e.type !== 'interact.completed') return;
      const entity = world.entities.get(e.id),
        b = entity?.barricade;
      if (!entity || !b || !this.playerBuildable(entity)) return;
      if (b.intact) {
        entity.health.current = Math.min(entity.health.max, entity.health.current + entity.health.max * 0.25);
        this.emit(entity, 'barricade.repaired');
      } else this.build(entity);
      entity.interactable!.completed = false;
      entity.interactable!.progress = 0;
    });
    world.events.on('combat.hit', e => {
      if (e.type !== 'combat.hit' || e.amount <= 0) return;
      const entity = world.entities.get(e.targetId);
      if (!entity?.barricade?.intact) return;
      entity.barricade.hitTick = world.tick;
      this.sound(entity, 'hit');
      const slot = entity.barricade.slot;
      world.events.emit({
        type: 'barricade.damaged',
        tick: world.tick,
        id: entity.id,
        sourceId: e.sourceId,
        attackId: e.attackId,
        slotId: slot.id,
        groupId: slot.groupId,
        previousHp: entity.health.current + e.amount,
        hp: entity.health.current,
        amount: e.amount,
        props: [...entity.barricade.props],
      });
      if (entity.health.current <= 0) this.break(entity);
    });
    world.events.on('world.blocker.changed', () => {
      this.decisions.clear();
      this.obstacleTick = -1;
    });
  }
  spawn(slot: BarricadeSlot): number {
    if (this.find(slot.id)) throw new Error(`Duplicate barricade slot: ${slot.id}`);
    if (
      ![slot.a.x, slot.a.z, slot.b.x, slot.b.z, slot.height, slot.depth ?? 0.7, slot.initialHp ?? 200].every(Number.isFinite) ||
      dHypot(slot.b.x - slot.a.x, slot.b.z - slot.a.z) < 0.1 ||
      slot.height <= 0 ||
      (slot.depth ?? 0.7) <= 0 ||
      (slot.initialHp ?? 200) <= 0
    )
      throw new RangeError('Invalid barricade slot');
    const x = (slot.a.x + slot.b.x) / 2,
      z = (slot.a.z + slot.b.z) / 2;
    const id = this.world.systems.interactables!.spawn(
      'barricade',
      { x, z },
      { radius: 1.6, holdTime: slot.boardUp ? 2 : 1.5, instant: !slot.boardUp, label: slot.boardUp ? 'Board up' : 'Brace' },
    );
    const e = this.world.entities.get(id)!;
    const raisedY = this.world.rules.props.raisedSlots[slot.id];
    if (raisedY !== undefined) e.transform.y = raisedY;
    e.health = { current: 0, max: 200 };
    e.barricade = { slot: structuredClone(slot), coverage: 0, props: [], intact: false, hitTick: -60, breaks: 0 };
    e.combat = {
      radius: dHypot(slot.b.x - slot.a.x, slot.b.z - slot.a.z) / 2,
      armor: 0,
      shield: false,
      staggerUntil: 0,
      attacking: false,
      damageMultiplier: 1,
      statuses: [],
    };
    this.world.spatial.delete(id);
    if (slot.initialHp) this.build(e, slot.initialHp);
    return id;
  }
  private find(slotId: string): EntitySnapshot | undefined {
    return this.world.entities.values().find(e => e.barricade?.slot.id === slotId);
  }
  /** Campaign rebuilds belong to the missions that use them; sandbox E26 fixtures remain buildable. */
  playerBuildable(entity: EntitySnapshot): boolean {
    return (
      !!entity.barricade &&
      entity.barricade.slot.playerBuildable !== false &&
      (!isLevelId(this.world.scenario) || this.world.rules.props.playerBarricades)
    );
  }
  /** Mission predicate: unknown/unbuilt/broken slots return false. */
  barricadeIntact(slotId: string): boolean {
    return this.find(slotId)?.barricade?.intact === true;
  }
  /** Empty or unknown groups return false; every authored slot must be intact. */
  allBarricaded(groupId: string): boolean {
    const group = this.world.entities.values().filter(e => e.barricade?.slot.groupId === groupId);
    return group.length > 0 && group.every(e => e.barricade!.intact);
  }
  private wall(e: EntitySnapshot): CoverWall {
    const s = e.barricade!.slot,
      depth = s.depth ?? 0.7;
    // A raised slot's leaf is drawn at the entity's elevated pose, so its physical slab must
    // occupy that same vertical band instead of sealing only ground level.
    const y = this.world.rules.props.raisedSlots[s.id] !== undefined ? e.transform.y : s.height / 2;
    return {
      x: e.transform.x,
      z: e.transform.z,
      y,
      halfY: s.height / 2,
      halfX: Math.max(0.15, Math.abs(s.b.x - s.a.x) / 2 + depth / 2),
      halfZ: Math.max(0.15, Math.abs(s.b.z - s.a.z) / 2 + depth / 2),
      entityId: e.id,
    };
  }
  private candidates(e: EntitySnapshot): { items: PushProp[]; coverage: number } {
    const s = e.barricade!.slot,
      dx = s.b.x - s.a.x,
      dz = s.b.z - s.a.z,
      width = dHypot(dx, dz),
      nx = dx / width,
      nz = dz / width;
    const intervals: [number, number][] = [],
      items: PushProp[] = [];
    for (const p of this.world.systems.props?.items ?? []) {
      if (p.fixed || p.braced || !p.body.isEnabled()) continue;
      const x = p.pose.p[0] - s.a.x,
        z = p.pose.p[2] - s.a.z;
      if (Math.abs(x * -nz + z * nx) > (s.depth ?? 0.7) / 2 + Math.min(p.half[0], p.half[2])) continue;
      const yaw = 2 * dAtan2(p.pose.q[1], p.pose.q[3]);
      const half =
        (Math.abs(nx * dCos(yaw) - nz * dSin(yaw)) * p.half[0] + Math.abs(nx * dSin(yaw) + nz * dCos(yaw)) * p.half[2]) *
        (p.metadata.barricadeValue ?? 1);
      const center = x * nx + z * nz,
        a = Math.max(0, center - half),
        b = Math.min(width, center + half);
      if (a < b && p.half[1] * 2 >= s.height * barricadeTraitsOf(e.archetype, s.groupId).braceHeightFactor) {
        intervals.push([a, b]);
        items.push(p);
      }
    }
    intervals.sort((a, b) => a[0] - b[0]);
    let covered = 0,
      end = 0;
    for (const [a, b] of intervals) {
      covered += Math.max(0, b - Math.max(a, end));
      end = Math.max(end, b);
    }
    return { items, coverage: Math.min(1, covered / width) };
  }
  private car(e: EntitySnapshot) {
    const s = e.barricade!.slot,
      dx = s.b.x - s.a.x,
      dz = s.b.z - s.a.z,
      width = dHypot(dx, dz);
    for (const car of this.world.systems.vehicles?.cars.values() ?? []) {
      const t = car.entity.transform,
        v = car.entity.vehicle!;
      if (v.driver !== null || v.braced || car.entity.health.current <= 0 || car.physics.speed >= 0.5) continue;
      if (Math.abs(((t.x - s.a.x) * -dz) / width + ((t.z - s.a.z) * dx) / width) > (s.depth ?? 0.7) / 2 + car.physics.def.width / 2)
        continue;
      const half =
        (Math.abs((dx / width) * dCos(t.yaw) - (dz / width) * dSin(t.yaw)) * car.physics.def.length +
          Math.abs((dx / width) * dSin(t.yaw) + (dz / width) * dCos(t.yaw)) * car.physics.def.width) /
        2;
      const center = ((t.x - s.a.x) * dx + (t.z - s.a.z) * dz) / width;
      if (center - half <= 0 && center + half >= width) return car;
    }
  }
  /** E11 prompt update before stand-to-interact selects a slot. Movement interrupts board/repair. */
  update(): void {
    for (const e of this.world.entities.iterate()) {
      const b = e.barricade,
        c = e.interactable;
      if (!b || !c) continue;
      if (b.intact && e.health.current <= 0) this.break(e);
      if (!this.playerBuildable(e)) {
        c.enabled = false;
        c.progress = 0;
        b.coverage = b.intact ? 1 : 0;
        continue;
      }
      const candidates = b.intact ? null : this.candidates(e);
      b.coverage = b.intact || b.slot.boardUp || this.car(e) ? 1 : candidates!.coverage;
      c.label = b.intact ? 'Repair' : b.slot.boardUp ? 'Board up' : 'Brace';
      c.holdTime = b.intact || b.slot.boardUp ? 2 : 1.5;
      c.instant = !b.intact && !b.slot.boardUp;
      c.enabled = b.intact ? e.health.current < e.health.max && !b.slot.initialHp : b.slot.boardUp === true || b.coverage >= 0.8;
      if (!c.enabled) c.progress = 0;
    }
  }
  /** E24 service leaf uses the same HP, blocker, attack and checkpoint lifecycle as a brace. */
  closeServiceGate(id: number, hp: number): void {
    const e = this.world.entities.get(id);
    if (!e?.barricade || e.barricade.intact) return;
    e.barricade.slot.initialHp = hp;
    this.build(e, hp);
  }
  /** Props pushed against a closed metro leaf add their normal E26 HP once. */
  braceServiceGate(id: number): void {
    const e = this.world.entities.get(id),
      b = e?.barricade;
    if (!e || !b?.intact || !barricadeTraitsOf(e.archetype, b.slot.groupId).hunterTarget) return;
    const items = this.candidates(e).items;
    for (const p of items) {
      b.props.push(p.id);
      const hp = p.metadata.barricadeHP ?? 80;
      e.health.max += hp;
      e.health.current += hp;
      this.world.systems.props!.brace(p, true);
    }
    if (items.length) this.sound(e, 'brace');
  }
  private build(e: EntitySnapshot, initialHp?: number): void {
    const b = e.barricade!,
      result = this.candidates(e),
      car = this.car(e);
    if (!initialHp && !b.slot.boardUp && !car && result.coverage < 0.8) return;
    const items = b.slot.boardUp || initialHp || car ? [] : result.items;
    b.props = items.map(p => p.id);
    b.intact = true;
    b.coverage = 1;
    e.kind = 'barricade';
    const hp =
      initialHp ??
      (car ? car.entity.health.current * 2 : b.slot.boardUp ? 200 : items.reduce((sum, p) => sum + (p.metadata.barricadeHP ?? 80), 0));
    e.health = { current: hp, max: hp };
    Object.assign(e.interactable!, { label: 'Repair', holdTime: 2, instant: false, enabled: false });
    if (car) {
      b.carId = car.entity.id;
      car.entity.vehicle!.braced = true;
      car.physics.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, false);
    }
    for (const p of items) this.world.systems.props!.brace(p, true);
    this.world.spatial.set(e.id, e.transform.x, e.transform.z);
    this.world.systems.interactables!.block(e.id, this.wall(e));
    this.sound(e, 'brace');
    this.emit(e, 'barricade.built');
  }
  private break(e: EntitySnapshot): void {
    const b = e.barricade!;
    if (!b.intact) return;
    b.intact = false;
    b.breaks++;
    e.kind = 'device';
    e.health.current = 0;
    this.world.systems.interactables!.unblock(e.id);
    this.world.spatial.delete(e.id);
    for (const id of b.props) {
      const p = this.world.systems.props?.items.find(p => p.id === id);
      if (p) this.world.systems.props!.brace(p, false, b.slot.inward);
    }
    if (b.carId !== undefined) {
      const car = this.world.systems.vehicles?.cars.get(b.carId);
      if (car) {
        car.entity.vehicle!.braced = false;
        car.physics.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
        const inward = b.slot.inward ?? { x: 0, z: 1 };
        car.physics.body.applyImpulse(
          { x: inward.x * car.physics.def.mass * 2, y: car.physics.def.mass, z: inward.z * car.physics.def.mass * 2 },
          true,
        );
      }
      delete b.carId;
    }
    b.props = [];
    this.sound(e, 'break');
    this.emit(e, 'barricade.broken');
    this.world.events.emit({ type: 'vfx.effect', tick: this.world.tick, kind: 'objective', position: e.transform, radius: 1 });
  }
  private emit(e: EntitySnapshot, type: 'barricade.built' | 'barricade.broken' | 'barricade.repaired'): void {
    const s = e.barricade!.slot;
    this.world.events.emit({ type, tick: this.world.tick, id: e.id, slotId: s.id, groupId: s.groupId });
  }
  private sound(e: EntitySnapshot, phase: 'brace' | 'hit' | 'break'): void {
    this.world.events.emit({
      type: 'barricade.sound',
      tick: this.world.tick,
      sourceId: e.id,
      position: e.transform,
      phase,
      hp: e.health.current,
      maxHp: e.health.max,
    });
  }
  /** Restore after entity/prop checkpoint load or a physics world rebuild. */
  rebuild(): void {
    for (const p of this.world.systems.props?.items ?? [])
      if (p.braced) {
        p.braced = false;
        p.body.setBodyType(RAPIER.RigidBodyType.Dynamic, false);
        p.body.sleep();
      }
    for (const e of this.world.entities.iterate())
      if (e.barricade) {
        if (e.barricade.intact) {
          for (const id of e.barricade.props) {
            const p = this.world.systems.props?.items.find(p => p.id === id);
            if (p) this.world.systems.props!.brace(p, true);
          }
          this.world.systems.interactables!.block(e.id, this.wall(e));
        } else this.world.systems.interactables!.unblock(e.id);
      }
    for (const car of this.world.systems.vehicles?.cars.values() ?? []) {
      const intact = this.world.entities.values().some(e => e.barricade?.intact && e.barricade.carId === car.entity.id);
      car.entity.vehicle!.braced = intact;
      car.physics.body.setBodyType(intact ? RAPIER.RigidBodyType.KinematicPositionBased : RAPIER.RigidBodyType.Dynamic, false);
    }
    this.decisions.clear();
  }
  /** Select an obstructing brace. Budgeted and cached: detours <=1.5x are preferred. */
  attackTarget(attacker: EntitySnapshot, goal: { x: number; z: number }, targetable?: (entity: EntitySnapshot) => boolean): EntitySnapshot | undefined {
    if (this.obstacleTick !== this.world.tick) {
      this.obstacleTick = this.world.tick;
      this.obstacles.length = 0;
      for (const e of this.world.entities.iterate())
        if (e.barricade?.intact) {
          const wall = this.wall(e);
          this.obstacles.push([e, wall, dHypot(wall.halfX, wall.halfZ)]);
        }
      for (const [id, wall] of this.world.systems.props?.navWalls ?? []) {
        const e = this.world.entities.get(id);
        if (e && e.health.current > 0) this.obstacles.push([e, wall, dHypot(wall.halfX, wall.halfZ)]);
      }
    }
    if (!this.obstacles.length) return;
    // The attack segment is constant across this scan, and wall radii are
    // constant for the tick's obstacle list. Dense hordes used to recompute
    // both hypotenuses for every attacker/obstacle pair.
    const ax = attacker.transform.x,
      az = attacker.transform.z;
    const dx = goal.x - ax,
      dz = goal.z - az,
      length = dHypot(dx, dz);
    const along = Math.max(0.01, length * length),
      across = Math.max(0.01, length);
    const minX = Math.min(ax, goal.x),
      maxX = Math.max(ax, goal.x),
      minZ = Math.min(az, goal.z),
      maxZ = Math.max(az, goal.z);
    for (const [e, wall, radius] of this.obstacles) {
      if (targetable && !targetable(e)) continue;
      // Streamed districts retain distant prop obstacles. A wall's enclosing
      // circle must overlap the segment bounds before it can obstruct it.
      // Keep the original order and exact projection/detour checks below.
      if (length >= 0.1 && (wall.x + radius < minX || wall.x - radius > maxX || wall.z + radius < minZ || wall.z - radius > maxZ)) continue;
      const wx = wall.x - ax,
        wz = wall.z - az;
      const projection = (wx * dx + wz * dz) / along;
      if (projection <= 0 || projection >= 1) continue;
      const cross = Math.abs(wx * dz - wz * dx) / across;
      if (cross > radius) continue;
      const cache = this.decisions.get(attacker.id);
      if (cache && cache.id === e.id && cache.until > this.world.tick && dHypot(cache.goalX - goal.x, cache.goalZ - goal.z) < 1) {
        if (cache.attack) return e;
        continue;
      }
      const nav = this.world.systems.infected!.navigation.grid(attacker.transform);
      const found = nav.path(
        nav.nearestCell(attacker.transform.x, attacker.transform.z),
        nav.nearestCell(goal.x, goal.z),
        this.detour,
        300,
      );
      const attack = !found || this.detour.length * nav.cellSize > length * 1.5;
      this.decisions.set(attacker.id, { id: e.id, until: this.world.tick + 60, attack, goalX: goal.x, goalZ: goal.z });
      if (attack) return e;
    }
  }
  /** Fixed tick vault over low sandbags and military wire; crawlers and Alphas keep attacking. */
  vault(attacker: EntitySnapshot, target?: EntitySnapshot): boolean {
    const brain = attacker.infected!;
    // A nail fixes the body in place even if it lands during a vault. Pause
    // the vault clock so it resumes from the same point when the pin expires.
    if (attacker.combat?.statuses.some(status => status.kind === 'pinned' && status.expires > this.world.tick)) {
      if (brain.vault) brain.vault.pausedAt ??= this.world.tick;
      return !!brain.vault;
    }
    if (brain.vault?.pausedAt !== undefined) {
      brain.vault.started += this.world.tick - brain.vault.pausedAt;
      delete brain.vault.pausedAt;
    }
    const slot = target?.barricade?.slot,
      vaultRule = barricadeTraitsOf(target?.archetype, slot?.groupId).vault,
      militaryWire = !!vaultRule && slot?.groupId === vaultRule.group && slot.height <= vaultRule.maxHeight;
    const traits = infectedTraits(attacker.archetype);
    const leaperClimb = !!traits?.alpha && brain.alphaType === 'leaper' && !!slot && slot.height <= 1.2;
    if (
      !brain.vault &&
      slot &&
      ((slot.sandbag && slot.height < 0.9) || militaryWire || leaperClimb) &&
      (!!traits?.vaultsSandbags || leaperClimb || (militaryWire && !traits?.neverClimbs && vaultRule!.climbers.includes(attacker.archetype))) &&
      this.withinReach(attacker, target!)
    ) {
      const wall = this.wall(target),
        from = { x: attacker.transform.x, z: attacker.transform.z };
      const alongX = wall.halfZ > wall.halfX;
      const sign = alongX ? Math.sign(wall.x - from.x) || 1 : Math.sign(wall.z - from.z) || 1;
      const to = { x: alongX ? wall.x + sign * (wall.halfX + 0.7) : from.x, z: alongX ? from.z : wall.z + sign * (wall.halfZ + 0.7) };
      // Parked convoy hulls occupy some of the far rail faces. A vault must
      // land on clear ground; otherwise the existing breach approach owns it.
      if (militaryWire && !this.world.systems.infected!.infectedNav.clear(to.x, to.z, attacker.combat!.radius)) return false;
      brain.vault = { started: this.world.tick, from, to, height: slot.height };
    }
    const vault = brain.vault;
    if (!vault) return false;
    const duration = vault.height >= 1 ? 60 : 72;
    // The body lands in one step at the end of the arc (the barrier cells stay blocked on the nav), so the landing must
    // be free of other bodies: an occupied landing holds the body just short of it for up to a second, then the
    // vault ends on this side (the solids would otherwise project the landing into the body standing there).
    if (vault.landingHeld !== undefined || this.world.tick - vault.started >= duration - 1) {
      if (!this.landingFree(attacker, vault.to)) {
        vault.landingHeld = (vault.landingHeld ?? 0) + 1;
        if (vault.landingHeld > 60) {
          delete brain.vault;
          dropPath(brain, 'path');
          brain.goal = -1;
          return false;
        }
        vault.started = this.world.tick - (duration - 2);
      } else if (vault.landingHeld !== undefined) {
        delete vault.landingHeld;
        vault.started = this.world.tick - duration;
      }
    }
    const t = Math.min(1, (this.world.tick - vault.started) / duration);
    // Taller wire-topped barriers require lifting clear before traversing, then landing beyond the far face.
    const travel = vault.height >= 1 ? Math.max(0, Math.min(1, (t - 0.3) / 0.4)) : t;
    attacker.transform.x = vault.from.x + (vault.to.x - vault.from.x) * travel;
    attacker.transform.z = vault.from.z + (vault.to.z - vault.from.z) * travel;
    attacker.transform.y = 0.7 + dSin(t * Math.PI) * (vault.height + 0.35);
    this.world.spatial.set(attacker.id, attacker.transform.x, attacker.transform.z);
    if (t === 1) {
      delete brain.vault;
      dropPath(brain, 'path');
      brain.goal = -1;
    }
    return true;
  }
  /** No other living character overlaps a vault landing at `to` (corpses, props and the vaulting body itself aside). */
  private landingFree(attacker: EntitySnapshot, to: { x: number; z: number }): boolean {
    const r = actorRadius(attacker);
    for (const id of this.world.spatial.query({ x: to.x, z: to.z, r: r + 1 }, this.landingScratch, false)) {
      const other = id === attacker.id ? undefined : this.world.entities.get(id);
      const actor = !!other && (other.id === 1 || !!other.infected || !!other.civilian || !!other.companion || !!other.escort);
      if (!actor || other.corpse || other.hidden || other.health.current <= 0 || other.passengerOf !== undefined) continue;
      if (dHypot(other.transform.x - to.x, other.transform.z - to.z) < r + actorRadius(other)) return false;
    }
    return true;
  }
  private readonly landingScratch: number[] = [];
  /** Combat distance to the rail face, rather than its midpoint (wide gates remain attackable). */
  withinReach(attacker: EntitySnapshot, target: EntitySnapshot): boolean {
    const w = target.barricade ? this.wall(target) : this.world.systems.props?.navWalls.get(target.id);
    if (!w) return dHypot(attacker.transform.x - target.transform.x, attacker.transform.z - target.transform.z) <= 2;
    return (
      dHypot(Math.max(0, Math.abs(attacker.transform.x - w.x) - w.halfX), Math.max(0, Math.abs(attacker.transform.z - w.z) - w.halfZ)) <=
      1.5
    );
  }
  /** Approach the near face when crowd spacing pushes an attacker out of reach. */
  approach(attacker: EntitySnapshot, target: EntitySnapshot): { x: number; z: number } {
    const w = target.barricade ? this.wall(target) : this.world.systems.props?.navWalls.get(target.id);
    if (!w) return { x: target.transform.x, z: target.transform.z };
    const pad = (this.world.systems.infected?.nav.clearance ?? 0.65) + 0.4;
    const x = Math.max(w.x - w.halfX, Math.min(w.x + w.halfX, attacker.transform.x));
    const z = Math.max(w.z - w.halfZ, Math.min(w.z + w.halfZ, attacker.transform.z));
    const dx = attacker.transform.x - x,
      dz = attacker.transform.z - z,
      length = dHypot(dx, dz);
    return { x: x + (length ? dx / length : 0) * pad, z: z + (length ? dz / length : -1) * pad };
  }
  /** Defined E07 attack cadence: one hit after windup followed by a one-second cooldown. */
  dps(archetype: string): number {
    const d = infectedDef(archetype);
    return (d.damage * (d.barricadeFactor ?? 1)) / (d.windup + 1);
  }
}
