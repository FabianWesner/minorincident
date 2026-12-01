/**
 * Level 2 "The Failed Rescue" package: mission graph, layout preparation (with the L1 aftermath), campaign policy and
 * the Mission adapter around the L2 set-piece controller (LevelTwoRescue).
 */
import type { LevelController, LevelPackage } from '../../sim/missions/level';
import type { Mission } from '../../sim/missions/Mission';
import type { EntitySnapshot } from '../../sim/world/types';
import { level2Rules } from './rules';
import { level2Hooks } from './hooks';
import { LevelTwoRescue } from './LevelTwoRescue';
import { levelTwoLayouts } from './layout';
import { levelTwoMission } from './mission';
import './compat';
import { levelTwoPresentation } from './presentation';

export class L2Controller implements LevelController {
  readonly id = 'L2';
  readonly autoContinue = true;
  constructor(
    readonly level: LevelTwoRescue,
    private readonly mission: Mission,
  ) {}
  /** Two of the authored rescue arrivals stay reserved for firefighter conversions during the rescue window (other
   *  pedestrians cannot take that headroom first); the firefighters themselves may use every slot. */
  turnReserve(victim: EntitySnapshot, reserved: number): number {
    const l2 = this.mission.state.l2;
    const rescueTurns = !!l2?.doorsOpenAt && this.mission.world.tick - l2.doorsOpenAt <= 90 * 60;
    if (!rescueTurns) return reserved;
    if (l2!.crewIds.includes(victim.id)) return 0;
    const crewTurns = l2!.crewIds.filter(id => !!this.mission.world.entities.get(id)?.infected).length;
    return reserved + Math.max(0, 2 - crewTurns);
  }
  prepare(): void {
    this.level.prepare();
  }
  update(): void {
    this.level.update();
  }
  completed(id: string): void {
    this.level.completed(id);
  }
  advance(): boolean {
    return this.level.advance();
  }
  onRestored(delta: number): void {
    this.level.restore(delta);
  }
  dispose(): void {
    this.level.dispose();
  }
}

export const levelTwo: LevelPackage = {
  presentation: levelTwoPresentation,
  id: 'L2',
  rules: level2Rules,
  hooks: level2Hooks,
  mission: resolve => levelTwoMission(resolve),
  prepareLayouts: (layouts, aftermath) => levelTwoLayouts(layouts, aftermath),
  createController: (mission: Mission) => (mission.def.l2 ? new L2Controller(new LevelTwoRescue(mission), mission) : null),
  campaign: { carryIn: campaign => ({ aftermath: campaign?.world?.L1 ?? null }) },
};
