/**
 * Level 5 "Aftermath" package: mission graph, layout preparation, campaign policy and the Mission adapter around the
 * L5 controller (LevelFiveAftermath).
 */
import type { CivilianPoint, CivilianTakeover, LevelController, LevelPackage } from '../../sim/missions/level';
import type { EntitySnapshot } from '../../sim/world/types';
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
  constructor(
    readonly level: LevelFiveAftermath,
    private readonly mission: Mission,
  ) {}
  /** The metro ingress owns the following survivors; the sheltered station residents keep their indoor routines. */
  civilianStep(e: EntitySnapshot, point: CivilianPoint): CivilianTakeover | undefined {
    const l5 = this.mission.state.l5;
    if (point === 'column') return l5?.metroAt ? 'survivor' : undefined;
    return point === 'sheltered' && l5?.stationIds.includes(e.id) ? 'routine' : undefined;
  }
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
  createController: (mission: Mission) => (mission.def.l5 ? new L5Controller(new LevelFiveAftermath(mission), mission) : null),
  campaign: {
    /** The survivors who reached the Metro station, the station's occupants and the rescued people, handed over to L6. */
    recordCompletion: (save, result) => {
      save.survivors = [...(result.survivors ?? [])];
      save.stationOccupants = structuredClone(result.stationOccupants);
      save.rescuedSurvivors = structuredClone(result.rescuedSurvivors);
    },
    exactRacks: true,
  },
};
