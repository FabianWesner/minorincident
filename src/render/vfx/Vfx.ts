import { charred } from '../characters/combat/Burning';
import { impactProfile } from '../../presentation/impactProfile';
import { CombatMotion } from '../characters/combat/CombatMotion';
import { type BufferGeometry } from 'three/webgpu';
import { Rng } from '../../core/Rng';
import { airBursts, explosionDefs } from '../../data/explosions';
import { silentHitSources } from '../../data/actions/catalog';
import type { EffectKind, GameEvent } from '../../sim/world/types';
import type { SimWorld } from '../../sim/root/SimWorld';
import { groundShape, particleShape } from './FxPool';
import { dudPuff, propImpact } from './effects/dudPuff';
import { GibPool } from './GibPool';
import { Blasts } from './Blasts';
import { actions, VfxSettings, VfxTargets, eventTypes, limbs, effectColors } from './effects/shared';
import { VfxState } from './effects/VfxState';
import type { VfxServices } from './effects/VfxServices';
import { VfxBallistics } from './effects/VfxBallistics';
import { VfxTelegraphs } from './effects/VfxTelegraphs';
import { VfxEnvironment } from './effects/VfxEnvironment';
import { VfxGore } from './effects/VfxGore';
export class Vfx extends VfxState {
  readonly motion: CombatMotion;
  private readonly services: VfxServices;
  constructor(world: SimWorld, targets: VfxTargets, geometries?: { limb: BufferGeometry; head: BufferGeometry }) {
    super(world, targets, geometries);
    this.motion = new CombatMotion(world);
    const services = (this.services = {} as VfxServices);
    services.ballistics = new VfxBallistics(this, services);
    services.telegraphs = new VfxTelegraphs(this, services);
    services.environment = new VfxEnvironment(this, services);
    services.gore = new VfxGore(this, services);
    services.receive = (...args) => this.receive(...args);
    services.effect = (...args) => this.effect(...args);
    if (this.featherVeil) {
      this.featherVeil.dataset.testid = 'flamingo-feathers';
      this.featherVeil.setAttribute('aria-hidden', 'true');
      this.featherVeil.style.cssText =
        'position:fixed;inset:8% 0 18%;pointer-events:none;z-index:2;opacity:0;background:repeating-conic-gradient(from 15deg at 0% 50%,#ef9fc1 0deg 8deg,transparent 8deg 25deg);mask-image:radial-gradient(ellipse at center,transparent 0 38%,black 78%);';
      document.querySelector('#game')?.append(this.featherVeil);
    }
    if (this.screamBearing) {
      this.screamBearing.dataset.testid = 'screamer-bearing';
      this.screamBearing.setAttribute('aria-hidden', 'true');
      this.screamBearing.textContent = '▲';
      this.screamBearing.style.cssText =
        'position:fixed;display:none;z-index:5;pointer-events:none;color:#ef92ff;font:700 30px/1 system-ui;text-shadow:0 0 5px #361040,0 0 12px #a526d4;transform:translate(-50%,-50%);';
      document.querySelector('#game')?.append(this.screamBearing);
    }
    this.rng = new Rng(world.seed, 'vfx');
    this.goreRng = new Rng(world.seed, 'dismemberment');
    this.gibs = new GibPool(geometries);
    this.blasts = new Blasts(world, {
      camera: targets.camera,
      particles: this.particles,
      shake: s => targets.shake(s),
      roll: s => targets.roll?.(s),
      focus: () => targets.focus?.() ?? world.entities.get(1)?.transform ?? { x: 0, z: 0 },
      light: (...args) => targets.light?.(...args) ?? null,
      field: targets.field,
      ambient: targets.ambient,
      sunDirection: targets.sunDirection,
    });
    this.add(
      this.blasts,
      this.motion.wounds.mesh,
      this.gibs.heads,
      this.particles.mesh,
      this.decals.mesh,
      this.surfaceSplats.mesh,
      this.telegraphs.mesh,
      this.waves.mesh,
      this.gibs.mesh,
    );
    for (const type of eventTypes) this.stops.push(world.events.on(type, this.receive));
  }
  /** Exercise visible pooled geometry during loading; restore empty slots without sim events. */
  prewarm(x: number, z: number): () => void {
    const visible = this.visible;
    this.visible = true; // Compile critical warnings even with optional VFX off.
    for (const pool of this.pools) pool.spawn(this.time, 1, x, pool.mode === 'particle' ? 1 : 0.03, z, 0, 0, 0, 2, 0, 0xffffff);
    this.motion.wounds.mesh.count = 1;
    this.blasts.prewarm(x, z);
    return () => {
      this.motion.wounds.mesh.count = 0;
      this.resetPools();
      this.visible = visible;
    };
  }
  set(patch: VfxSettings): void {
    if (patch.gore !== undefined && !['Full', 'Reduced', 'Off'].includes(patch.gore)) throw new RangeError('Invalid gore setting');
    if (patch.quality !== undefined && !['high', 'low'].includes(patch.quality)) throw new RangeError('Invalid VFX quality');
    if (patch.colorblind !== undefined) {
      this.colorblind = patch.colorblind;
      for (const tell of this.tells.values())
        this.telegraphs.recolor(
          tell.slot,
          this.colorblind || tell.color === undefined ? this.services.telegraphs.telegraphColor(tell.kind) : tell.color,
        );
    }
    if (patch.vfx !== undefined) this.enabled = patch.vfx;
    if (patch.flashReduction !== undefined) {
      this.flashReduction = patch.flashReduction;
      this.particles.emission.value = patch.flashReduction ? 0.35 : 1;
    }
    this.telegraphs.pulse.value = this.flashReduction ? 0 : 1;
    this.blasts.set(patch);
    if (patch.quality !== undefined && patch.quality !== this.quality) {
      this.quality = patch.quality;
      this.gibs.setQuality(this.quality);
      this.particles.reset(this.time);
      this.particles.budget = this.quality === 'low' ? 512 : 2048;
      this.particles.mesh.count = this.particles.budget;
    }
    if (patch.gore !== undefined && patch.gore !== this.gore) {
      this.gore = patch.gore;
      this.particles.reset(this.time);
      this.decals.reset(this.time);
      this.surfaceSplats.reset(this.time);
      for (const landing of this.landings) landing.at = Infinity;
      this.gibs.reset();
      this.targets.clearGore();
      if (this.gore === 'Off') {
        this.coverage = 0;
        this.targets.blood(0);
      }
    }
    this.targets.vehicleBloodEnabled?.(this.enabled && this.gore !== 'Off');
    this.services.telegraphs.prioritizeTelegraphs();
    this.visible = this.enabled || this.tells.size > 0;
    if (!this.enabled) {
      this.hitStop.reset();
      this.targets.clearGore();
      this.targets.blood(0);
      for (let i = 0; i < this.hitCount; i++) this.targets.flash(this.hitIds[i], 0);
      this.resetPools(true);
      for (const landing of this.landings) landing.at = Infinity;
    } else this.targets.blood(this.gore === 'Off' ? 0 : this.coverage);
  }
  private resetPools(preserveTelegraphs = false): void {
    this.flameSource = null;
    this.blasts.reset();
    for (const pool of this.pools) if (!preserveTelegraphs || pool !== this.telegraphs) pool.reset(this.time);
    this.gibs.reset();
    if (!preserveTelegraphs) this.tells.clear();
    this.hitCount = this.hitCursor = 0;
    this.hitStarted.clear();
  }
  private readonly onVehicleDurabilityHit = (event: GameEvent): void => {
    if (!(event.type === 'vehicle.durability-hit')) return;
    if (event.source === 'attack' || event.after >= event.before) return;
    const car = this.world.entities.get(event.sourceId),
      contact = this.world.entities.get(event.targetId);
    if (car && contact && (contact.faction === 'environment' || contact.kind === 'vehicle')) {
      const dx = contact.transform.x - car.transform.x,
        dz = contact.transform.z - car.transform.z,
        distance = Math.max(0.001, Math.hypot(dx, dz));
      const def = this.world.systems.vehicles?.cars.get(event.sourceId)?.physics.def,
        c = Math.cos(car.transform.yaw),
        s = Math.sin(car.transform.yaw);
      const edge = def
        ? Math.min(
            ((def.length / 2 + 0.04) * distance) / Math.max(0.001, Math.abs(dx * c - dz * s)),
            ((def.width / 2 + 0.04) * distance) / Math.max(0.001, Math.abs(dx * s + dz * c)),
          )
        : 1.5;
      // Even the three low-tier streaks clear the overlapping hoods before fading.
      this.services.gore.burst(
        car.transform.x + (dx / distance) * edge,
        car.transform.y + 0.35,
        car.transform.z + (dz / distance) * edge,
        0xffd998,
        12,
        0.06,
        0.45,
        9.81,
        particleShape.spark,
        2.5,
        6,
      );
    }
    return;
  };
  private readonly onCombatHit = (event: GameEvent): void => {
    if (event.type === 'combat.hit' && event.blocked) {
      const p = event.position;
      const c = Math.cos(p.yaw),
        s = Math.sin(p.yaw);
      this.services.gore.burst(
        p.x + c * 0.4 - s * 0.35,
        p.y + 0.3,
        p.z - s * 0.4 - c * 0.35,
        0xffe8a0,
        10,
        0.045,
        0.26,
        2,
        particleShape.spark,
        1.5,
        2,
      );
      return;
    }
    if (event.type === 'combat.hit' && event.shieldGlance) {
      const p = event.position,
        c = Math.cos(p.yaw),
        s = Math.sin(p.yaw),
        x = p.x + c * 0.42 - s * 0.34,
        y = p.y + 0.35,
        z = p.z - s * 0.42 - c * 0.34;
      this.services.gore.burst(
        x,
        y,
        z,
        event.shieldBreak ? 0xfff2a0 : 0xffd86b,
        event.shieldBreak ? 28 : 12,
        0.055,
        event.shieldBreak ? 0.75 : 0.3,
        2.5,
        particleShape.spark,
        2.2,
        event.shieldBreak ? 4.5 : 2.5,
      );
      if (event.shieldBreak)
        this.blasts.flashPool(
          x,
          z,
          1.5,
          0xffed9b,
          this.flashReduction ? 0.35 : 1.2,
          0.16,
          this.world.systems.districts?.supportBelow(x, z, y) ?? 0,
        );
      this.services.gore.pulse(event.targetId);
      return;
    }
    if (!(event.type === 'combat.hit' && event.amount > 0)) return;
    const fire = !!actions[event.actionId]?.stream || actions[event.actionId]?.effect?.kind === 'fire';
    const victim = this.world.entities.get(event.targetId);
    // A fatal contact gets its single burst from combat.kill. Escorts instead go down silently.
    if (!fire && (!victim || victim.health.current > 0 || victim.escort)) this.services.gore.blood(event, false);
    if (event.damageType === 'melee' && event.sourceId === 1)
      this.targets.shake(impactProfile(event).shake * (this.flashReduction ? 0.25 : 1));
    this.services.gore.pulse(event.targetId);
  };
  private readonly onCombatKill = (event: GameEvent): void => {
    if (!(event.type === 'combat.kill')) return;
    // A knocked-down infected bleeds like a hard hit, without the kill pool or lost limbs: it gets up again.
    const down = event.downed !== undefined;
    const body = this.world.entities.get(event.targetId);
    const fire = !!(body?.ashDeath || (body && charred(body)));
    this.kills++;
    if (fire)
      this.services.gore.burst(
        event.position.x,
        event.position.y,
        event.position.z,
        0x57534b,
        14,
        0.08,
        0.8,
        0.5,
        particleShape.smoke,
        1.2,
        0.7,
      );
    else this.services.gore.blood(event, !down);
    const def = actions[event.actionId],
      melee = def?.category === 'melee';
    if (melee && this.gore !== 'Off' && event.sourceId === 1) {
      this.coverage = Math.min(1, this.coverage + 0.025);
      this.targets.blood(this.coverage);
    }
    const explosive =
      (Boolean(def?.splash) && def?.effect?.kind !== 'fire') || def?.view?.dismember === 'explosive' || !!explosionDefs[event.actionId];
    const heavy = def?.view?.dismember === 'blade';
    const shotgun =
      def?.view?.dismember === 'point-blank' &&
      Math.hypot(
        event.position.x - (this.world.entities.get(event.sourceId)?.transform.x ?? 0),
        event.position.z - (this.world.entities.get(event.sourceId)?.transform.z ?? 0),
      ) <= 3;
    const vehicle = event.cause === 'vehicle';
    if (vehicle) {
      const car = this.world.systems.vehicles?.cars.get(event.sourceId);
      if (car) this.updateVehicle(car.entity.id, Math.min(1, (this.vehicles.get(car.entity.id)?.blood ?? 0) + 0.08));
    }
    // Draw on every eligible kill, independent of the gore toggle; never consume the sim RNG.
    const detach = !down && (explosive || shotgun || vehicle || (heavy && this.goreRng.next() < 0.35));
    if (this.gore === 'Full' && detach) {
      this.dismemberedKills++;
      const n = explosive ? limbs : 1,
        first = Math.floor(this.rng.next() * limbs);
      for (let i = 0; i < n; i++) {
        const limb = explosive ? i : first,
          position = this.targets.detach(event.targetId, limb);
        this.detached++;
        this.gibs.spawn(
          this.time,
          position?.x ?? event.position.x,
          position?.y ?? 1,
          position?.z ?? event.position.z,
          this.rng,
          limb === 4,
        );
      }
      if (explosive) for (let i = 0; i < 3; i++) this.gibs.spawn(this.time, event.position.x, 0.7, event.position.z, this.rng);
      this.services.gore.burst(event.position.x, 1, event.position.z, 0xb3121f, 24, 0.18, 1.2);
    }
  };
  private readonly onCombatHitStop = (event: GameEvent): void => {
    if (!(event.type === 'combat.hit-stop')) return;
    this.hitStop.hit(this.time, event.durationMs / 1000);
  };
  private readonly onCombatAttack = (event: GameEvent): void => {
    if (!(event.type === 'combat.attack')) return;
    const def = actions[event.actionId];
    // Bat/axe roundhouse: a quick ground swoosh at the sweep radius under the spinning trail.
    if (event.style === 'roundhouse')
      this.waves.spawn(
        this.time,
        0.32,
        event.position.x,
        0.03,
        event.position.z,
        0,
        0,
        0,
        (def?.roundhouse?.radius ?? 2.2) * 2,
        1,
        0xfff0ba,
        1,
      );
    if (def?.category === 'ranged') {
      if (def.stream) {
        if (!this.enabled) return;
        const muzzle =
          this.targets.muzzle?.(event.sourceId, event.direction) ?? this.services.environment.flameMuzzleFallback(event.position);
        const range = this.services.environment.flameRange(muzzle, event.direction);
        if (!this.flameSource || this.time >= this.flameSource.until) {
          this.particles.spawn(this.time, 0.18, muzzle.x, muzzle.y, muzzle.z, 0, 0, 0, 0.9, particleShape.flash, 0xffd16a);
          for (let i = 0; i < (this.quality === 'high' ? 6 : 3); i++) {
            const side = (this.rng.next() - 0.5) * 2,
              speed = 2 + this.rng.next() * 2;
            this.particles.spawn(
              this.time,
              0.18 + this.rng.next() * 0.12,
              muzzle.x,
              muzzle.y,
              muzzle.z,
              event.direction.x * speed - event.direction.z * side,
              0.5 + this.rng.next(),
              event.direction.z * speed + event.direction.x * side,
              0.08,
              particleShape.spark,
              i % 2 ? 0xff8a2c : 0xffe27a,
              3,
              0.3,
            );
          }
        }
        // Keep the flame attached across discrete attack events; Blasts renders dense, pooled cards along this clipped ray.
        const source = this.flameSourceSlot;
        source.id = event.sourceId;
        source.until = this.time + 1 / def.fireRate + 0.08;
        source.direction.x = event.direction.x;
        source.direction.z = event.direction.z;
        this.flameSource = source;
        this.blasts.flameJetAt(
          muzzle.x,
          muzzle.y,
          muzzle.z,
          event.direction.x,
          event.direction.z,
          range,
          this.flameSource.until,
          event.sourceId,
        );
        // A few hot fragments and soot at the clipped tip add impact texture without making the jet look dotted.
        const tipX = muzzle.x + event.direction.x * range,
          tipZ = muzzle.z + event.direction.z * range;
        for (let i = 0; i < (this.quality === 'high' ? 4 : 2); i++) {
          this.particles.spawn(
            this.time,
            0.28,
            tipX,
            muzzle.y + 0.35,
            tipZ,
            (this.rng.next() - 0.5) * 1.4,
            0.8,
            (this.rng.next() - 0.5) * 1.4,
            0.12,
            particleShape.spark,
            i % 2 ? 0xff6a24 : 0xffd66c,
          );
        }
        this.particles.spawn(
          this.time,
          0.5,
          tipX,
          muzzle.y + 0.25,
          tipZ,
          event.direction.x * 0.35,
          0.55,
          event.direction.z * 0.35,
          0.2,
          particleShape.smoke,
          0x4a3028,
        );
        return;
      }
      // Rockets show their moving projectile. Keep the launch flash, without
      // an instant horizontal gun tracer continuing past the clicked endpoint.
      this.services.ballistics.gunshot(event.sourceId, event.direction, def.rocket ? 0 : def.range, event.position, undefined, undefined, def.id);
      if (event.sourceId === 1 && def.recoilShake) this.targets.shake(this.flashReduction ? def.recoilShake / 4 : def.recoilShake);
    }
  };
  private readonly onAllyAttack = (event: GameEvent): void => {
    if (!(event.type === 'ally.attack' && event.from && event.to)) return;
    const dx = event.to.x - event.from.x,
      dz = event.to.z - event.from.z,
      distance = Math.hypot(dx, dz) || 1;
    this.services.ballistics.gunshot(
      event.sourceId,
      { x: dx / distance, z: dz / distance },
      distance,
      event.from,
      event.targetId,
      event.role === 'tank' || event.role === 'heli' ? undefined : event.hit === false ? 'miss' : 'hit',
      event.weapon === 'shotgun' ? 'weapon.shotgun' : undefined,
    );
  };
  private readonly onCombatExploded = (event: GameEvent): void => {
    if (!(event.type === 'combat.exploded')) return;
    if (event.radius > 0) this.explosionOnce(event.tick, event.position.x, event.position.z, event.radius);
  };
  private readonly onExplosion = (event: GameEvent): void => {
    if (!(event.type === 'explosion')) return;
    const surface = this.surface(event.position.x, event.position.z);
    this.explosionOnce(
      event.tick,
      event.position.x,
      event.position.z,
      event.radius,
      airBursts.has(event.defId) ? event.position.y + 0.7 : surface + 0.7,
    );
    this.blasts.play(event, surface);
    // The data-driven rocket owns its capped screen pulse. Its deduplicated
    // legacy combat.exploded feedback must not add the old 60% white wash.
    if (airBursts.has(event.defId)) this.flashUntil = this.time;
  };
  private readonly onCombatEffect = (event: GameEvent): void => {
    if (!(event.type === 'combat.effect')) return;
    if (event.kind === 'fire' || event.kind === 'smoke') this.effect(event.kind, event.position.x, event.position.z, event.radius);
  };
  private readonly onInfectedSpecial = (event: GameEvent): void => {
    if (!(event.type === 'infected.special')) return;
    // Sim stepping can activate a move before the next render update.
    const tell = this.tells.get(event.attackId);
    if (tell) {
      this.telegraphs.remove(tell.slot);
      this.tells.delete(event.attackId);
    }
  };
  private readonly onTelegraph = (event: GameEvent): void => {
    if (!(event.type === 'telegraph')) return;
    this.services.telegraphs.telegraph(event);
  };
  private readonly onAttackResolved = (event: GameEvent): void => {
    if (!(event.type === 'attack.resolved')) return;
    const tell = this.tells.get(event.attackId);
    if (tell) {
      this.telegraphs.remove(tell.slot);
      this.tells.delete(event.attackId);
    }
  };
  private readonly onHazardExploded = (event: GameEvent): void => {
    if (!(event.type === 'hazard.exploded')) return;
    this.explosionOnce(event.tick, event.position.x, event.position.z, event.radius);
  };
  private readonly onVehicleExploded = (event: GameEvent): void => {
    if (!(event.type === 'vehicle.exploded')) return;
    const car = this.world.systems.vehicles?.cars.get(event.sourceId),
      p = this.world.entities.get(event.sourceId)?.transform,
      def = car?.physics.def;
    const height = car?.entity.vehicle?.scripted && def && p ? p.y - (def.suspension + def.wheelRadius + 0.15) + 0.7 : undefined;
    if (p) this.explosionOnce(event.tick, p.x, p.z, 6, height);
  };
  private readonly onNoise = (event: GameEvent): void => {
    if (!(event.type === 'noise' && event.kind === 'scream')) return;
    this.effect('screamer', event.position.x, event.position.z, event.radius);
  };
  private readonly onHazardElectrified = (event: GameEvent): void => {
    if (!(event.type === 'hazard.electrified' || event.type === 'prop.ignited')) return;
    const p = this.world.entities.get(event.id)?.transform;
    if (p) this.effect(event.type === 'hazard.electrified' ? 'electric' : 'fire', p.x, p.z, 1);
  };
  private readonly onOutbreakInfection = (event: GameEvent): void => {
    if (!(event.type === 'outbreak.infection' && (event.phase === 'eyes' || event.phase === 'rise'))) return;
    const p = this.world.entities.get(event.entityId)?.transform,
      rise = event.phase === 'rise';
    if (p) this.services.gore.sickPuff(p.x, p.z, rise ? 18 : 10, rise ? 0.2 : 0.14, rise ? 0.7 : 0.3);
  };
  private readonly onPickupCollected = (event: GameEvent): void => {
    if (!(event.type === 'pickup.collected')) return;
    const e = this.world.entities.get('id' in event ? event.id : event.sourceId);
    if (e) this.effect('pickup', e.transform.x, e.transform.z, 1);
  };
  private readonly onMegaMoveImpact = (event: GameEvent): void => {
    if (event.type !== 'mega.move-impact') return;
    const source = this.world.entities.get(event.sourceId);
    if (source?.infected?.specialAttack?.move !== 'alpha.pounce') return;
    const { x, z } = event.position,
      ground = this.world.systems.districts?.groundHeight(x, z) ?? 0,
      low = this.quality === 'low';
    this.waves.spawn(this.time, 0.48, x, ground + 0.045, z, 0, 0, 0, 8, groundShape.pressure, 0xc4a67b, 0.72);
    this.decals.spawn(this.time, 1.35, x, ground + 0.022, z, this.rng.next() * Math.PI, 0, 0, 3.2, groundShape.cracks, 0x28231e);
    const dustCount = low ? 16 : 32;
    for (let i = 0; i < dustCount; i++) {
      const angle = (i / dustCount) * Math.PI * 2 + this.rng.next() * 0.12;
      const speed = 2.6 + this.rng.next() * 1.5;
      this.particles.spawn(
        this.time,
        0.85 + this.rng.next() * 0.15,
        x,
        ground + 0.7,
        z,
        Math.cos(angle) * speed,
        0.2 + this.rng.next() * 0.3,
        Math.sin(angle) * speed,
        1.5 + this.rng.next() * 0.6,
        particleShape.smoke,
        0xb4a28a,
        -0.18,
      );
    }
    this.services.gore.burst(x, ground + 0.1, z, 0x62584d, low ? 5 : 12, 0.11, 0.62, 5, particleShape.spark, 1.5, 0.8);
    if (
      Math.hypot(
        (this.targets.focus?.() ?? this.world.entities.get(1)?.transform ?? { x, z }).x - x,
        (this.targets.focus?.() ?? this.world.entities.get(1)?.transform ?? { x, z }).z - z,
      ) < 24
    )
      this.targets.shake(this.flashReduction ? 0.035 : 0.12);
  };
  private readonly onVfxEffect = (event: GameEvent): void => {
    if (!(event.type === 'vfx.effect')) return;
    this.effect(event.kind, event.position.x, event.position.z, event.radius, event.position.y);
  };
  private readonly eventHandlers: Partial<Record<GameEvent['type'], (event: GameEvent) => void>> = {
    'vehicle.durability-hit': this.onVehicleDurabilityHit,
    'combat.hit': this.onCombatHit,
    'combat.kill': this.onCombatKill,
    'combat.hit-stop': this.onCombatHitStop,
    'combat.attack': this.onCombatAttack,
    'ally.attack': this.onAllyAttack,
    'combat.exploded': this.onCombatExploded,
    'combat.dud': (e: GameEvent) => void (e.type === 'combat.dud' && this.enabled && dudPuff(this.particles, this.rng, this.time, e.position)),
    explosion: this.onExplosion,
    'combat.effect': this.onCombatEffect,
    'infected.special': this.onInfectedSpecial,
    telegraph: this.onTelegraph,
    'attack.resolved': this.onAttackResolved,
    'hazard.exploded': this.onHazardExploded,
    'vehicle.exploded': this.onVehicleExploded,
    noise: this.onNoise,
    'hazard.electrified': this.onHazardElectrified,
    'prop.ignited': this.onHazardElectrified,
    'outbreak.infection': this.onOutbreakInfection,
    'pickup.collected': this.onPickupCollected,
    'vfx.effect': this.onVfxEffect,
    'prop.impact': e => e.type === 'prop.impact' && propImpact(this, this.services.gore, e),
    'mega.move-impact': this.onMegaMoveImpact,
  };
  readonly receive = (event: GameEvent): void => {
    this.motion.receive(event);
    if (event.type === 'vehicle.infected-hit' && event.runOver) this.targets.shake(this.flashReduction ? 0.012 : 0.035);
    if (event.type === 'vehicle.feedback') {
      let vehicle = this.vehicles.get(event.id);
      if (!vehicle) {
        vehicle = { ...event, position: { ...event.position } };
        this.vehicles.set(event.id, vehicle);
      } else {
        vehicle.healthFraction = event.healthFraction;
        vehicle.blood = event.blood;
        vehicle.position.x = event.position.x;
        vehicle.position.z = event.position.z;
        vehicle.yaw = event.yaw;
      }
      this.targets.vehicle?.(vehicle, this.enabled && this.gore !== 'Off');
    }
    if (event.type === 'explosion.slowmo') {
      this.blasts.slowmo(event);
      return;
    }
    // Combat warnings remain visible when optional effects are disabled.
    if (!this.enabled && event.type !== 'telegraph' && event.type !== 'infected.special' && event.type !== 'attack.resolved') {
      if (event.type === 'combat.attack' && actions[event.actionId]?.category === 'ranged')
        this.services.ballistics.gunshot(
          event.sourceId,
          event.direction,
          actions[event.actionId].rocket ? 0 : actions[event.actionId].range,
          event.position,
        );
      else if (event.type === 'ally.attack' && event.from && event.to) {
        const dx = event.to.x - event.from.x,
          dz = event.to.z - event.from.z,
          distance = Math.hypot(dx, dz) || 1;
        this.services.ballistics.gunshot(event.sourceId, { x: dx / distance, z: dz / distance }, distance, event.from, event.targetId);
      }
      return;
    }
    if ((event.type === 'combat.hit' || event.type === 'combat.kill') && silentHitSources.has(event.actionId)) return;
    if (event.type === 'combat.hit' || event.type === 'combat.kill') {
      const target = this.world.entities.get(event.targetId);
      if (target?.faction === 'environment' || target?.vehicle) return;
    }
    this.eventHandlers[event.type]?.(event);
  };
  private updateVehicle(id: number, blood = this.vehicles.get(id)?.blood ?? 0): void {
    const e = this.world.entities.get(id);
    if (!e?.vehicle) return;
    this.receive({
      tick: this.world.tick,
      type: 'vehicle.feedback',
      id,
      position: { x: e.transform.x, z: e.transform.z },
      yaw: e.transform.yaw,
      healthFraction: e.health.current / e.health.max,
      blood,
    });
  }
  /** One E15 base burst per blast: legacy hazard/combat/vehicle events and the E27 explosion event arrive together. */
  /** Drawn ground under a blast. Ground blasts carry no height, and raised streets (L7 Northgate 3.9 m) buried them at y = 0. */
  private surface(x: number, z: number): number {
    return this.world.systems.districts?.groundHeight(x, z) ?? 0;
  }
  private explosionOnce(tick: number, x: number, z: number, radius: number, height = this.surface(x, z) + 0.7): void {
    const last = this.e15Blast;
    if (last.tick === tick && Math.hypot(last.x - x, last.z - z) < 0.75) return;
    last.tick = tick;
    last.x = x;
    last.z = z;
    this.effect('explosion', x, z, radius, height);
  }
  /** Radius is in metres. Shockwave max diameter is exactly 2 × splash radius. */
  effect(kind: EffectKind, x: number, z: number, radius = 2, height = 0.7): void {
    if (!this.enabled) return;
    if (kind === 'explosion') {
      const ground = height - 0.7;
      // The white-out belongs to a blast near the player (as in Blasts.play): a distant fuel chain or tank round flashed the whole
      // screen white for 0.1 s at any distance (gate 10-13: the line break washed out the walk on Kessler Lane, 60 m away).
      const focus = this.targets.focus?.() ?? this.world.entities.get(1)?.transform,
        near = focus ? Math.max(0, Math.min(1, 1.4 - Math.hypot(focus.x - x, focus.z - z) / 18)) : 1;
      this.lastExplosionRadius = radius;
      if (near > 0) {
        this.flashUntil = this.time + 0.1;
        this.flashNear = near;
      }
      // A point-blank ring (the courier inside it) is dimmed so the wide white ellipse does not swallow her.
      const ring = 1 - 0.55 * Blasts.pointBlank(focus, x, z),
        shade = (hex: number) => ((((hex >> 16) & 255) * ring) << 16) | ((((hex >> 8) & 255) * ring) << 8) | ((hex & 255) * ring);
      this.waves.spawn(this.time, 0.8, x, ground + 0.035, z, 0, 0, 0, radius * 2, groundShape.pressure, shade(0xffe19a), 1);
      // Shock front: a thin bright pressure ring racing ahead of the dust ring in the first quarter second.
      this.waves.spawn(this.time, 0.24, x, ground + 0.04, z, 0, 0, 0, radius * 2, groundShape.pressure, shade(0xfff6e2), 1);
      // Hot core lobes and soot (E27 fireball shader); the old 64 flat orange discs merged into one blob.
      this.blasts.core(x, ground, z, radius);
      this.services.gore.burst(x, ground + 1, z, 0xffa040, 24, 0.06, 0.6, 6, particleShape.spark, 2.2, 3);
      // Round 3: sooty grey-brown instead of the pale lavender that washed out the first seconds of the column.
      this.services.gore.burst(x, ground + 0.8, z, 0x3a3234, 32, radius * 0.4, 2, -0.5, particleShape.smoke);
      this.services.gore.burst(x, ground + 0.3, z, 0xb09b85, 16, 0.13, 1.6);
      if (this.gore !== 'Off') this.decals.spawn(this.time, 120, x, ground + 0.012, z, 0, 0, 0, radius, 0, 0x37323c);
      this.targets.shake(this.flashReduction ? 0.08 : Math.min(0.35, radius * 0.05));
    } else if (kind === 'screamer') {
      // Put a brief, local warning above the crowd where it reads as a source cue.
      // Both rings use the existing fixed wave pool; the distant ring remains a
      // faint ground mark for the scream's actual hearing radius.
      const ground = this.world.systems.districts?.groundHeight(x, z) ?? 0;
      this.screamAt.x = x;
      this.screamAt.z = z;
      this.screamUntil = this.time + 1.1;
      const first = this.waves.spawn(this.time, 0.8, x, ground + 2, z, 0, 0, 0, 2.8, 8, 0xd66bff, 1);
      this.waves.opacity(first, 0.92);
      const second = this.waves.spawn(this.time, 0.9, x, ground + 2.25, z, 0, 0, 0, 4.8, 8, 0xb94cff, 1);
      this.waves.opacity(second, 0.82);
      const slot = this.waves.spawn(this.time, 1, x, 0.03, z, 0, 0, 0, radius * 2, 8, 0xef92ff, 1);
      this.waves.opacity(slot, 0.25);
    } else if (kind === 'smoke-column') {
      const ground = this.world.systems.districts?.groundHeight(x, z) ?? 0;
      // Seed the whole plume at once so it remains legible when fixed-step
      // simulation advances several ticks between presented frames.
      for (let i = 0; i < 8; i++)
        this.services.gore.burst(x, ground + 1.5 + i * 0.55, z, 0x665f73, 4, 1.05 + i * 0.08, 4, -0.3, particleShape.smoke, 0.15, 0.25);
    } else if (kind === 'electric') {
      this.services.gore.burst(x, height, z, 0x94ecff, 12, 0.07, 0.25, 0, particleShape.spark);
      for (let i = 0; i < 16; i++)
        this.particles.spawn(
          this.time,
          0.25,
          x + i * 0.08,
          height + Math.sin(i * 0.7) * 0.15,
          z + (i % 2 ? 0.08 : -0.08),
          0,
          0,
          0,
          0.14,
          0,
          0x94ecff,
        );
    } else {
      const smoke = kind.includes('smoke') || kind === 'toxic',
        sparkle = kind === 'objective' || kind === 'pickup',
        fire = kind.includes('fire');
      const ground = this.world.systems.districts?.groundHeight(x, z) ?? 0;
      // Fire tongues are the Blasts flame cards. Their old large orange dots become small rising ember trails.
      this.services.gore.burst(
        x,
        ground + (kind === 'ash' ? 3 : smoke ? 1.7 : 0.5),
        z,
        effectColors[kind],
        sparkle ? 8 : fire ? 8 : 24,
        sparkle || kind === 'ash' ? 0.1 : fire ? 0.045 : radius * 0.6,
        smoke ? 4 : 1.2,
        smoke || fire ? -1 : sparkle ? 0 : 0.5,
        smoke ? particleShape.smoke : fire ? particleShape.spark : 0,
      );
    }
  }
  advance(seconds: number): void {
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > 1) throw new RangeError('Render step must be 0..1 seconds');
    this.time += seconds;
    if (this.enabled && Math.floor(this.time * 4) !== Math.floor((this.time - seconds) * 4)) this.services.environment.ashPuffs();
    this.updateSpecialState();
    for (const landing of this.landings)
      if (landing.at <= this.time) {
        if (this.enabled && this.gore !== 'Off')
          this.decals.spawn(
            this.time,
            12,
            landing.x,
            landing.y + 0.019,
            landing.z,
            0,
            0,
            0,
            landing.size,
            this.colorblind ? 0 : 5,
            landing.color,
          );
        landing.at = Infinity;
      }
    this.services.telegraphs.prioritizeTelegraphs();
    this.visible = this.enabled || this.tells.size > 0;
    for (const id of this.world.systems.vehicles?.cars.keys() ?? []) this.updateVehicle(id);
    if (this.enabled) this.services.environment.waterStreams(seconds);
    for (const pool of this.pools) pool.advance(this.time);
    if (this.enabled) this.blasts.advance(this.time, seconds);
    this.gibs.advance(this.time, seconds);
    this.services.gore.decayHitFlashes();
    if (Math.floor(this.time * 4) !== Math.floor((this.time - seconds) * 4) && this.enabled) {
      this.services.environment.vehicleDamageBursts();
      for (const e of this.world.entities.iterate()) {
        const h = e.hazard;
        if (
          h &&
          this.world.tick < h.activeUntil &&
          ['fire', 'toxic', 'live-wire'].includes(h.kind) &&
          this.blasts.sourceVisible(e.transform.x, e.transform.z, h.radius + 5)
        )
          this.effect(h.kind === 'live-wire' ? 'electric' : (h.kind as 'fire' | 'toxic'), e.transform.x, e.transform.z, h.radius);
      }
      // Smoke-grenade clouds are E27 puff volumes (Blasts); fire zones keep the E15 ember bursts.
      for (const zone of this.world.systems.combat?.effects.zones ?? [])
        if (zone.kind === 'fire') this.effect(zone.kind, zone.x, zone.z, zone.radius);
    }
    // Wounded-infected droplets are based on visual time, never extra sim events or damage.
    if (Math.floor(this.time * 2) !== Math.floor((this.time - seconds) * 2) && this.enabled && this.gore !== 'Off') {
      let emitted = 0;
      for (const e of this.world.entities.iterate())
        if (e.faction === 'infected' && e.health.current > 0 && e.health.current < e.health.max * 0.5 && emitted++ < 32)
          this.decals.spawn(
            this.time,
            120,
            e.transform.x,
            (this.world.systems.districts?.supportBelow(e.transform.x, e.transform.z, e.transform.y - 0.7) ?? 0) + 0.016,
            e.transform.z,
            0,
            0,
            0,
            0.25,
            this.colorblind ? 0 : 7,
            this.colorblind ? 0xffba48 : 0xb3121f,
          );
    }
  }
  snapshot() {
    return {
      obstruction: { ...this.obstruction },
      shots: this.shots,
      enabled: this.enabled,
      colorblind: this.colorblind,
      gore: this.gore,
      motionMs: this.motion.cpuMs,
      quality: this.quality,
      flashReduction: this.flashReduction,
      time: this.time,
      lastSpray: this.lastSpray,
      surfaceSplats: this.surfaceSplats.count,
      pendingSplats: this.landings.filter(l => l.at < Infinity).length,
      particles: this.particles.count,
      particleCap: this.particles.budget,
      decals: this.decals.count,
      decalCap: this.decals.cap,
      gibs: this.gibs.count,
      gibCap: this.gibs.budget,
      telegraphs: [...this.tells].map(([attackId, tell]) => ({ attackId, ...tell })),
      hitStop: {
        active: this.hitStop.active(this.time),
        until: this.hitStop.until,
        started: this.hitStop.started,
        suppressed: this.hitStop.suppressed,
      },
      flash: this.flash,
      blasts: this.blasts.snapshot(),
      coverage: this.coverage,
      detached: this.detached,
      dismemberedKills: this.dismemberedKills,
      kills: this.kills,
      explosionRadius: this.lastExplosionRadius,
    };
  }
  dispose(): void {
    this.motion.dispose();
    this.screamBearing?.remove();
    this.featherVeil?.remove();
    for (const stop of this.stops) stop();
    this.stops.length = 0;
    for (const pool of this.pools) pool.dispose();
    this.gibs.dispose();
    this.blasts.dispose();
    this.clear();
  }
  updateSpecialState(): void {
    this.services.telegraphs.updateSpecialState();
    for (const listener of this.specialStateListeners) listener();
  }
  cancelTelegraphsFrom(sourceId: number): void { this.services.telegraphs.cancelFrom(sourceId); }
  refreshFlameJet(): void {
    return this.services.environment.refreshFlameJet();
  }
}
