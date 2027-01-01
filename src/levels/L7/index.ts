import { levelToolingEnabled } from '../../sim/level/levelTools';
import { labTools } from './labApi';
import { arrivingSurvivors } from '../../sim/progression/Campaign';
/**
 * Level 7 package: mission graph, layout preparation, campaign policy, the world services that exist before the
 * Mission (encounters, departure; `installWorld`) and the Mission adapter that reaches them.
 */
import { l7ExitRocket } from './data';
import { infectedHumanBite } from '../../data/infected';
import { level7Preset } from './preset';
import type { LevelController, LevelPackage } from '../../sim/level/level';
import type { Mission } from '../../sim/missions/Mission';
import { level7Rules } from './rules';
import { level7Hooks } from './hooks';
import { LevelSevenEncounters, l7Population } from './LevelSevenEncounters';
import type { LevelWorldFlags } from '../../sim/level/worldFlags';
import { storyBeat, type StoryShot } from '../../sim/missions/story';
import { LevelSevenDeparture } from './LevelSevenDeparture';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import { SimPhase, TickSlot } from '../../core/SimPhase';
import { installL7Dressing } from './dressing';
import { levelSevenMission } from './mission';
import { L7Services, l7Services } from './services';
import { levelSevenPresentation } from './presentation';
import { l7DepartureOf, l7EncountersOf } from './services';
import { adoptLiveArsenal } from '../../sim/progression/Campaign';
import { levelSevenDialogue } from './dialogue';

import { migrateL7SaveRecord, validL7SaveRecord } from './saveRecord';

/** Encounters first (reserveSlots before the AI, update in the mission phase), then the departure, each with its tick listener. */
function installWorld(world: SimWorld, carried?: readonly EntitySnapshot[]): void {
  const services = l7Services(world);
  installL7Dressing(world);
  services.encounters = new LevelSevenEncounters(world, carried);
  const ai = world.systems.infected!;
  const profile = { biteDamage: infectedHumanBite.damage, shoveTicks: infectedHumanBite.shoveTicks, meleeScale: 0 };
  ai.events.on('brains.ready', () => {
    const ids = services.encounters?.state.roster.filter(row => row.status === 'following').map(row => row.id) ?? [];
    ai.configureContactDamage(ids, profile);
  });
  world.events.on('sim.tick', () => services.encounters?.reserveSlots(), TickSlot.encounterSlots);
  world.events.on('sim.tick', () => services.encounters?.update(), SimPhase.missions);
  services.departure = new LevelSevenDeparture(world);
  services.departure.install();
  world.solids.contactGeometry.events.on('preparing', () => {
    world.solids.contactGeometry.setCourierYield(services.departure?.state.phase === 'boarding' ? { belowMs: 0.1, inputMax: 0 } : null);
  });
  world.events.on('sim.tick', () => services.departure?.update(), SimPhase.missions);
}

interface L7Retry {
  encounters: ReturnType<LevelSevenEncounters['snapshot']>;
  actors: EntitySnapshot[];
}

export class L7Controller implements LevelController {
  readonly id = 'L7';
  constructor(private readonly mission: Mission) {}
  private get services(): L7Services | undefined {
    const s = this.mission.world.levelServices.L7;
    return s instanceof L7Services ? s : undefined;
  }
  prepare(): void {
    this.services?.encounters?.prepare();
  }
  result() {
    return this.services?.departure?.result() ?? {};
  }
  /** A retry keeps the encounter progress and the alpha packs 700-714 as they are. */
  retainOnRetry(): L7Retry | undefined {
    const encounters = this.services?.encounters;
    if (!encounters) return undefined;
    return {
      encounters: encounters.snapshot(),
      actors: [...this.mission.world.entities.iterate()]
        .filter(e => e.archetype === 'infected.alpha' && e.infected && e.infected.pack >= 700 && e.infected.pack <= 714)
        .map(e => structuredClone(e)),
    };
  }
  /** The encounters' concurrent cap. */
  worldFlags(): LevelWorldFlags {
    return { population: l7Population };
  }
  /** The departure shot: the camera rides ahead of the bus, the courier's input and the HUD are held, the score resolves. */
  story(): StoryShot | null {
    const departure = this.services?.departure;
    return departure?.cinematic ? { ...storyBeat('l7-departure'), camera: departure.cameraPose(), ending: true } : null;
  }
  /** QA checkpoint loading (Mission.loadCheckpoint): half the run is taken on the way, by no objective. */
  seekCheckpoint(id: string): boolean {
    return id === 'town-edge' && this.mission.state.steps.corridor.status === 'active' && !!this.services?.encounters?.stageTownEdge();
  }
  afterSeams(retained: unknown): void {
    const r = retained as L7Retry | undefined;
    if (r) this.services?.encounters?.restoreRetry(r.encounters, r.actors);
  }
}

export const levelSeven: LevelPackage<'L7'> = {
  districtOverrides: { 'D-FAIR': { spawns: [{ anchor: 'l7-night-exit' }] } },
  tools: levelToolingEnabled ? labTools : undefined,
  dialogue: levelSevenDialogue,
  presentation: levelSevenPresentation,
  id: 'L7',
  title: 'The Ruined City',
  rules: level7Rules,
  hooks: level7Hooks,
  mission: resolve => levelSevenMission(resolve),
  installWorld: (world, carry) => installWorld(world, carry.carriedSurvivors),
  createController: (mission: Mission) => new L7Controller(mission),
  shell: {
    /** The departure shot fades to black before the hand-over. */
    fade: world => ({ dark: l7DepartureOf(world)?.fading ?? false }),
    /** The bus departure shot ends the level: once it is done (and the mission shows its result), the game hands over. */
    takeHandOver(world) {
      const departure = l7DepartureOf(world);
      if (
        departure?.state.phase !== 'done' ||
        (world.systems.missions && world.systems.missions.state.phase !== 'result') ||
        departure.handedOver
      )
        return false;
      departure.handedOver = true;
      return true;
    },
  },
  campaign: {
    saveRecord: { migrate: migrateL7SaveRecord, valid: validL7SaveRecord },
    rackSize: 4,
    /** The L6 arsenal; no assault rifle here (it is the L10 guard-tower find that takes the river-lost MG's place). */
    startRack: { LEFT: ['weapon.fire-axe'], RIGHT: ['weapon.handgun', 'weapon.army-mg', 'weapon.shotgun'] },
    rackPickups: [l7ExitRocket],
    preset: level7Preset,
    recordCompletion: (save, result) => {
      if (result.companion) save.l7Companion = structuredClone(result.companion);
    },
    carryIn: campaign => ({ aftermath: null, carriedSurvivors: arrivingSurvivors(campaign) }),
    directHandover: true,
    autoBegin: 'world',
    /** L8 receives the exact acquired arsenal (E29-AC13 / E30-AC03); the rocket launcher stays in the racks. */
    exactRacks: true,
    onLoaded: world => l7EncountersOf(world)!.prepare(),
    /** A death retry keeps the arsenal the courier holds now in the save. */
    autosave: { checkpointRestored: adoptLiveArsenal },
  },
};
