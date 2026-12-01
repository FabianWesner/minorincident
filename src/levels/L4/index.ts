/**
 * Level 4 "The Safe City Falls" package: mission graph, layout preparation, campaign policy and the Mission adapter
 * around the L4 controller (LevelFourWar).
 */
import type { LevelController, LevelPackage } from '../../sim/missions/level';
import type { EntitySnapshot } from '../../sim/world/types';
import type { Mission } from '../../sim/missions/Mission';
import { level4Rules } from './rules';
import { level4Hooks } from './hooks';
import { LevelFourWar } from './LevelFourWar';
import { levelFourLayouts } from './layout';
import { levelFourMission } from './mission';
import './compat';
import { levelFourPresentation } from './presentation';

export class L4Controller implements LevelController {
  readonly id = 'L4';
  readonly autoContinue = true;
  constructor(
    readonly level: LevelFourWar,
    private readonly mission: Mission,
  ) {}
  /** A breach Alpha stops right at a rail that is not open yet (the generic arrival band can stop just beyond its reach). */
  scriptArrivalM(e: EntitySnapshot): number | undefined {
    if (!e.infected?.alphaType) return undefined;
    const line = this.mission.state.l4;
    const breach = line?.director.alphaJobs.find(job => job.alphaId === e.id)?.breach;
    return breach && !line?.breaches?.[breach]?.openAt ? 0.1 : undefined;
  }
  /** Arrivals pressing the courier (the plaza cohort) shrug off allied rifle stagger. */
  allyStagger(victim: EntitySnapshot): number | undefined {
    const pressure = victim.infected?.pressureTarget;
    return pressure?.id === 1 && this.mission.world.tick < pressure.until ? 0 : undefined;
  }
  armyRetreating(): boolean {
    return this.mission.state.l4?.phase === 'collapse';
  }
  /** Once the third line broke, directed pursuits close on retreating soldiers at chase pace (the army kited the walk). */
  pressAtChasePace(): boolean {
    return !!this.mission.state.l4?.director.lines[2].brokeAt;
  }
  courierRingDetour(): boolean {
    const phase = this.mission.state.l4?.phase;
    return phase === 'war' || phase === 'collapse';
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
  /** E22-AC17: a death during the war or the collapse keeps the live world. */
  keepsWorldOnDeath(): boolean {
    const phase = this.mission.state.l4?.phase;
    return phase === 'war' || phase === 'collapse';
  }
  onKeptWorldRespawn(): void {
    this.level.respawn();
  }
  onRestored(delta: number): void {
    this.level.restore(delta);
  }
}

export const levelFour: LevelPackage = {
  presentation: levelFourPresentation,
  id: 'L4',
  rules: level4Rules,
  hooks: level4Hooks,
  mission: resolve => levelFourMission(resolve),
  prepareLayouts: layouts => levelFourLayouts(layouts),
  createController: (mission: Mission) => (mission.def.l4 ? new L4Controller(new LevelFourWar(mission), mission) : null),
  campaign: {
    /** The safe-space doorway actually used, with the outward heading for the L5 return. */
    recordCompletion: (save, _result, world) => {
      save.shelterEntry = structuredClone(world.progression?.campaign?.shelterEntry);
    },
    exactRacks: true,
  },
};
