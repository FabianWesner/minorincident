/**
 * Level 9 crash package: mission graph, campaign policy and the Mission adapter around the L9 controller
 * (LevelNineCrash).
 */
import type { LevelController, LevelPackage, SnapshotSeam } from '../../sim/missions/level';
import type { Mission } from '../../sim/missions/Mission';
import { level9Rules } from './rules';
import { level9Hooks } from './hooks';
import { LevelNineCrash } from './LevelNineCrash';
import { levelNineMission } from './mission';
import './compat';
import { levelNinePresentation } from './presentation';

export class L9Controller implements LevelController {
  readonly id = 'L9';
  constructor(readonly level: LevelNineCrash) {}
  prepare(): void {
    this.level.prepare();
  }
  begin(): void {
    this.level.begin();
  }
  update(): void {
    this.level.update();
  }
  end(): void {
    this.level.end();
  }
  onRestored(): void {
    this.level.rebuild();
  }
  seams(): Record<string, SnapshotSeam> {
    return { l9: this.level };
  }
  stateSnapshot(): Record<string, unknown> {
    return { l9: structuredClone(this.level.state) };
  }
}

export const levelNine: LevelPackage = {
  presentation: levelNinePresentation,
  id: 'L9',
  rules: level9Rules,
  hooks: level9Hooks,
  mission: resolve => levelNineMission(resolve),
  createController: (mission: Mission) => (mission.def.l9 ? new L9Controller(new LevelNineCrash(mission)) : null),
  campaign: {},
};
