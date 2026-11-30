// Adapted from Bruno Simon folio-2025 World/ExplosiveCrates.js (MIT, 41046b5):
// arm once, delay the blast, disable. Fixed tick timers replace GSAP/wall time.
import { DebrisPool } from '../../physics/DebrisPool';
import { Damage } from '../combat/Damage';
import { explosionDef, hazardExplosions } from '../../data/explosions';
import { Explosions } from '../combat/Explosions';
import type { DamageEvent } from '../combat/Damage';
import type { SimWorld } from '../world/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { Vec2 } from '../../input/InputFrame';
import { FieldFire } from './FieldFire';
import { VegetationFire } from './VegetationFire';
import { groundBurn } from '../combat/Status';
import { cure } from '../../levels/L10/district';
import { cureCrossingLines } from '../../levels/L10/crossingStories';
import { overlapsBuilding, overlapsPaving, overlapsRoad } from '../../levels/districts/validate';
import { lawnFireCells } from '../../levels/lawnFire';
import { cureEvacuationLane } from '../../levels/L10/vignettes';
import type { DistrictLayout } from '../../levels/districts/types';
export const hazardKinds = [
  'propane',
  'barrel',
  'gas-can',
  'car-alarm',
  'fuse-box',
  'fire',
  'toxic',
  'tear-gas',
  'extinguisher',
  'water',
  'metal-fence',
  'live-wire',
  'fuel-trail',
] as const;
export const destructibleKinds = ['fence', 'crate', 'barricade', 'cone', 'trash-can', 'mailbox', 'glass'] as const;
export type HazardKind = (typeof hazardKinds)[number];
export type DestructibleKind = (typeof destructibleKinds)[number];
const harmfulKinds: readonly HazardKind[] = ['fire', 'toxic', 'water', 'metal-fence', 'live-wire'];
export interface Hazard {
  kind: HazardKind;
  radius: number;
  fuseAt: number;
  exploded: boolean;
  activeUntil: number;
  leaked: boolean;
  /** Flamethrower puddles recycle expired identities instead of growing the entity list during sustained fire. */
  fuelPatch?: boolean;
  /** E27 fires: remaining spread generations and the tick the fire spreads once (half its life). */
  spread?: number;
  spreadAt?: number;
}
export interface Destructible {
  kind: DestructibleKind | 'fuel-trail';
  flammable: boolean;
  exposure: number;
  burnTime: number;
  burningUntil: number;
  broken: boolean;
  rammed?: { halfX: number; halfZ: number };
}
export interface HazardOptions {
  hp?: number;
  radius?: number;
  burnTime?: number;
  halfX?: number;
  halfZ?: number;
  duration?: number;
  spread?: number;
  playerDamageSource?: boolean;
}
/** E11 hazard triggers/damage; E27 consumes arming/blast events for richer effects. */
export class Hazards {
  readonly debris: DebrisPool;
  fieldFire: FieldFire | null = null;
  vegetationFire: VegetationFire | null = null;
  private fireLayouts: { layout: DistrictLayout; origin: readonly [number, number] }[] = [];
  private fallbackDamage: Damage | null = null;
  /** r39-l10nan: campaign levels replace world.combat after the hazards exist (npc install). A cached Damage kept the old
   * instance, so the god cheat (set on the live one) did not cover fire/toxic zones and the courier lost HP in god mode. */
  private get damage(): Damage {
    return this.world.combat?.damage ?? (this.fallbackDamage ??= new Damage(this.world));
  }
  private readonly neighbors: number[] = [];
  private readonly area = { x: 0, z: 0, r: 0 };
  private readonly blastTicks = new Int32Array(8).fill(-60);
  private blastCursor = 0;
  private readonly spreading: EntitySnapshot[] = [];
  constructor(private readonly world: SimWorld) {
    this.debris = new DebrisPool(world.physics);

    world.events.on('combat.hit', e => {
      if (e.type !== 'combat.hit' || e.amount <= 0) return;
      const entity = world.entities.get(e.targetId);
      if (!entity) return;
      const h = entity.hazard;
      if (h?.kind === 'extinguisher' && !h.exploded && (e.damageType === 'bullet' || e.damageType === 'melee')) this.extinguish(entity);
      if (h?.kind === 'car-alarm') this.alarm(entity);
      if (h?.kind === 'fuse-box' && e.damageType === 'bullet') this.electrify(entity);
      if (h?.kind === 'gas-can' && e.damageType === 'bullet' && !h.leaked) {
        h.leaked = true;
        for (let i = 0; i < 4; i++) this.spawn('fuel-trail', { x: entity.transform.x + i * 0.75, z: entity.transform.z });
        world.events.emit({ type: 'hazard.leaked', tick: world.tick, id: entity.id });
      }
      if (entity.health.current <= 0) this.destroy(entity);
    });
  }
  installFieldFire(): void {
    const districts = this.world.districts;
    this.fireLayouts = (districts?.districts ?? []).map(d => ({
      origin: d.origin,
      layout: d.id === 'D-CURE' ? { ...d.layout, surfaces: [...d.layout.surfaces, ...cureEvacuationLane(d.decay.placements)] } : d.layout,
    }));
    const roads = [...cure.regions.map(r => r.route), ...cure.detours.map(r => r.route), ...cureCrossingLines.map(r => r.line)];
    const blocked = (a: Vec2, b: Vec2): boolean => {
      const side = (p: Vec2, q: Vec2, x: number, z: number) => (q.x - p.x) * (z - p.z) - (q.z - p.z) * (x - p.x);
      const crossing =
        this.world.scenario === 'L10' &&
        roads.some(line =>
          line.slice(1).some((end, i) => {
            const start = line[i],
              c = { x: start[0], z: start[1] },
              d = { x: end[0], z: end[1] };
            return (
              Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)) <= Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) &&
              Math.max(Math.min(a.z, b.z), Math.min(c.z, d.z)) <= Math.min(Math.max(a.z, b.z), Math.max(c.z, d.z)) &&
              side(a, b, c.x, c.z) * side(a, b, d.x, d.z) <= 0 &&
              side(c, d, a.x, a.z) * side(c, d, b.x, b.z) <= 0
            );
          }),
        );
      return (
        crossing ||
        this.fireLayouts.some(d => {
          const footprint = {
            min: [Math.min(a.x, b.x) - d.origin[0], 0, Math.min(a.z, b.z) - d.origin[1]] as [number, number, number],
            max: [Math.max(a.x, b.x) - d.origin[0], 0, Math.max(a.z, b.z) - d.origin[1]] as [number, number, number],
          };
          return overlapsRoad(d.layout, footprint) || overlapsPaving(d.layout, footprint) || overlapsBuilding(d.layout, footprint);
        })
      );
    };
    this.vegetationFire = districts
      ? new VegetationFire(
          districts.districts.flatMap(d =>
            d.decay.placements.map(p => ({
              ...p,
              id: `${d.id}/${p.id}`,
              position: [p.position[0] + d.origin[0], p.position[1], p.position[2] + d.origin[1]] as [number, number, number],
            })),
          ),
          districts.composition.id === 'L10' ? blocked : undefined,
        )
      : null;
    // A burning field cell affects a five metre square, so exclude cells whose
    // effect footprint overlaps an authored road lane, not just its centreline.
    this.fieldFire = districts
      ? new FieldFire(
          districts.districts.flatMap((d, index) =>
            d.decay.placements
              .filter(p => {
                if (p.assetId !== 'veg.corn-block') return true;
                const footprint = {
                  min: [p.position[0] - 5, 0, p.position[2] - 5] as [number, number, number],
                  max: [p.position[0] + 5, 0, p.position[2] + 5] as [number, number, number],
                };
                return (
                  !overlapsRoad(this.fireLayouts[index].layout, footprint) &&
                  !overlapsPaving(this.fireLayouts[index].layout, footprint) &&
                  !overlapsBuilding(this.fireLayouts[index].layout, footprint)
                );
              })
              .map(p => ({
                ...p,
                id: `${d.id}/${p.id}`,
                position: [p.position[0] + d.origin[0], p.position[1], p.position[2] + d.origin[1]] as [number, number, number],
              })),
          ),
          blocked,
          this.fireLayouts.flatMap(d => lawnFireCells(d.layout, d.origin)),
        )
      : null;
  }
  spawn(kind: HazardKind | DestructibleKind, pos: Vec2, opts: HazardOptions = {}): number {
    if (
      ![...hazardKinds, ...destructibleKinds].includes(kind) ||
      ![pos.x, pos.z, opts.hp ?? 1, opts.radius ?? 1, opts.burnTime ?? 1, opts.halfX ?? 0.5, opts.halfZ ?? 0.15, opts.duration ?? 1].every(
        Number.isFinite,
      ) ||
      [opts.hp ?? 1, opts.radius ?? 1, opts.burnTime ?? 1, opts.halfX ?? 0.5, opts.halfZ ?? 0.15, opts.duration ?? 1].some(n => n <= 0)
    )
      throw new RangeError('Invalid hazard');
    const isProp = (destructibleKinds as readonly string[]).includes(kind),
      hp = opts.hp ?? (kind === 'propane' || kind === 'barrel' ? 20 : kind === 'car-alarm' ? 1000 : 60);
    const e = this.world.entities.create({
      kind: isProp ? 'prop' : 'hazard',
      archetype: `${isProp ? 'prop' : 'hazard'}.${kind}`,
      faction: 'environment',
      health: { current: hp, max: hp },
      transform: { ...pos, y: 0.7, yaw: 0 },
    });
    e.playerDamageSource = opts.playerDamageSource;
    if (kind === 'fire') opts = { ...opts, duration: (opts.duration ?? 30) * (this.world.weather?.modifiers.fireDuration ?? 1) };
    if (!isProp)
      e.hazard = {
        kind: kind as HazardKind,
        radius: opts.radius ?? (kind === 'propane' || kind === 'barrel' ? 5 : kind === 'car-alarm' ? 20 : 2),
        fuseAt: 0,
        exploded: false,
        activeUntil:
          kind === 'fire' || kind === 'toxic' || kind === 'tear-gas' || kind === 'live-wire'
            ? this.world.tick + Math.ceil((opts.duration ?? 30) * 60)
            : 0,
        leaked: false,
      };
    if (kind === 'fire' && opts.spread) {
      e.hazard!.spread = opts.spread;
      e.hazard!.spreadAt = this.world.tick + Math.ceil((opts.duration ?? 30) * 30);
    }
    if (isProp || kind === 'fuel-trail')
      e.destructible = {
        kind: kind as DestructibleKind | 'fuel-trail',
        flammable: ['fence', 'crate', 'barricade', 'fuel-trail'].includes(kind),
        exposure: 0,
        burnTime: opts.burnTime ?? 6,
        burningUntil: 0,
        broken: false,
      };
    const zone = ['fire', 'toxic', 'tear-gas', 'water', 'live-wire', 'fuel-trail'].includes(kind);
    if (!zone) {
      e.combat = {
        radius: Math.max(opts.halfX ?? 0.5, opts.halfZ ?? 0.15) + 0.1,
        armor: 0,
        shield: false,
        staggerUntil: 0,
        attacking: false,
        damageMultiplier: 1,
        statuses: [],
      };
      this.world.interactables!.block(e.id, {
        ...pos,
        y: 0.7,
        halfX: opts.halfX ?? 0.5,
        halfY: 0.7,
        halfZ: opts.halfZ ?? 0.15,
        entityId: e.id,
      });
    }
    this.world.spatial.set(e.id, pos.x, pos.z);
    if (kind === 'fire' && opts.playerDamageSource) this.igniteFlammables(pos, e.hazard!.radius);
    return e.id;
  }
  /** Ignite nearby ground and vegetation where an existing fire touches them. */
  igniteFlammables(position: Vec2, radius: number): void {
    this.fieldFire?.ignite(position, this.world.tick, radius);
    this.vegetationFire?.ignite(position, this.world.tick, radius + 1);
  }
  /** Deposit fuel at a clipped weapon impact, sharing the existing fire cap, damage and expiry path. */
  ignitePatch(position: Vec2, radius: number, duration: number): number | null {
    this.fieldFire?.ignite(position, this.world.tick, radius);
    this.vegetationFire?.ignite(position, this.world.tick, radius + 1);
    // Fuel may ignite adjacent vegetation, but the persistent ground patch must
    // not cover an authored road or paved surface.
    for (const district of this.fireLayouts) {
      const x = position.x - district.origin[0],
        z = position.z - district.origin[1];
      const footprint = {
        min: [x - radius, 0, z - radius] as [number, number, number],
        max: [x + radius, 0, z + radius] as [number, number, number],
      };
      if (
        overlapsRoad(district.layout, footprint) ||
        overlapsPaving(district.layout, footprint) ||
        overlapsBuilding(district.layout, footprint)
      )
        return null;
    }
    const until = this.world.tick + Math.ceil(duration * 60 * (this.world.weather?.modifiers.fireDuration ?? 1));
    let fires = 0,
      reusable: EntitySnapshot | undefined;
    for (const e of this.world.entities.iterate()) {
      const h = e.hazard;
      if (h?.kind !== 'fire') continue;
      if (h.activeUntil <= this.world.tick) {
        if (h.fuelPatch) reusable ??= e;
        continue;
      }
      fires++;
      if (Math.hypot(e.transform.x - position.x, e.transform.z - position.z) <= Math.max(radius, h.radius) * 0.7) {
        h.activeUntil = Math.max(h.activeUntil, until);
        e.playerDamageSource = true;
        return e.id;
      }
    }
    if (fires >= Explosions.maxFires) return null;
    const e = reusable ?? this.world.entities.get(this.spawn('fire', position, { radius, duration }))!;
    e.playerDamageSource = true;
    e.hazard!.fuelPatch = true;
    e.hazard!.radius = radius;
    e.hazard!.activeUntil = until;
    e.transform.x = position.x;
    e.transform.z = position.z;
    this.world.spatial.set(e.id, position.x, position.z);
    return e.id;
  }
  /** Damage entry point for non-weapon triggers; weapons use Damage.apply and the same hit event. */
  hit(id: number, amount: number, type: DamageEvent['type']): number {
    if (!Number.isFinite(amount) || amount < 0) throw new RangeError('Invalid hazard damage');
    return this.damage.apply({
      attackId: 0,
      actionId: 'hazard.trigger',
      sourceId: 1,
      targetId: id,
      origin: this.world.entities.get(1)!.transform,
      direction: { x: 0, z: 0 },
      base: amount,
      multiplier: 1,
      type,
      knockback: 0,
      stagger: 0,
    });
  }
  private destroy(e: EntitySnapshot): void {
    const h = e.hazard;
    if (h && ['propane', 'barrel'].includes(h.kind)) {
      if (!h.fuseAt && !h.exploded) {
        h.fuseAt = this.world.tick + explosionDef(hazardExplosions[h.kind]).chainDelay;
        this.world.events.emit({ type: 'hazard.armed', tick: this.world.tick, id: e.id, fuseAt: h.fuseAt });
      }
      return;
    }
    if (e.destructible && !e.destructible.broken) {
      e.destructible.broken = true;
      this.world.interactables!.unblock(e.id);
      this.world.spatial.delete(e.id);
      const pieces = e.destructible.kind === 'fuel-trail' ? 0 : this.debris.spawn(e.id, e.transform, this.world.tick);
      this.world.events.emit({ type: 'prop.broken', tick: this.world.tick, id: e.id, pieces });
    }
  }
  /** A shot or kick vents the prop once: radial fire suppression, forward 90-degree stun cone. */
  private extinguish(source: EntitySnapshot): void {
    source.hazard!.exploded = true;
    this.world.interactables!.unblock(source.id);
    this.world.events.emit({ type: 'vfx.effect', tick: this.world.tick, kind: 'smoke', position: { ...source.transform }, radius: 3 });
    const dx = Math.cos(source.transform.yaw),
      dz = -Math.sin(source.transform.yaw);
    for (const e of this.world.entities.iterate()) {
      const x = e.transform.x - source.transform.x,
        z = e.transform.z - source.transform.z,
        distance = Math.hypot(x, z);
      if (distance > 3) continue;
      if (e.hazard?.kind === 'fire') e.hazard.activeUntil = this.world.tick;
      if (e.destructible) {
        e.destructible.burningUntil = 0;
        e.destructible.exposure = 0;
      }
      if (e.faction === 'infected' && (distance < 1e-6 || (x * dx + z * dz) / distance >= Math.SQRT1_2))
        this.world.combat!.status.apply(
          e,
          { kind: 'stunned', duration: 1, maxStacks: 1, dps: 0, slow: 0 },
          source.id,
          'hazard.extinguisher',
        );
    }
    for (const zone of this.world.combat?.effects.zones ?? [])
      if (zone.kind === 'fire' && Math.hypot(zone.x - source.transform.x, zone.z - source.transform.z) <= 3) zone.expires = this.world.tick;
  }
  private nearby(e: EntitySnapshot, radius: number): readonly number[] {
    this.area.x = e.transform.x;
    this.area.z = e.transform.z;
    this.area.r = radius;
    return this.world.spatial.query(this.area, this.neighbors);
  }
  private alarm(e: EntitySnapshot): void {
    e.hazard!.activeUntil = this.world.tick + 600;
    this.world.events.emit({
      type: 'noise',
      tick: this.world.tick,
      sourceId: e.id,
      actionId: 'hazard.car-alarm',
      position: { x: e.transform.x, y: e.transform.y, z: e.transform.z },
      radius: 20,
      loudness: 1,
      kind: 'alarm',
      duration: 10,
    });
    this.lure(e);
  }
  private lure(e: EntitySnapshot): void {
    for (const id of this.nearby(e, 20)) {
      const target = this.world.entities.get(id)!;
      if (target.faction === 'infected' && target.health.current > 0) {
        target.noiseTarget ??= { id: e.id, until: e.hazard!.activeUntil };
        target.noiseTarget.id = e.id;
        target.noiseTarget.until = e.hazard!.activeUntil;
        if (target.hearing) {
          target.hearing.mode = 'lured';
          target.hearing.target.x = e.transform.x;
          target.hearing.target.z = e.transform.z;
          target.hearing.lureUntil = e.hazard!.activeUntil;
        }
      }
    }
  }
  private electrify(e: EntitySnapshot): void {
    for (const id of this.nearby(e, 5)) {
      const h = this.world.entities.get(id)!.hazard;
      if (h && ['water', 'metal-fence'].includes(h.kind)) {
        h.activeUntil = this.world.tick + 300;
        this.world.events.emit({ type: 'hazard.electrified', tick: this.world.tick, id, until: h.activeUntil });
      }
    }
  }
  private explode(e: EntitySnapshot): void {
    // 07 §4: cap chain work to eight blasts per rolling sim second.
    if (this.world.tick - this.blastTicks[this.blastCursor] < 60) return;
    this.blastTicks[this.blastCursor] = this.world.tick;
    this.blastCursor = (this.blastCursor + 1) % 8;
    const h = e.hazard!;
    h.exploded = true;
    this.world.interactables!.unblock(e.id);
    this.world.events.emit({
      type: 'hazard.exploded',
      tick: this.world.tick,
      id: e.id,
      position: { x: e.transform.x, y: 0.7, z: e.transform.z },
      radius: h.radius,
    });
    // E27: the shared blast resolves curve damage (line of sight), chains, barricades, impulses and aftermath fires.
    this.world.explosions!.blast(hazardExplosions[h.kind], e.transform, { sourceId: e.id, radius: h.radius });
  }
  /** Shared spread path for persistent weapon zones and aftermath fires. */
  spreadFire(
    position: Vec2,
    radius: number,
    duration: number,
    generations: number,
    sourceId: number,
    playerDamageSource = false,
  ): number | null {
    let count = 0;
    for (const e of this.world.entities.iterate()) if (e.hazard?.kind === 'fire' && this.world.tick < e.hazard.activeUntil) count++;
    if (count >= Explosions.maxFires) return null;
    const weather = this.world.weather,
      windy = (weather?.modifiers.fireSpread ?? 1) > 1;
    const angle = windy ? Math.atan2(weather!.wind.z, weather!.wind.x) + Math.sin(sourceId * 2.399963) * 0.8 : sourceId * 2.399963;
    const step = radius * 1.4 * (weather?.modifiers.fireSpread ?? 1);
    return this.spawn(
      'fire',
      { x: position.x + Math.cos(angle) * step, z: position.z + Math.sin(angle) * step },
      { radius: radius * 0.85, duration, spread: generations, playerDamageSource },
    );
  }
  snapshot() {
    return {
      blastTicks: [...this.blastTicks],
      blastCursor: this.blastCursor,
      fieldFire: this.fieldFire?.snapshot() ?? null,
      vegetationFire: this.vegetationFire?.snapshot() ?? null,
    };
  }
  update(): void {
    const tick = this.world.tick;
    this.fieldFire?.update(tick);
    this.vegetationFire?.update(tick);
    if (tick % 60 === 0)
      for (const cell of this.fieldFire?.cells ?? [])
        if (cell.state === 'burning')
          this.vegetationFire?.ignite(cell, tick, cell.halfX === undefined ? 5 : Math.max(cell.halfX, cell.halfZ ?? 0));
    if (this.fieldFire && tick % 30 === 0) {
      for (const entity of this.world.entities.iterate()) {
        if (entity.health.current <= 0 || (entity.faction !== 'infected' && entity.kind !== 'player')) continue;
        if (entity.faction === 'infected' && entity.combat?.statuses.some(status => status.kind === 'burning'))
          this.fieldFire.ignite(entity.transform, tick, 0.5);
        if (
          this.fieldFire.cells.some(
            cell =>
              cell.state === 'burning' &&
              Math.abs(cell.x - entity.transform.x) <= (cell.halfX ?? 5) &&
              Math.abs(cell.z - entity.transform.z) <= (cell.halfZ ?? 5),
          )
        )
          this.world.combat?.status.apply(entity, groundBurn, 1, 'hazard.field-fire');
      }
    }
    const actionZones = this.world.combat?.effects.zones;
    let fireReach = 2;
    let fires = 0;
    this.spreading.length = 0;
    for (const e of this.world.entities.iterate())
      if (e.hazard?.kind === 'fire' && tick < e.hazard.activeUntil) {
        fireReach = Math.max(fireReach, e.hazard.radius);
        fires++;
        if (e.hazard.spread && tick === e.hazard.spreadAt) this.spreading.push(e);
      }
    // E27: a fire creeps once to a neighbouring spot at half life (deterministic angle), under the shared fire cap.
    for (const e of this.spreading) {
      if (fires++ >= Explosions.maxFires) break;
      const h = e.hazard!;
      this.spreadFire(e.transform, h.radius, (h.activeUntil - tick) / 60 + 4, h.spread! - 1, e.id, !!e.playerDamageSource);
    }
    for (const e of this.world.entities.iterate()) {
      if (e.noiseTarget && tick >= e.noiseTarget.until) delete e.noiseTarget;
      const h = e.hazard,
        d = e.destructible;
      if (h?.kind === 'tear-gas' && tick < h.activeUntil)
        for (const id of this.nearby(e, h.radius)) {
          const target = this.world.entities.get(id)!;
          if (target.kind === 'player' || target.faction === 'infected')
            this.world.combat!.status.apply(
              target,
              { kind: 'slowed', duration: 2 / 60, maxStacks: 1, dps: 0, slow: target.kind === 'player' ? 0.15 : 0.3 },
              e.id,
              'hazard.tear-gas',
            );
        }
      if (h?.fuseAt && tick >= h.fuseAt && !h.exploded) this.explode(e);
      if (h?.kind === 'car-alarm' && tick < h.activeUntil) this.lure(e);
      if (d?.flammable && !d.broken) {
        if (d.burningUntil && tick >= d.burningUntil) {
          e.health.current = 0;
          this.destroy(e);
        } else if (!d.burningUntil) {
          let exposed = false;
          if (actionZones)
            for (const zone of actionZones) {
              if (
                zone.kind === 'fire' &&
                tick < zone.expires &&
                (zone.x - e.transform.x) ** 2 + (zone.z - e.transform.z) ** 2 <= zone.radius ** 2
              ) {
                exposed = true;
                break;
              }
            }
          for (const id of this.nearby(e, fireReach)) {
            const source = this.world.entities.get(id)!;
            const distance = (source.transform.x - e.transform.x) ** 2 + (source.transform.z - e.transform.z) ** 2;
            if (
              source.id !== e.id &&
              ((source.hazard?.kind === 'fire' && tick < source.hazard.activeUntil && distance <= source.hazard.radius ** 2) ||
                (source.destructible && !source.destructible.broken && source.destructible.burningUntil > tick && distance <= 4))
            ) {
              exposed = true;
              break;
            }
          }
          d.exposure = exposed ? d.exposure + 1 : 0;
          if (d.exposure >= 120) {
            d.burningUntil = tick + Math.ceil(d.burnTime * 60);
            this.world.events.emit({ type: 'prop.ignited', tick, id: e.id, until: d.burningUntil });
          }
        }
      }
      const burns = d && !d.broken && d.burningUntil > tick;
      const harms = h && tick < h.activeUntil && harmfulKinds.includes(h.kind);
      const fire = !!burns || (h?.kind === 'fire' && !!harms);
      if ((burns || harms) && (tick % 60 === 0 || fire)) {
        for (const id of this.nearby(e, h?.radius ?? 1)) {
          const target = this.world.entities.get(id)!;
          if (
            target.faction === 'environment' ||
            target.health.current <= 0 ||
            (h?.kind === 'toxic' && target.archetype === 'infected.hazmat')
          )
            continue;
          const weaponFire = !!e.playerDamageSource && (!!burns || h?.kind === 'fire');
          // Ambient authored fire retains its legacy direct damage pulse. The 35 DPS
          // status belongs to combat-created flames and burning props; stacking it
          // onto every scenery fire made L5's background streets lethal.
          if ((target.kind === 'player' && fire) || (target.faction === 'infected' && weaponFire))
            this.world.combat?.status.apply(target, groundBurn, e.id, 'hazard.fire');
          if (tick % 60 !== 0) continue;
          this.damage.apply({
            attackId: 0,
            actionId: `hazard.${h?.kind ?? 'fire'}`,
            sourceId: e.id,
            targetId: id,
            origin: e.transform,
            direction: { x: 0, z: 0 },
            base: 10,
            multiplier: 1,
            type: 'status',
            fire: weaponFire,
            permanent: weaponFire,
            knockback: 0,
            stagger: 0,
          });
        }
      }
    }
    this.debris.update(tick);
  }
}
