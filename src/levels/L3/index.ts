/**
 * Level 3 "The Police Collapse" package: mission graph, layout preparation, campaign policy and the Mission adapter
 * around the L3 controller (LevelThreeCollapse).
 */
import type { CivilianPoint, CivilianTakeover, LevelController, LevelPackage } from '../../sim/missions/level';
import type { EntitySnapshot } from '../../sim/world/types';
import { l3 } from './data';
import type { Mission } from '../../sim/missions/Mission';
import { level3Rules } from './rules';
import { level3Hooks } from './hooks';
import { LevelThreeCollapse } from './LevelThreeCollapse';
import { levelThreeLayouts } from './layout';
import { levelThreeMission } from './mission';
import './compat';
import { levelThreePresentation } from './presentation';

export class L3Controller implements LevelController {
  readonly id = 'L3';
  readonly autoContinue = true;
  constructor(
    readonly level: LevelThreeCollapse,
    private readonly mission: Mission,
  ) {}
  /** The survivors waiting for the evacuation keep their routine. */
  civilianStep(e: EntitySnapshot, point: CivilianPoint): CivilianTakeover | undefined {
    return point === 'calm' && this.mission.state.l3?.waitingIds?.includes(e.id) ? 'routine' : undefined;
  }
  /** Once the retreat reaches the streets, targetless officers regroup rather than finishing the station's old firing position. */
  officersHoldSteps(): boolean {
    return this.mission.state.l3?.phase !== 'corridor';
  }
  /** The army covers the retreat: following officers keep running through the open checkpoint while firing. */
  coversRetreat(e: EntitySnapshot, player: EntitySnapshot): boolean {
    return player.transform.x > l3.finale.passX && e.transform.x < l3.map.zoneX;
  }
  /** Station-wave arrivals barely stagger under rifle fire. */
  allyStagger(victim: EntitySnapshot): number | undefined {
    return this.mission.state.l3?.waves.some(q => q.dir === 'station' && q.id === victim.id) ? 0.1 : undefined;
  }
  /** Far crowds decide at full rate again for the finale. */
  crowdSlotsSuspended(): boolean {
    return !!this.mission.state.l3?.finaleAt;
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

export const levelThree: LevelPackage = {
  presentation: levelThreePresentation,
  id: 'L3',
  rules: level3Rules,
  hooks: level3Hooks,
  mission: resolve => levelThreeMission(resolve),
  prepareLayouts: layouts => levelThreeLayouts(layouts),
  createController: (mission: Mission) => (mission.def.l3 ? new L3Controller(new LevelThreeCollapse(mission), mission) : null),
  campaign: {},
};
