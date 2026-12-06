import { installEnclosureRoutine } from './enclosureRoutine';
import { gameplay as districtGameplay } from './districtGameplay';
import { levelToolingEnabled } from '../../sim/level/levelTools';
import { labTools } from './labApi';
import { campaignHandedOverSurvivors } from '../../sim/progression/Campaign';
/**
 * Level 8 zoo package: mission graph, layout preparation, campaign policy and the Mission adapter around the L8
 * controller (LevelEightZoo: sanctuary, boss arenas, internal outbreak, armored escape).
 */
import { publishGateRoutes } from './approachOrders';
import { setGateLeg } from './gateActorState';
import { installCompanionGuide } from './companion';
import { installShotResponse } from './shotResponse';
import { installNpcSystems } from '../../sim/root/npcSystems';
import { l8Route } from './data/bosses';
import { level8Preset } from './preset';
import type { LevelController, LevelPackage, LevelVehiclePolicy, SnapshotSeam } from '../../sim/level/level';
import type { Mission } from '../../sim/missions/Mission';
import type { FailReason } from '../../sim/missions/types';
import type { EntitySnapshot } from '../../sim/world/types';
import { level8Rules } from './rules';
import { level8Hooks } from './hooks';
import { LevelEightZoo } from './LevelEightZoo';
import { levelEightMission } from './mission';
import { levelEightPresentation } from './presentation';
import { dropSanctuaryHeavy } from './L8Gate';
import { l8Of } from './access';
import { recordL8Transport } from './transport';
import { levelEightDialogue } from './dialogue';
import { l8ActorTicks, prepareActorRestore } from './actorState';
import { migrateL8SaveRecord, validL8SaveRecord } from './saveRecord';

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
  prepare(): void {
    this.level.prepare();
  }
  begin(): void {
    this.level.begin();
  }
  worldFlags() {
    return this.level.worldFlags();
  }
  story() {
    return this.level.storyShot();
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
  actorTicks: l8ActorTicks,
  prepareActorRestore,
  districtGameplay,
  dialogue: levelEightDialogue,
  presentation: levelEightPresentation,
  id: 'L8',
  tools: levelToolingEnabled ? labTools : undefined,
  title: 'The Zoo',
  rules: level8Rules,
  hooks: level8Hooks,
  installPopulation(world, carry) {
    installNpcSystems(world);
    const companion = world.systems.npcs!.companion;
    companion.forceSafe = true;
    if (carry.carriedCompanion?.companion) {
      const corgi = structuredClone(carry.carriedCompanion);
      delete corgi.passengerOf;
      corgi.hidden = false;
      corgi.health.current = corgi.health.max;
      Object.assign(corgi.companion!, { state: 'follow', courage: 100, until: 0, barkAt: 0, hurtAt: 0 });
      world.entities.replace(corgi);
      companion.respawnNear();
    } else companion.spawn();
  },
  installWorld(world) {
    world.systems.infected!.events.on('order.interrupted', event => {
      if (event.type !== 'order.interrupted') return;
      const actor = world.entities.get(event.actorId);
      if (actor?.infected) setGateLeg(actor, undefined);
    });
    world.systems.infected!.events.on('order.advanced', event => {
      if (event.type !== 'order.advanced') return;
      const actor = world.entities.get(event.actorId);
      if (actor?.infected) setGateLeg(actor, event.leg);
    });
    installEnclosureRoutine(world);
    installCompanionGuide(world);
    installShotResponse(world);
    const combat = world.systems.combat!;
    combat.observations.on('loadout.preparing', event => {
      if (event.type !== 'loadout.preparing' || !l8Of(world.systems.missions)?.bosses.swapBlocked()) return;
      combat.overrideLoadoutInput({
        ...event.frame,
        selector: 0,
        selectedSlot: undefined,
        selectedActiveSlot: undefined,
        selectedWeaponKey: undefined,
        selectedLegacyWeaponKey: undefined,
        selectedPositionWeaponKey: undefined,
        swapLast: undefined,
      });
    });
    const companion = world.systems.npcs!.companion;
    companion.events.on('actor.ready', event => {
      const actor = world.entities.get(event.actorId);
      if (actor && l8Of(world.systems.missions)?.companion(actor)) companion.hold(actor.id);
    });
    world.systems.infected!.events.on('brains.ready', () => {
      publishGateRoutes(world);
      const exclusions = world.systems.npcs!.civilians.fireExclusions;
      exclusions.clear();
      const arena = l8Of(world.systems.missions)?.state.arenas.find(row => row.phase === 1 || row.phase === 2);
      const zone = arena && l8Route.find(row => row.id === arena.id)?.zone;
      if (!zone) return;
      const areas = [zone];
      for (const actor of world.entities.iterate()) if (actor.civilian?.ally?.arenaWait) exclusions.set(actor.id, areas);
    });
  },
  mission: resolve => levelEightMission(resolve),
  createController: (mission: Mission) => new L8Controller(new LevelEightZoo(mission), mission),
  /** The zoo is the heaviest district: assembled while L7 loads, loaded behind a frozen picture. */
  shell: { heavyLoad: true },
  campaign: {
    handedOverSurvivors: save => save.handedOverSurvivors ?? save.l8EscapedSurvivors,
    saveRecord: { migrate: migrateL8SaveRecord, valid: validL8SaveRecord },
    rackSize: 4,
    /** The rocket launcher stays a limited special (L7/L8 only). */
    startRack: {
      LEFT: ['weapon.fire-axe'],
      RIGHT: ['weapon.handgun', 'weapon.army-mg', 'weapon.shotgun', 'weapon.assault-rifle', 'weapon.rocket-launcher'],
    },
    preset: level8Preset,
    carryIn: campaign => ({
      aftermath: null,
      carriedSurvivors: campaignHandedOverSurvivors(campaign),
      carriedCompanion: campaign?.l7Companion,
    }),
    /** The escape transport for the crossing. */
    recordCompletion: (save, _result, world) => {
      save.l8EscapedSurvivors = structuredClone(_result.escapedSurvivors ?? []);
      save.handedOverSurvivors = structuredClone(_result.escapedSurvivors ?? []);
      const transport = l8Of(world.systems.missions)?.transferOrNull();
      if (transport) recordL8Transport(save, transport);
    },
    directHandover: true,
    /** The sanctuary gate keeps the heavy weapons. */
    handedOver: dropSanctuaryHeavy,
  },
};
