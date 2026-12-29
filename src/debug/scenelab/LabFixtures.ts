import { levelTool } from '../../sim/level/levelTools';
/** Scene Lab fixture state shared by the level-owned setups and the lab's samplers. */
import type { SimWorld } from '../../sim/root/SimWorld';
import { type SceneSpec } from './spec';
import type { LabCureProbe, LabGunProbe, LabMegaProbe } from '../../sim/level/labFixture';
export class LabFixtures {
  boom: unknown = null;
  boomClosedAt = 0;
  mega: LabMegaProbe | null = null;
  /** L10-S6 mounted minigun probe (`metrics.minigun`). */
  gunStats: LabGunProbe | null = null;
  cureStats: LabCureProbe | null = null;
  /** Army checkpoint boom that closes once the courier and her followers are through. */
  setupArmyBoom(world: SimWorld, spec: SceneSpec): void {
    this.boomClosedAt = spec.armyBoom?.closed ? world.tick : 0;
    this.boom = levelTool('fixture-army-boom')(world, spec.armyBoom, tick => { this.boomClosedAt = tick; });
  }
}
