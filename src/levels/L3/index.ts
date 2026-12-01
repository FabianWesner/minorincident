/**
 * Level 3 "The Police Collapse" package: mission graph, layout preparation, campaign policy and the Mission adapter
 * around the L3 controller (LevelThreeCollapse).
 */
import { l3Dressing } from './layout';
import { level3Preset } from './preset';
import type { LevelController, LevelPackage } from '../../sim/missions/level';
import type { Mission } from '../../sim/missions/Mission';
import { level3Rules } from './rules';
import { level3Hooks } from './hooks';
import { LevelThreeCollapse } from './LevelThreeCollapse';
import { levelThreeMission } from './mission';
import { levelThreePresentation } from './presentation';
import { levelThreeDialogue } from './dialogue';

export class L3Controller implements LevelController {
  readonly id = 'L3';
  readonly autoContinue = true;
  constructor(
    readonly level: LevelThreeCollapse,
    private readonly mission: Mission,
  ) {}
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
  worldFlags() {
    return this.level.worldFlags();
  }
  dispose(): void {
    this.level.dispose();
  }
}

export const levelThree: LevelPackage = {
  dialogue: levelThreeDialogue,
  presentation: levelThreePresentation,
  id: 'L3',
  title: 'The Police Collapse',
  prefetch: () => ({ assets: [...l3Dressing, { assetId: 'decay.broken-glass' }] }),
  rules: level3Rules,
  hooks: level3Hooks,
  mission: resolve => levelThreeMission(resolve),
  createController: (mission: Mission) => (mission.def.l3 ? new L3Controller(new LevelThreeCollapse(mission), mission) : null),
  campaign: {
    rackSize: 2,
    /** The handgun from the armory is carried on (the next level starts with it). */
    unlocks: ['weapon.handgun'],
    preset: level3Preset,
  },
};
