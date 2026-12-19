/** One civilian sight query. Within the shared `threatReaction.closeM` any facing notices (no cone). Infected bodies and level-owned witnesses enter the same distance, cone and visibility
 * checks; the first nearest visible source wins ties. Hearing remains the fallback when no visible source was offered. */
import { threatReaction } from '../npc/threatReaction';
import type { EntitySnapshot } from '../world/types';
import { dCos, dHypot, dSin } from '../../core/deterministicMath';
import type { Vec2 } from '../../core/maths';

export class ThreatScan {
  threat: Vec2 | null = null;
  best = Infinity;
  private readonly fx: number;
  private readonly fz: number;
  constructor(
    private readonly observer: EntitySnapshot,
    private readonly range: number,
    private readonly half: number,
    private readonly sees: (source: EntitySnapshot) => boolean,
  ) {
    this.fx = dCos(observer.transform.yaw);
    this.fz = -dSin(observer.transform.yaw);
  }
  consider(source: EntitySnapshot): void {
    const dx = source.transform.x - this.observer.transform.x,
      dz = source.transform.z - this.observer.transform.z,
      distance = dHypot(dx, dz);
    if (distance > this.range || distance >= this.best) return;
    if (distance > threatReaction.closeM && (dx * this.fx + dz * this.fz) / distance < this.half) return;
    if (!this.sees(source)) return;
    this.threat = source.transform;
    this.best = distance;
  }
}
