import { gameplay as districtGameplay } from './districtGameplay';
import { levelToolingEnabled } from '../../sim/level/levelTools';
import { labTools } from './labApi';
/**
 * Level 9 crash package: mission graph, campaign policy and the Mission adapter around the L9 controller
 * (LevelNineCrash).
 */
import { l9Course } from './data';
import { installHatchCombat } from './hatchCombat';
import { installNpcSystems } from '../../sim/root/npcSystems';
import { level9Preset } from './preset';
import type { LevelController, LevelPackage, LevelVehiclePolicy, SnapshotSeam } from '../../sim/level/level';
import type { Mission } from '../../sim/missions/Mission';
import { level9Rules } from './rules';
import { level9Hooks } from './hooks';
import { LevelNineCrash } from './LevelNineCrash';
import { levelNineMission } from './mission';
import { commitCrossingHandover } from './crossingHandover';
import { l9CrashRecord } from './save';
import { validCrossingHandover } from './handoverSave';
import { l9Of } from './access';
import { levelNinePresentation } from './presentation';
import { levelNineDialogue } from './dialogue';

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
    afterDrive: () => this.level.driving.poseHatch(),
    exitFinishes: id => {
      const evac = this.level.driving.state;
      return evac.roster.includes(id) && evac.evacuationAt !== null;
    },
    install: (id, on) => this.level.durability.install(id, on),
    pushingProps: car => this.level.durability.pushingProps(car),
    afterProps: () => this.level.durability.afterProps(),
    canDriveAtZero: car => this.level.durability.canDriveAtZero(car),
    exitBlocked: car => this.level.durability.exitBlocked(car),
    destroyed: car => this.level.durability.destroyed(car),
    beforePhysics: car => this.level.durability.beforePhysics(car),
    absorbCrash: car => this.level.durability.absorbCrash(car),
    permitsBoarding: car => this.level.durability.permitsBoarding(car),
    contactImpulse: (car, impulse) => this.level.durability.contactImpulse(car, impulse),
    releasedBoarder: (car, target, side, boarder) => this.level.durability.releasedBoarder(car, target, side, boarder),
    clearObstacle: (car, obstacle) => this.level.durability.clearObstacle(car, obstacle),
    speedShare: car => this.level.durability.speedShare(car),
    damageState: car => this.level.durability.damageState(car),
  };
  prepare(): void {
    this.level.prepare();
    this.level.syncVehicleData();
  }
  begin(): void {
    this.level.begin();
  }
  update(): void {
    this.level.update();
    this.level.syncVehicleData();
  }
  end(): void {
    this.level.end();
  }
  onRestored(): void {
    this.level.rebuild();
    this.level.syncVehicleData();
  }
  story() {
    return this.level.story();
  }
  seams(): Record<string, SnapshotSeam> {
    return { l9: this.level };
  }
  stateSnapshot(): Record<string, unknown> {
    return { l9: structuredClone(this.level.state) };
  }
}

export const levelNine: LevelPackage = {
  districtGameplay,
  tools: levelToolingEnabled ? labTools : undefined,
  dialogue: levelNineDialogue,
  presentation: levelNinePresentation,
  id: 'L9',
  title: 'The Crossing',
  rules: level9Rules,
  hooks: level9Hooks,
  installPopulation(world) {
    installNpcSystems(world);
    world.systems.npcs!.companion.forceSafe = true;
  },
  installWorld(world) {
    installHatchCombat(world);
    world.systems.npcs!.events.on('actor.grounding', event => {
      if (event.type !== 'actor.grounding') return;
      const actor = world.entities.get(event.actorId);
      if (actor && l9Of(world.systems.missions)?.driving.ownsPose(actor)) world.systems.npcs!.holdGrounding(actor.id);
    });
    world.systems.player!.observations.on('respawn.preparing', () => {
      const l9 = l9Of(world.systems.missions);
      if (l9?.state.phase !== 'driving' || world.systems.vehicles?.active == null) return;
      l9.driving.safeBridgeStart(true);
      l9.driving.poseHatch();
      world.physics.playerCollider!.setEnabled(false);
      world.systems.player!.completeRespawnPlacement();
    });
    world.systems.npcs!.events.on('civilian.hidden', event => {
      if (event.type !== 'civilian.hidden') return;
      const driving = l9Of(world.systems.missions)?.driving,
        actor = world.entities.get(event.actorId);
      if (actor?.civilian?.state === 'grabbed' && driving?.state.roster.includes(actor.id))
        world.systems.npcs!.civilians.outbreak!.steps.stepHeld(actor.id);
    });
    world.systems.infected!.events.on('brains.ready', () => {
      const outbreak = world.systems.npcs?.civilians.outbreak;
      if (!outbreak) return;
      outbreak.selfRescueWindows.clear();
      const state = l9Of(world.systems.missions)?.driving.state;
      if (!state || state.evacuationAt === null) return;
      const window = { opensAtTick: state.evacuationAt + l9Course.evacuation.doorWaitTicks, heldTicks: 180 };
      for (const id of state.roster) if (!state.evacuated.includes(id)) outbreak.selfRescueWindows.set(id, window);
    });
    const chunks = world.systems.chunks;
    chunks?.events.on('preparing', () => {
      const point = l9Of(world.systems.missions)?.driving.busSupport();
      if (point) chunks.supportPoints.set('bus', point);
      else chunks.supportPoints.delete('bus');
    });
  },
  mission: resolve => levelNineMission(resolve),
  createController: (mission: Mission) => new L9Controller(new LevelNineCrash(mission), mission),
  /** The APC repair is an interact action outside the shared interactables. */
  shell: { touchInteract: world => l9Of(world.systems.missions)?.driving.canRepair() === true },
  campaign: {
    rackSize: 4,
    startRack: { LEFT: ['weapon.fire-axe'], RIGHT: ['weapon.handgun', 'weapon.army-mg', 'weapon.shotgun', 'weapon.assault-rifle'] },
    preset: level9Preset,
    /** The crossing starts on the road once the view is ready (no briefing). */
    autoBegin: 'view',
    /** Every crash beat refreshes the live crash record. */
    autosave: { signal: name => name.startsWith('l9.') },
    /** The L8 transport (APC + occupants) is restored only after the crossing's props and lamps exist. */
    reservedIds: campaign =>
      campaign?.transport ? [campaign.transport.vehicle.id, ...campaign.transport.occupants.map(e => e.id)] : undefined,
    completed: (save, world) => {
      commitCrossingHandover(save, world);
      return true;
    },
    directHandover: true,
    saveRecord: l9CrashRecord,
    validSave: validCrossingHandover,
    /** The crash took the arsenal: the committed hand-over keeps it as history. */
    lostWeapons: save => (save.crossingHandover ? (save.crossingHandover.lostWeapons ?? []) : undefined),
    resumable: save => !!save.l9Crash && !save.crossingHandover,
    /** The live crash record while the courier is alive and the crossing is not committed yet. */
    liveSave(save, world) {
      const crash = l9Of(world.systems.missions);
      if ((world.entities.get(1)?.health.current ?? 0) > 0 && crash && !save.crossingHandover) save.l9Crash = crash.save();
    },
  },
};
