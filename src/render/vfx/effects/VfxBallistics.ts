import { converge } from '../../game/sightLine';
import { actions } from './shared';
/** Gunshot muzzle flashes, tracer rounds, bullet impacts and muzzle lights. */
import type { EntitySnapshot } from '../../../sim/world/types';
import { particleShape, tracerLaunchS } from '../FxPool';
import type { VfxState } from './VfxState';
import type { VfxServices } from './VfxServices';
// Cap the angular size of an effect close to the camera. Distant shots keep the
// authored world size, including in the elevated follow view.
const fullFlashDistanceM = 5;
export class VfxBallistics {
  constructor(
    private readonly state: VfxState,
    private readonly services: VfxServices,
  ) {}

  gunshot(
    sourceId: number,
    direction: { x: number; y?: number; z: number },
    range: number,
    fallback: { x: number; z: number },
    targetId?: number,
    dust?: 'hit' | 'miss',
    casing?: string,
  ): void {
    const source = this.state.world.entities.get(sourceId),
      target = targetId === undefined ? undefined : this.state.world.entities.get(targetId);
    // An exposed passenger uses carried guns from the hatch. Roof and
    // emplacement weapons already supply their own articulated muzzle.
    const hatch = source?.passengerOf !== undefined && !source.hidden && !this.state.world.systems.vehicleGun?.manned();
    if (sourceId === 1 && (source?.riding || hatch) && this.state.targets.riderShot) {
      this.state.targets.riderShot(direction, muzzle => this.fireFrom(muzzle, sourceId, source, direction, range, target, dust, casing));
      return;
    }
    let muzzle = this.state.targets.muzzle?.(sourceId, {
      ...direction,
      y: target && source ? (target.transform.y - source.transform.y) / range : (direction.y ?? 0),
    }) ?? { x: fallback.x, y: (source?.transform.y ?? 0.7) + 0.45, z: fallback.z };
    // A drawn pose that went non-finite (a NaN clip) must not reach the hit query (one RangeError per shot);
    // fall back to the sim origin and say so once.
    if (!Number.isFinite(muzzle.x + muzzle.y + muzzle.z)) {
      if (!this.state.warnedMuzzle) {
        this.state.warnedMuzzle = true;
        console.warn(`[Vfx] non-finite muzzle for entity ${sourceId}; using the sim origin`);
      }
      muzzle = { x: fallback.x, y: (source?.transform.y ?? 0.7) + 0.45, z: fallback.z };
    }
    this.fireFrom(muzzle, sourceId, source, direction, range, target, dust, casing);
  }
  private fireFrom(
    muzzle: { x: number; y: number; z: number },
    sourceId: number,
    source: EntitySnapshot | undefined,
    direction: { x: number; y?: number; z: number },
    range: number,
    target?: EntitySnapshot,
    dust?: 'hit' | 'miss',
    casing?: string,
  ) {
    if (![muzzle.x, muzzle.y, muzzle.z, direction.x, direction.z, range].every(Number.isFinite)) return;
    // Descend from the actual rifle tip to the victim's torso, using the same 3D cover slabs as damage.
    if (target) {
      const dx = target.transform.x - muzzle.x,
        dz = target.transform.z - muzzle.z;
      range = Math.hypot(dx, dz) || 1;
      direction = { x: dx / range, z: dz / range };
    }
    const query = this.state.world.systems.combat?.query;
    if (query && sourceId === 1 && !target && casing && range > 0) {
      const aim = this.state.sightLine.shot(this.state.targets.sight?.(), casing, this.state.world.tick, direction, source?.transform);
      if (aim) {
        const { origin, direction: forward } = aim;
        let reach = query.clearDistance(origin, forward, range);
        const body = query.ray(sourceId, origin, forward, reach);
        if (body) {
          const { x, z } = body.transform;
          reach = Math.min(reach, (x - origin.x) * forward.x + (z - origin.z) * forward.z);
        }
        const path = converge(muzzle, origin, forward, reach);
        if (path) direction = path.direction;
      }
    }
    const slope = target ? (target.transform.y + 0.45 - muzzle.y) / range : (direction.y ?? 0);
    const ray = { ...direction, y: slope };
    if (!this.state.enabled) return; // The firing pose is independent of the user's particle preference.
    let distance = this.state.world.systems.combat?.query.clearDistance(muzzle, ray, range) ?? range;
    // Player shots carry a ray rather than a victim id. Stop the visual at the
    // first body on that ray as well as cover, without changing projectile damage.
    const hit = target ?? (sourceId === 1 ? this.state.world.systems.combat?.query.ray(sourceId, muzzle, ray, distance) : null);
    const hardHit = hit?.faction === 'environment' || !!hit?.vehicle;
    if (hit) {
      const dx = hit.transform.x - muzzle.x,
        dz = hit.transform.z - muzzle.z,
        along = dx * direction.x + dz * direction.z;
      // Destructible cover is returned as a body by HitQuery.ray. Match its entry
      // sphere so metal feedback starts on the near side, rather than inside it.
      const radius = hit.combat?.radius ?? 0.4,
        perpendicular = Math.max(0, dx * dx + dz * dz - along * along);
      distance = Math.min(distance, Math.max(0, hardHit ? along - Math.sqrt(Math.max(0, radius * radius - perpendicular)) : along));
    }
    const start = [muzzle.x, muzzle.y, muzzle.z];
    this.state.shots.push({
      sourceId,
      tick: this.state.world.tick,
      muzzle: start,
      tracerStart: [...start],
      end: [muzzle.x + direction.x * distance, muzzle.y + slope * distance, muzzle.z + direction.z * distance],
    });
    if (this.state.shots.length > 64) this.state.shots.shift();
    const gun = casing && actions[casing];
    if (gun && gun.pinS && gun.projectile) {
      this.state.nails.fire(this.state.time, muzzle, ray, distance, gun.projectile.speed, !!hardHit || (!hit && distance < range));
      return;
    }
    this.muzzleFlash(muzzle, direction, slope);
    this.tracerRound(source, sourceId, muzzle, direction, slope, distance);
    this.bulletImpact(muzzle, direction, slope, distance, range, hit, hardHit, dust);
    if (!dust && !casing) return;
    if (casing && /rocket|flamethrower/.test(casing)) return;
    const close = __QA_HOOKS__ && this.state.targets.streetLevel?.();
    // ally-combat-feel: an ejected brass glint beside the shooter, and a dust puff where a miss (or cover) stops the round.
    this.state.particles.spawn(
      this.state.time,
      0.35,
      muzzle.x - direction.x * 0.28 - direction.z * 0.08,
      muzzle.y - 0.1,
      muzzle.z - direction.z * 0.28 + direction.x * 0.08,
      -direction.z * 1.2,
      1.4,
      direction.x * 1.2,
      close ? 0.012 : 0.07,
      close ? particleShape.spark : 0,
      casing && actions[casing]?.view?.dismember === 'point-blank' ? 0xf05e38 : 0xd8b45a,
      9.81,
      close ? 0.034 : 1,
    );
  }
  private flashScale(x: number, y: number, z: number, impact = false): number {
    const street = __QA_HOOKS__ && this.state.targets.streetLevel?.();
    if (impact && !street) return 1;
    const eye = this.state.targets.camera?.().position;
    // At shoulder height a line of allies can otherwise cover the entire sight with flashes.
    return eye ? Math.min(1, Math.hypot(x - eye.x, y - eye.y, z - eye.z) / (street ? 14 : fullFlashDistanceM)) : 1;
  }
  /** Spark burst, flash, muzzle tongue, light and smoke at the barrel. */
  muzzleFlash(muzzle: { x: number; y: number; z: number }, direction: { x: number; y?: number; z: number }, slope: number): void {
    const close = __QA_HOOKS__ && this.state.targets.streetLevel?.();
    this.services.gore.burst(muzzle.x, muzzle.y, muzzle.z, 0xffe3a0, 3, close ? 0.012 : 0.045, 0.12, 0, particleShape.spark);
    const scale = this.flashScale(muzzle.x, muzzle.y, muzzle.z);
    // A warm burst with a white-hot centre a little ahead of the barrel, readable at zoom 1 and 0.5 on low too.
    this.state.particles.spawn(
      this.state.time,
      0.07,
      muzzle.x + direction.x * 0.1,
      muzzle.y,
      muzzle.z + direction.z * 0.1,
      direction.x * 0.8,
      0,
      direction.z * 0.8,
      1.05 * scale,
      particleShape.flash,
      0xffd890,
    );
    if (this.state.quality === 'high')
      this.state.particles.spawn(
        this.state.time,
        0.045,
        muzzle.x + direction.x * 0.15,
        muzzle.y,
        muzzle.z + direction.z * 0.15,
        0,
        0,
        0,
        0.45 * scale,
        particleShape.flash,
        0xfff8e8,
      );
    // Muzzle tongue: a short hot streak out of the barrel, plus a brief warm pool on the ground (and the light field at night).
    this.state.particles.spawn(
      this.state.time,
      0.06,
      muzzle.x + direction.x * 0.12,
      muzzle.y,
      muzzle.z + direction.z * 0.12,
      direction.x * 30,
      slope * 30,
      direction.z * 30,
      0.11 * scale,
      particleShape.spark,
      0xfff2c0,
      0,
      1.05,
    );
    this.muzzleLight(muzzle.x + direction.x * 0.4, muzzle.z + direction.z * 0.4, muzzle.y);
    if (this.state.quality === 'high')
      this.state.particles.spawn(
        this.state.time,
        0.35,
        muzzle.x,
        muzzle.y,
        muzzle.z,
        direction.x * 0.4,
        0.6,
        direction.z * 0.4,
        0.38 * scale,
        particleShape.smoke,
        0x827a70,
      );
  }
  /** Every player round and every third enemy round draws a tracer ribbon up to the stop point. */
  tracerRound(
    source: EntitySnapshot | undefined,
    sourceId: number,
    muzzle: { x: number; y: number; z: number },
    direction: { x: number; y?: number; z: number },
    slope: number,
    distance: number,
  ): void {
    // Presentation-only cadence per shooter; entity keys disappear on level unload.
    const round = source ? (this.state.tracerRounds.get(source) ?? 0) : 0;
    if (source) this.state.tracerRounds.set(source, round + 1);
    if ((sourceId === 1 || round % 3 === 0) && distance > 0.01) {
      const rayLength = Math.hypot(1, slope),
        speed = 320 / rayLength;
      this.state.particles.spawn(
        this.state.time,
        distance / speed + tracerLaunchS,
        muzzle.x,
        muzzle.y,
        muzzle.z,
        direction.x * speed,
        slope * speed,
        direction.z * speed,
        1,
        particleShape.tracer,
        0xffd88a,
        distance * rayLength,
        0.065,
      );
    }
  }
  /** Where the round stops: dust/chips/sparks on cover and metal, a wet mist on flesh. */
  bulletImpact(
    muzzle: { x: number; y: number; z: number },
    direction: { x: number; y?: number; z: number },
    slope: number,
    distance: number,
    range: number,
    hit: EntitySnapshot | null | undefined,
    hardHit: boolean,
    dust: 'hit' | 'miss' | undefined,
  ): void {
    const ix = muzzle.x + direction.x * distance,
      iy = Math.max(0.08, muzzle.y + slope * distance),
      iz = muzzle.z + direction.z * distance;
    if ((!hit || hardHit) && (dust === 'miss' || distance < range - 0.3)) {
      const metal = !!hit?.vehicle;
      // Per surface: metal throws a bright glint and a fan of sparks; stone/asphalt a dust puff with chips; cover gets both.
      // Seven contact slots on high (two on low, dust + spark only), all born at the bullet stop.
      const high = this.state.quality === 'high';
      const close = __QA_HOOKS__ && this.state.targets.streetLevel?.();
      // Round 3 punch within the same slots: a bigger dust kick and chips, faster longer sparks, a larger impact star and a metal glint pool.
      if (!metal) this.services.gore.burst(ix, iy, iz, 0xb9ab8e, high ? 2 : 1, close ? 0.2 : 0.5, 0.7, 1.5, particleShape.smoke);
      if (!metal && high) this.services.gore.burst(ix, iy, iz, 0x4d4640, 2, close ? 0.02 : 0.07, 0.55, 9.81, 0, 0.8, 1.8);
      if (distance < range - 0.3) {
        this.services.gore.burst(
          ix,
          iy,
          iz,
          0xffdf94,
          metal ? 6 : 2,
          close ? 0.014 : 0.05,
          metal ? 0.34 : 0.24,
          5,
          particleShape.spark,
          metal ? 1.9 : 1.4,
          metal ? 1.6 : 0.6,
        );
        if (high)
          this.state.particles.spawn(
            this.state.time,
            0.08,
            ix,
            iy,
            iz,
            0,
            0,
            0,
            (metal ? 0.75 : 0.5) * this.flashScale(ix, iy, iz, true),
            particleShape.flash,
            metal ? 0xfff6d8 : 0xffe2a8,
          );
        if (metal && high)
          this.state.blasts.flashPool(
            ix,
            iz,
            0.9,
            0xffe0a0,
            this.state.flashReduction ? 0.2 : 0.6,
            0.06,
            this.state.world.systems.districts?.supportBelow(ix, iz, iy) ?? 0,
          );
      }
    } else if (hit && !hardHit) {
      const close = __QA_HOOKS__ && this.state.targets.streetLevel?.();
      // A small backspatter at entry. The resolved contact drives the larger exit fan.
      const mist = this.state.gore === 'Off' ? 0x6f676c : this.state.colorblind ? 0xc7903a : 0x8e1822;
      for (let i = 0; i < (this.state.quality === 'low' ? 1 : 2); i++)
        this.state.particles.spawn(
          this.state.time,
          0.32,
          ix - direction.x * 0.1,
          iy,
          iz - direction.z * 0.1,
          -direction.x * 0.8 + (this.state.rng.next() - 0.5),
          0.3 + this.state.rng.next() * 0.4,
          -direction.z * 0.8 + (this.state.rng.next() - 0.5),
          (0.028 + this.state.rng.next() * 0.014) * (close ? 0.42 : 1),
          particleShape.drop,
          mist,
          9.81,
          close ? 0.032 : 0.078,
        );
    }
  }
  /** Shared muzzle light, at most every 50 ms: a brief ground pool always, the E25 light field only when practical lights are on (dusk/night). */
  muzzleLight(x: number, z: number, y: number): void {
    if (this.state.time - this.state.lastMuzzleLight < 0.05) return;
    this.state.lastMuzzleLight = this.state.time;
    const ground = this.state.world.systems.districts?.supportBelow(x, z, y - 0.3) ?? 0;
    this.state.blasts.flashPool(x, z, 1.9, 0xffc070, this.state.flashReduction ? 0.25 : 1.15, 0.07, ground);
    if (this.state.quality === 'high' && (this.state.targets.field?.strength.value ?? 0) > 0.2)
      this.state.targets.light?.(x, z, '#ffc878', this.state.flashReduction ? 1.5 : 4, 5, 0.06, false);
  }
}
