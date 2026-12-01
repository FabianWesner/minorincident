/**
 * Level 5 "Aftermath" package: mission graph, layout preparation, campaign policy and the Mission adapter around the
 * L5 controller (LevelFiveAftermath).
 */
import type { LevelController, LevelPackage } from '../../sim/missions/level';
import type { Mission } from '../../sim/missions/Mission';
import { level5Rules } from './rules';
import { level5Hooks } from './hooks';
import { LevelFiveAftermath } from './LevelFiveAftermath';
import { levelFiveLayouts } from './layout';
import { levelFiveMission } from './mission';
import './compat';
import { levelFivePresentation } from './presentation';

export class L5Controller implements LevelController {
  readonly id = 'L5';
  readonly autoContinue = true;
  constructor(readonly level: LevelFiveAftermath) {}
  prepare(): void {
    this.level.prepare();
  }
  update(): void {
    this.level.update();
  }
  completed(id: string, cheat: boolean): void {
    this.level.completed(id, cheat);
  }
  advance(): boolean {
    return this.level.advance();
  }
  /** Writes state.stats.rescued, so Mission calls it before the stats are cloned into the result. */
  result() {
    return this.level.result();
  }
  onRestored(delta: number): void {
    this.level.restore(delta);
  }
}

export const levelFive: LevelPackage = {
  presentation: levelFivePresentation,
  id: 'L5',
  rules: level5Rules,
  hooks: level5Hooks,
  mission: resolve => levelFiveMission(resolve),
  prepareLayouts: layouts => levelFiveLayouts(layouts),
  createController: (mission: Mission) => (mission.def.l5 ? new L5Controller(new LevelFiveAftermath(mission)) : null),
  campaign: {},
};
