import { presentationOf } from '../../../presentation/levelPresentation';
/** Water streams, directional flame jets, burning ash and environmental effect sampling. */
import { particleShape } from '../FxPool';
import { ashPosition } from '../../characters/CorpseLayout';
import { actions } from './shared';
import type { VfxState } from './VfxState';
import type { VfxServices } from './VfxServices';
export class VfxEnvironment {
  constructor(
    private readonly state: VfxState,
    private readonly services: VfxServices,
  ) {}

  /** Health-driven vehicle damage bursts, delegated to authored presentation when supplied. */
  vehicleDamageBursts(): void {
      for (const vehicle of this.state.vehicles.values()) {
        const entity = this.state.world.entities.get(vehicle.id);
        if (entity?.vehicle?.scripted) continue;
        const ordinary = () => {
          if (vehicle.healthFraction < 0.4) this.services.effect('vehicle-smoke', vehicle.position.x, vehicle.position.z, 0.7);
          if (vehicle.healthFraction < 0.15) this.services.effect('vehicle-fire', vehicle.position.x, vehicle.position.z, 0.6);
        };
        const authored = presentationOf(this.state.world).vehicle?.damageEffects;
        if (authored) authored(entity, vehicle, ordinary);
        else ordinary();
      }
  }

  /** A calm civilian performing a 'water' routine pours a small arc of droplets from the can onto the flower it faces (~15 Hz). */
  waterStreams(seconds: number): void {
    this.state.waterClock += seconds;
    if (this.state.waterClock < 1 / 15) return;
    this.state.waterClock = 0;
    for (const e of this.state.world.entities.iterate()) {
      const c = e.civilian;
      if (!c?.activityUntil || c.state !== 'calm' || e.hidden) continue;
      const a = c.schedule?.[c.scheduleStep ?? 0];
      if (a?.activity !== 'water' || !a.facing || this.state.world.tick - (c.activityStarted ?? 0) < 40) continue;
      const spout = this.state.targets.spout?.(e.id),
        t = 0.4,
        base = this.state.world.systems.districts?.supportBelow(e.transform.x, e.transform.z, e.transform.y - 0.7) ?? 0;
      if (spout) {
        // The stream leaves the tilted spout and arcs onto the flowers (target a little above the soil).
        const vx = (a.facing.x - spout.x) / t,
          vz = (a.facing.z - spout.z) / t,
          vy = (base + 0.3 - spout.y + 4.905 * t * t) / t;
        for (let i = 0; i < (this.state.quality === 'low' ? 4 : 6); i++)
          this.state.particles.spawn(
            this.state.time,
            t + 0.05,
            spout.x,
            spout.y,
            spout.z,
            vx + (this.state.rng.next() - 0.5) * 0.2,
            vy + (this.state.rng.next() - 0.5) * 0.2,
            vz + (this.state.rng.next() - 0.5) * 0.2,
            0.26,
            0,
            0x7cc4ff,
            9.81,
          );
        continue;
      }
      const dx = a.facing.x - e.transform.x,
        dz = a.facing.z - e.transform.z,
        d = Math.max(0.2, Math.hypot(dx, dz)),
        ox = (dx / d) * 0.4 - (dz / d) * 0.12,
        oz = (dz / d) * 0.4 + (dx / d) * 0.12;
      for (let i = 0; i < (this.state.quality === 'low' ? 2 : 4); i++)
        this.state.particles.spawn(
          this.state.time,
          t + 0.05,
          e.transform.x + ox,
          base + 0.6,
          e.transform.z + oz,
          (dx - ox) / t + (this.state.rng.next() - 0.5) * 0.3,
          0.6 + this.state.rng.next() * 0.3,
          (dz - oz) / t + (this.state.rng.next() - 0.5) * 0.3,
          0.16,
          0,
          0xe6f6ff,
          9.81,
        );
    }
  }
  updateFlameJet(): void {
    const jet = this.state.flameSource;
    if (!jet) return;
    const source = this.state.world.entities.get(jet.id),
      side = source?.weapons?.[source.weapons.selectedSide];
    const input = this.state.world.inputFrame;
    const button = source?.weapons?.selectedSide === 'RIGHT' ? input.right : input.left;
    const released = jet.id === 1 && !button.down && !button.held;
    if (
      !this.state.enabled ||
      released ||
      this.state.time >= jet.until ||
      !source ||
      source.health.current <= 0 ||
      !side ||
      !actions[side.rack[side.index]?.id ?? '']?.stream
    ) {
      this.state.flameSource = null;
      if (this.state.enabled) this.state.blasts.stopFlameJet();
      else this.state.blasts.clearFlameJet();
      return;
    }
    const direction = side.aim ?? jet.direction;
    const muzzle =
      this.state.targets.drawnMuzzle?.(jet.id) ??
      this.state.targets.muzzle?.(jet.id, direction) ??
      this.flameMuzzleFallback(source.transform);
    const range = this.flameRange(muzzle, direction);
    this.state.blasts.flameJetAt(muzzle.x, muzzle.y, muzzle.z, direction.x, direction.z, range, jet.until, jet.id);
    if (this.state.time >= this.state.flameEmberAt) {
      this.state.flameEmberAt = this.state.time + (this.state.quality === 'high' ? 0.045 : 0.09);
      const distance = range * (0.35 + this.state.rng.next() * 0.5);
      const x = muzzle.x + direction.x * distance,
        z = muzzle.z + direction.z * distance;
      const side = (this.state.rng.next() - 0.5) * 1.2;
      this.state.particles.spawn(
        this.state.time,
        0.35 + this.state.rng.next() * 0.2,
        x,
        muzzle.y + 0.2,
        z,
        direction.x * 2 - direction.z * side,
        1.2 + this.state.rng.next(),
        direction.z * 2 + direction.x * side,
        0.055,
        particleShape.spark,
        0xffa438,
        5,
        0.24,
      );
      this.state.particles.spawn(
        this.state.time,
        0.7,
        x,
        muzzle.y + 0.3,
        z,
        direction.x * 0.3,
        0.7,
        direction.z * 0.3,
        0.3,
        particleShape.smoke,
        0x4a3028,
        -0.3,
      );
    }
  }
  flameMuzzleFallback(position: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
    const muzzle = this.state.flameFallbackMuzzle;
    muzzle.x = position.x;
    muzzle.y = position.y + 0.45;
    muzzle.z = position.z;
    return muzzle;
  }
  flameRange(origin: { x: number; y: number; z: number }, direction: { x: number; z: number }): number {
    const maxRange = actions['weapon.flamethrower'].range,
      input = this.state.world.inputFrame,
      player = this.state.world.entities.get(1);
    const reach =
      input.aimSource === 'pointer' && input.aimPoint && player
        ? Math.max(2, Math.min(maxRange, Math.hypot(input.aimPoint.x - player.transform.x, input.aimPoint.z - player.transform.z)))
        : maxRange;
    // Simulation measures reach from the actor; the drawn jet starts at the nozzle.
    const muzzleOffset = player ? (origin.x - player.transform.x) * direction.x + (origin.z - player.transform.z) * direction.z : 0;
    const range = Math.max(0, reach - muzzleOffset);
    this.state.flameTraceDirection.x = direction.x;
    this.state.flameTraceDirection.z = direction.z;
    return Math.min(
      this.state.world.systems.combat?.query.clearDistance(origin, direction, range) ?? range,
      this.state.world.systems.destruction?.trace(origin, this.state.flameTraceDirection, range)?.distance ?? range,
    );
  }
  /** Run after actor/action posing, so movement and turns cannot leave the stream one frame behind. */
  refreshFlameJet(): void {
    if (!this.state.flameSource) return;
    this.updateFlameJet();
    this.state.blasts.refreshFlameJet();
  }
  /** Ash deaths smoulder: a grey puff and embers every quarter second for 1.5 s. */
  ashPuffs(): void {
    const liveAsh = new Set<number>();
    for (const e of this.state.world.entities.iterate())
      if (e.ashDeath) {
        const age = this.state.world.tick - e.ashDeath.at;
        if (age < 90) {
          liveAsh.add(e.id);
          if ((this.state.ashPuffAt.get(e.id) ?? e.ashDeath.at) <= this.state.world.tick) {
            const { x, z } = ashPosition(e);
            const ground = this.state.world.systems.districts?.groundHeight(x, z) ?? 0;
            this.services.gore.burst(x, ground + 0.25, z, 0xaaa69a, 8, 0.3, 0.9, -0.35, particleShape.smoke, 0.2, 0.35);
            this.services.gore.burst(
              x,
              ground + 0.35 + 0.45 * (1 - age / 90),
              z,
              0xff7730,
              6,
              0.09,
              0.5,
              0.5,
              particleShape.spark,
              0.35,
              0.25,
            );
            this.state.ashPuffAt.set(e.id, this.state.world.tick + 15);
          }
        } else this.state.ashPuffAt.delete(e.id);
      }
    for (const id of this.state.ashPuffAt.keys())
      if (!liveAsh.has(id) && !this.state.world.entities.get(id)?.ashDeath) this.state.ashPuffAt.delete(id);
  }
}
