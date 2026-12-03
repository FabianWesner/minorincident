import { levelTool, type LevelTool } from '../../sim/level/levelTools';
/** Scene Lab fixture state shared by the level-owned setups and the lab's samplers. */
import type { SimWorld } from '../../sim/root/SimWorld';
import { SimPhase } from '../../core/EventBus';
import { type SceneSpec } from './spec';
import type { LabCureProbe, LabGunProbe, LabMegaProbe } from '../../sim/level/labFixture';
export class LabFixtures {
  boom: InstanceType<LevelTool<'army-boom'>> | null = null;
  boomClosedAt = 0;
  mega: LabMegaProbe | null = null;
  /** L10-S6 mounted minigun probe (`metrics.minigun`). */
  gunStats: LabGunProbe | null = null;
  cureStats: LabCureProbe | null = null;
  /** Army checkpoint boom that closes once the courier and her followers are through. */
  setupArmyBoom(world: SimWorld, spec: SceneSpec): void {
    this.boom = spec.armyBoom ? new (levelTool('army-boom'))(world, spec.armyBoom.x, spec.armyBoom.z) : null;
    this.boomClosedAt = spec.armyBoom?.closed ? world.tick : 0;
    if (this.boom) {
      this.boom.set(!!spec.armyBoom?.closed);
      world.events.on(
        'sim.tick',
        () => {
          if (this.boomClosedAt || spec.armyBoom?.closed) return;
          const ids = [1, ...[...world.entities.iterate()].filter(e => e.civilian?.ally?.follow && !e.infection).map(e => e.id)];
          if (this.boom!.ready(ids) || (this.boom!.clearBystanders(ids), this.boom!.ready(ids))) {
            this.boomClosedAt = world.tick;
            this.boom!.set(true);
          }
        },
        SimPhase.missions,
      );
    }
  }
}
