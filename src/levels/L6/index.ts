/**
 * Level 6 "Subway" package: mission graph, campaign policy and the Mission adapter around the L6 controller
 * (LevelSixSubway).
 */
import type { CivilianPoint, CivilianTakeover, LevelController, LevelPackage } from '../../sim/missions/level';
import type { EntitySnapshot } from '../../sim/world/types';
import type { Mission } from '../../sim/missions/Mission';
import { level6Rules } from './rules';
import { level6Hooks } from './hooks';
import { LevelSixSubway } from './LevelSixSubway';
import { levelSixMission } from './mission';
import './compat';
import { isCurrentOpenGate } from './gates';
import { levelSixPresentation } from './presentation';

export class L6Controller implements LevelController {
  readonly id = 'L6';
  constructor(
    readonly level: LevelSixSubway,
    private readonly mission: Mission,
  ) {}
  /** The retreat and exit own the following column: guards walk it as allies, the rest as survivors. */
  civilianStep(e: EntitySnapshot, point: CivilianPoint): CivilianTakeover | undefined {
    const l6 = this.mission.state.l6,
      c = e.civilian!;
    if (point !== 'column' || !l6 || (l6.phase !== 'retreat' && l6.phase !== 'exit')) return undefined;
    if (c.survivor && c.ally && c.ally.run && l6.survivors.some(r => r.id === e.id && r.status === 'following')) return 'ally';
    return 'survivor';
  }
  gateIsCurrent(id: number): boolean {
    const { state } = this.mission,
      l6 = state.l6;
    return isCurrentOpenGate(l6 && state.marker ? { ...l6, marker: state.marker } : undefined, id);
  }
  columnStep(e: EntitySnapshot): void {
    this.level.follower(e);
  }
  shelterResident(id: number): boolean {
    return !!this.mission.state.l6?.survivors.some(r => r.id === id);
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
}

export const levelSix: LevelPackage = {
  presentation: levelSixPresentation,
  id: 'L6',
  rules: level6Rules,
  hooks: level6Hooks,
  mission: resolve => levelSixMission(resolve),
  createController: (mission: Mission) => (mission.def.l6 ? new L6Controller(new LevelSixSubway(mission), mission) : null),
  campaign: { directHandover: true },
};
