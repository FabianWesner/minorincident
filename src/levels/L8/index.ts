/**
 * Level 8 zoo package: mission graph, layout preparation, campaign policy and the Mission adapter around the L8
 * controller (LevelEightZoo: sanctuary, boss arenas, internal outbreak, armored escape).
 */
import type {
  ActorPoint,
  CivilianPoint,
  CivilianTakeover,
  LevelController,
  LevelPackage,
  LevelVehiclePolicy,
  SnapshotSeam,
} from '../../sim/missions/level';
import { inRect, l8Route } from './data/bosses';
import type { Mission } from '../../sim/missions/Mission';
import type { FailReason } from '../../sim/missions/types';
import type { EntitySnapshot } from '../../sim/world/types';
import { level8Rules } from './rules';
import { level8Hooks } from './hooks';
import { LevelEightZoo } from './LevelEightZoo';
import { levelEightLayouts } from './layout';
import { levelEightMission } from './mission';
import './compat';
import { levelEightPresentation } from './presentation';
import { dropSanctuaryHeavy } from '../../sim/progression/Campaign';

export class L8Controller implements LevelController {
  readonly id = 'L8';
  readonly autoContinue = true;
  constructor(
    readonly level: LevelEightZoo,
    private readonly mission: Mission,
  ) {}
  /** The escape APC: boarded by the group through a wide door, parked until everyone is in, locked while it departs. */
  readonly vehicles: LevelVehiclePolicy = {
    owns: id => id === this.level.state.carId,
    wideDoor: id => id === this.level.state.carId,
    locked: id => id === this.level.state.carId && this.level.departing(),
    blocksDriver: id => id === this.level.state.carId && !this.level.canBoardDriver(),
    parked: id => (id === this.level.state.carId ? !this.level.canDrive() : undefined),
  };
  /** After the breach the boarding column owns the following survivors. */
  civilianStep(_e: EntitySnapshot, point: CivilianPoint): CivilianTakeover | undefined {
    return point === 'column' && this.level.breached ? 'survivor' : undefined;
  }
  enclosuresOpen(): boolean {
    return !!this.level.breached;
  }
  /** Once the flamingo fight is active, a remaining authored bird turns in place (no collapse/rise that reads like a killed bird returning). */
  turnsInPlace(e: EntitySnapshot): boolean {
    return (
      e.civilian?.zooAnimal === 'flamingo' &&
      this.level.bosses.state.some(arena => arena.id === 'flamingo' && arena.phase > 0 && arena.phase < 3)
    );
  }
  /** Allies waiting outside never shoot into the active arena's fight zone. */
  holdsFireAt(at: { x: number; z: number }): boolean {
    const arena = this.level.state.arenas.find(v => v.phase === 1 || v.phase === 2);
    const zone = arena && l8Route.find(v => v.id === arena.id)?.zone;
    return !!zone && inRect(at, zone);
  }
  /** The boss arenas drive their bosses and carriers. */
  drivesActor(e: EntitySnapshot, point: ActorPoint): boolean {
    const b = e.infected;
    if (point !== 'infected' || !b) return false;
    return !!(b.arenaCarrier && this.level.bosses.controlCarrier(e)) || !!(b.arenaBoss && this.level.bosses.control(e));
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
  /** A cheat-completed sanctuary advances the zoo story first. */
  beforeComplete(id: string, cheat: boolean): void {
    if (cheat && id === 'sanctuary') this.level.advance();
  }
  advance(): boolean {
    return this.level.advance();
  }
  result() {
    return this.level.result();
  }
  /** A destroyed escape vehicle cannot be recovered by retrying a damaged boarding snapshot: return to the last pre-assault transport snapshot. */
  failCheckpoint(reason: FailReason, reached: (id: string) => boolean): string | undefined {
    return reason === 'target-destroyed' ? (reached('breach') ? 'breach' : 'sanctuary') : undefined;
  }
  /**
   * v3-D1 fail forward: a courier who dies in an arena retries against the wounded animals; each living animal keeps its wounds
   * (L8-11, PO: 'the player must have a fair chance'). An animal she killed comes back at its checkpoint HP.
   */
  retainOnRetry(checkpointId: string): Map<number, number> {
    const arena = checkpointId.startsWith('arena-') ? this.level.state.arenas.find(a => `arena-${a.id}` === checkpointId) : undefined;
    const wounds = new Map<number, number>();
    for (const animal of arena?.ids ?? []) {
      const e = this.mission.world.entities.get(animal);
      if (e && e.health.current > 0) wounds.set(animal, e.health.current);
    }
    return wounds;
  }
  patchRestoredEntities(entities: EntitySnapshot[], retained: unknown): void {
    for (const [animal, wound] of (retained as Map<number, number> | undefined) ?? []) {
      const index = entities.findIndex(e => e.id === animal);
      if (index < 0) continue;
      entities[index].health.current = Math.min(entities[index].health.current, wound);
    }
  }
  seams(): Record<string, SnapshotSeam> {
    return { l8: this.level };
  }
  stateSnapshot(): Record<string, unknown> {
    return { l8: structuredClone(this.level.state) };
  }
  dispose(): void {
    this.level.dispose();
  }
}

export const levelEight: LevelPackage = {
  presentation: levelEightPresentation,
  id: 'L8',
  rules: level8Rules,
  hooks: level8Hooks,
  mission: resolve => levelEightMission(resolve),
  prepareLayouts: layouts => levelEightLayouts(layouts),
  createController: (mission: Mission) => (mission.def.l8 ? new L8Controller(new LevelEightZoo(mission), mission) : null),
  campaign: {
    carryIn: campaign => ({
      aftermath: null,
      carriedSurvivors: campaign?.results?.L7?.escapedSurvivors,
      carriedCompanion: campaign?.results?.L7?.companion,
    }),
    directHandover: true,
    /** The sanctuary gate keeps the heavy weapons. */
    handedOver: dropSanctuaryHeavy,
  },
};
