import { type LevelWorldFlags } from '../../sim/level/worldFlags';
import { gameplay as districtGameplay } from './districtGameplay';
import { levelToolingEnabled } from '../../sim/level/levelTools';
import { labTools } from './labApi';
/**
 * Level 9 crash package: mission graph, campaign policy and the Mission adapter around the L9 controller
 * (LevelNineCrash).
 */
import { l9Course, onRoute } from './data';
import { emptyInput } from '../../core/InputFrame';
import { installHatchCombat } from './hatchCombat';
import { installNpcSystems } from '../../sim/root/npcSystems';
import { level9Preset } from './preset';
import type { LevelController, LevelPackage, LevelVehiclePolicy, SnapshotSeam } from '../../sim/level/level';
import type { Mission } from '../../sim/missions/Mission';
import { level9Rules } from './rules';
import { level9Hooks } from './hooks';
import { LevelNineCrash } from './LevelNineCrash';
import { levelNineMission } from './mission';
import { commitCrossingHandover, livingPassengers } from './crossingHandover';
import { l9CrashRecord } from './save';
import { validCrossingHandover } from './handoverSave';
import { l9Of } from './access';
import { levelNinePresentation } from './presentation';
import { levelNineDialogue } from './dialogue';
import { crossingVehiclePolicy } from './durability';
import { vehicleTraits } from '../../data/vehicles';

export class L9Controller implements LevelController {
  readonly id = 'L9';
  readonly vehicles: LevelVehiclePolicy = {
    ...crossingVehiclePolicy(
      () => this.level.durability,
      car =>
        car.entity.id === this.level.driving.state.busId
          ? 3
          : car.entity.id === this.level.state.carId
            ? this.level.durability.speedScale(car)
            : undefined,
    ),
    owns: id => id === this.level.state.carId,
    stagedTiltCapRadians: id => (id === this.level.state.carId ? (20 * Math.PI) / 180 : undefined),
    engineSoundCadence: id => (id === this.level.state.carId ? 6 : undefined),
    passengerExitSearchDepth: id =>
      id === this.level.state.carId &&
      this.level.driving.state.evacuationAt !== null &&
      this.level.driving.state.evacuationAt !== undefined &&
      !this.level.driving.state.evacuationDone
        ? 8
        : undefined,
    boost: id => this.level.driving.boosting(id),
    held: id => this.level.driving.holding(id),
    scriptedRam: id => id === this.level.driving.state.busId,
    afterDrive: () => this.level.driving.poseHatch(),
    exitFinishes: id => {
      const evac = this.level.driving.state;
      return evac.roster.includes(id) && evac.evacuationAt !== null;
    },
  };
  constructor(
    readonly level: LevelNineCrash,
    private readonly mission: Mission,
  ) {}
  worldFlags(): LevelWorldFlags {
    return { population: { levelCap: this.level.populationCap } };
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
  /**
   * QA checkpoint loading (Mission.loadCheckpoint): the drive's checkpoints come from APC progress, not objectives. Stage the APC
   * just before each trigger in course order (rail, evacuation ring, end of the hand-off countdown, bridge deck) and let the
   * level's own update take the checkpoint, so the snapshot holds the same state as a driven run.
   */
  seekCheckpoint(id: string): boolean {
    const order = ['mid-crossing', 'evac-point', 'bridge', 'outskirts-approach'],
      target = order.indexOf(id);
    const w = this.mission.world,
      level = this.level,
      driving = level.driving;
    if (target < 0 || level.state.phase !== 'driving') return false;
    if (w.systems.vehicles!.active !== level.state.carId) {
      w.systems.vehicles!.active = level.state.carId;
      w.entities.get(level.state.carId)!.vehicle!.driver = 1;
      w.systems.vehicles!.rebuild();
    }
    const reached = (cp: string) => driving.state.checkpoints.includes(cp) || this.mission.state.checkpoint === cp;
    const stage = (x: number, z: number) => {
      driving.placeVehicle(driving.car, x, z, 0);
      const player = w.entities.get(1)!;
      Object.assign(player.transform, { x, z });
      w.physics.playerBody!.setTranslation(player.transform, true);
    };
    const play = (cp: string, ticks: number) => {
      for (let t = 0; t < ticks && !reached(cp); t++) {
        w.applyInput({ ...emptyInput(), brake: true }, 'keyboard');
        w.update();
      }
    };
    for (const [i, cp] of order.entries()) {
      if (i > target) break;
      if (reached(cp)) continue;
      if (cp === 'mid-crossing') stage(l9Course.railX + 2, onRoute('road', l9Course.railX + 2));
      else if (cp === 'evac-point') stage(l9Course.evacuation.x, l9Course.evacuation.z);
      // The hand-off countdown is the only wait before the bridge checkpoint: its clock is moved to zero.
      else if (cp === 'bridge' && driving.state.evacuationAt !== null) driving.state.evacuationAt -= l9Course.evacuation.defendTicks;
      else if (cp === 'outskirts-approach') stage(l9Course.bridge.x + 1, l9Course.bridge.z);
      play(cp, 120);
    }
    return true;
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
  /** P3-8: 'Survivors out' counts the evacuees who reached the trucks alive (the HUD's "n/n survivors at the trucks"); the
   *  shared counter only sees civilian.saved rescues, which the crossing never raises. */
  result() {
    const evacuated = this.level.state.driving?.evacuated ?? [];
    return { rescued: livingPassengers(evacuated, id => this.mission.world.getEntity(id) ?? undefined).length };
  }
}

export const levelNine: LevelPackage<'L9'> = {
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
    admitsZeroHealthTransportActor: actor =>
      !!vehicleTraits(actor.archetype)?.armoured && actor.vehicle?.floor === true && actor.health.current === 0,
    finaleContribution: save => save.crossingHandover?.shelteredPassengers,
    rackSize: 4,
    startRack: { LEFT: ['weapon.fire-axe'], RIGHT: ['weapon.handgun', 'weapon.army-mg', 'weapon.shotgun'] },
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
