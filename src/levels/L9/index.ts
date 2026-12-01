/**
 * Level 9 crash package: mission graph, campaign policy and the Mission adapter around the L9 controller
 * (LevelNineCrash).
 */
import type {
  CivilianPoint,
  CivilianTakeover,
  LevelController,
  LevelPackage,
  LevelVehiclePolicy,
  SnapshotSeam,
} from '../../sim/missions/level';
import type { EntitySnapshot } from '../../sim/world/types';
import { l9Course } from './data';
import type { Mission } from '../../sim/missions/Mission';
import { level9Rules } from './rules';
import { level9Hooks } from './hooks';
import { LevelNineCrash } from './LevelNineCrash';
import { levelNineMission } from './mission';
import './compat';
import { commitCrossingHandover } from './crossingHandover';
import { l9CrashRecord } from './save';
import { levelNinePresentation } from './presentation';

export class L9Controller implements LevelController {
  readonly id = 'L9';
  constructor(
    readonly level: LevelNineCrash,
    private readonly mission: Mission,
  ) {}
  /** The crash APC (staged until the impact, held/boosted by the drive) and the chase bus (fixed speed, owns its ram). */
  readonly vehicles: LevelVehiclePolicy = {
    owns: id => id === this.level.state.carId,
    speedCap: id => (id === this.level.driving.state.busId ? 3 : undefined),
    boost: id => this.level.driving.boosting(id),
    held: id => this.level.driving.holding(id),
    scriptedRam: id => id === this.level.driving.state.busId,
    staged: id => id === this.level.state.carId,
    afterDrive: () => this.level.driving.poseHatch(),
    exitOffsets: () => {
      const evacuation = this.level.driving.state;
      return evacuation.evacuationAt !== null && evacuation.evacuationAt !== undefined && !evacuation.evacuationDone ? 8 : 4;
    },
    exitFinishes: id => {
      const evac = this.level.driving.state;
      return evac.roster.includes(id) && evac.evacuationAt !== null;
    },
  };
  /** Hidden grabbed evacuees keep their struggle clock; the drive owns the civilians it claims. */
  civilianStep(e: EntitySnapshot, point: CivilianPoint): CivilianTakeover | undefined {
    const driving = this.level.driving;
    if (point === 'hidden') return e.civilian!.state === 'grabbed' && driving.state.roster.includes(e.id) ? 'held' : undefined;
    return point === 'free' && driving.claims(e) ? 'skip' : undefined;
  }
  /** At the trucks, a survivor struggles free after three seconds of holding. */
  strugglesFree(e: EntitySnapshot): boolean {
    const evacuation = this.level.driving.state,
      tick = this.mission.world.tick;
    return (
      evacuation.evacuationAt !== null &&
      evacuation.roster.includes(e.id) &&
      !evacuation.evacuated.includes(e.id) &&
      tick >= evacuation.evacuationAt + l9Course.evacuation.doorWaitTicks &&
      tick - e.civilian!.entered >= 180
    );
  }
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
  createController: (mission: Mission) => (mission.def.l9 ? new L9Controller(new LevelNineCrash(mission), mission) : null),
  campaign: {
    /** The L8 transport (APC + occupants) is restored only after the crossing's props and lamps exist. */
    reservedIds: campaign =>
      campaign?.transport ? [campaign.transport.vehicle.id, ...campaign.transport.occupants.map(e => e.id)] : undefined,
    completed: (save, world) => {
      commitCrossingHandover(save, world);
      return true;
    },
    directHandover: true,
    saveRecord: l9CrashRecord,
  },
};
