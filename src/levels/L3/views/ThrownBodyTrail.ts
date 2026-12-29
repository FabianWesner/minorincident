import { EntityCache } from '../../../render/EntityCache';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import { particleShape } from '../../../render/vfx/FxPool';

/** L3's tracer behind bodies thrown by an Alpha. */
export class ThrownBodyTrail implements LevelView {
  private readonly last = new EntityCache<number>(() => this.host.world.entities.restoreEpoch);
  private stop: (() => void) | undefined;
  constructor(private readonly host: LevelViewHost) {}
  prewarm(): void {
    this.stop?.();
    this.stop = this.host.vfx()?.onSpecialState(() => this.updateTrails());
  }
  private updateTrails(): void {
    const world = this.host.world, vfx = this.host.vfx(), active = world.systems.infected?.active ?? [];
    if (!vfx) return;
    for (const entity of active) {
      if (entity.health.current <= 0 || entity.corpse) continue;
      const attack = entity.infected?.specialAttack, flight = attack?.projectile;
      if (!attack || attack.stage !== 'active' ||
          (attack.move !== 'alpha.living-missile' && attack.move !== 'alpha.grab-throw') ||
          !flight || (!flight.living && !flight.corpse)) continue;
      const body = world.entities.get(flight.objectId), last = this.last.get(attack.attackId) ?? -Infinity;
      if (!vfx.enabled || !body || vfx.time - last < 0.05) continue;
      const length = 1.6, speed = 24;
      vfx.particles.spawn(vfx.time - 0.04, 0.12, body.transform.x - flight.dx * length, body.transform.y + 0.2,
        body.transform.z - flight.dz * length, flight.dx * speed, 0, flight.dz * speed, length, particleShape.tracer,
        0xa7dfff, length, 0.09);
      this.last.set(attack.attackId, vfx.time);
    }
    if (this.last.size > 64)
      for (const id of this.last.keys())
        if (!active.some(entity => entity.infected?.specialAttack?.attackId === id && entity.infected.specialAttack.stage === 'active'))
          this.last.delete(id);
  }
  dispose(): void { this.stop?.(); }
}
