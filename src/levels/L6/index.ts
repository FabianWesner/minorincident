/**
 * Level 6 "Subway" package: mission graph, campaign policy and the Mission adapter around the L6 controller
 * (LevelSixSubway).
 */
import { level6Preset } from './preset';
import type { LevelController, LevelPackage } from '../../sim/missions/level';
import type { Mission } from '../../sim/missions/Mission';
import { level6Rules } from './rules';
import { level6Hooks } from './hooks';
import { LevelSixSubway } from './LevelSixSubway';
import { levelSixMission } from './mission';
import { isCurrentOpenGate } from './gates';
import { levelSixPresentation } from './presentation';
import { levelSixDialogue } from './dialogue';

export class L6Controller implements LevelController {
  readonly id = 'L6';
  constructor(
    readonly level: LevelSixSubway,
    private readonly mission: Mission,
  ) {}
  gateIsCurrent(id: number): boolean {
    const { state } = this.mission,
      l6 = state.l6;
    return isCurrentOpenGate(l6 && state.marker ? { ...l6, marker: state.marker } : undefined, id);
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
  result() {
    return this.level.result();
  }
  onRestored(delta: number): void {
    this.level.restore(delta);
  }
  worldFlags() {
    return this.level.worldFlags();
  }
}

export const levelSix: LevelPackage = {
  dialogue: levelSixDialogue,
  presentation: levelSixPresentation,
  id: 'L6',
  title: 'The Subway',
  rules: level6Rules,
  hooks: level6Hooks,
  mission: resolve => levelSixMission(resolve),
  createController: (mission: Mission) => (mission.def.l6 ? new L6Controller(new LevelSixSubway(mission), mission) : null),
  campaign: {
    rackSize: 3,
    /** A deliberately unarmed save (the fists-only challenge) stays unarmed at the level boundary. */
    keepsUnarmed: true,
    preset: level6Preset,
    directHandover: true,
  },
};
