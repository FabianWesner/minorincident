import { levelToolingEnabled } from '../../sim/level/levelTools';
import { labTools, labLayout } from './labApi';
/**
 * Level 4 "The Safe City Falls" package: mission graph, layout preparation, campaign policy and the Mission adapter
 * around the L4 controller (LevelFourWar).
 */
import { installApproachOrders } from './approachOrders';
import { installMovingContact } from './movingContact';
import { dist } from '../../core/maths';
import { l4Of } from './access';
import { warmL4Alarm } from './l4AlarmWarmup';
import { l4Dressing } from './layout';
import { level4Preset } from './preset';
import type { LevelController, LevelPackage } from '../../sim/level/level';
import { l4Ticks } from './state';
import type { Mission } from '../../sim/missions/Mission';
import { level4Rules } from './rules';
import { level4Hooks } from './hooks';
import { LevelFourWar } from './LevelFourWar';
import { levelFourMission } from './mission';
import { levelFourPresentation } from './presentation';
import { levelFourDialogue } from './dialogue';

export class L4Controller implements LevelController {
  readonly stateTicks = { l4: { obj: l4Ticks } } as const;
  readonly id = 'L4';
  readonly autoContinue = true;
  constructor(
    readonly level: LevelFourWar,
    private readonly mission: Mission,
  ) {}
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
  onRestored(): void {
    this.level.restore();
  }
  worldFlags() {
    return this.level.worldFlags();
  }
  story() {
    return this.level.story();
  }
}

export const levelFour: LevelPackage = {
  tools: levelToolingEnabled ? labTools : undefined,
  lab: levelToolingEnabled ? { layout: labLayout } : undefined,
  dialogue: levelFourDialogue,
  presentation: levelFourPresentation,
  id: 'L4',
  title: 'The Safe City Falls',
  prefetch: () => ({ assets: l4Dressing }),
  rules: level4Rules,
  populationLandmarks: { garage: 'garage-door', lab: 'lab-door', fireStation: 'fire-bay-door' },
  populationClearAnchors: [
    'bike-start',
    'parcel-counter',
    'parcel-door',
    'lab-bike-rack',
    'lab-gate',
    'lab-door',
    'garage-door',
    'garage-bat',
    'fire-bay-door',
    'fire-bay-trigger',
    'carwash-start',
  ],
  hooks: level4Hooks,
  installWorld(world) {
    world.systems.infected!.events.on('human.perceiving', event => {
      if (event.type !== 'human.perceiving') return;
      const brain = world.entities.get(event.actorId)?.infected?.human;
      if (brain?.mode === 'attracted' && brain.search.completeApproach && brain.focusId === 1 && world.tick < (brain.focusUntil ?? 0))
        world.systems.infected!.holdHumanSight(event.actorId);
    });
    world.systems.infected!.buildWideGrid(0.7);
    world.systems.npcs!.events.on('ally.travel.ready', event => {
      if (event.type !== 'ally.travel.ready') return;
      const actor = world.entities.get(event.actorId),
        ally = actor?.civilian?.ally;
      if (actor && ally?.run && dist(actor.transform, ally.run) <= 0.35) ally.run = null;
    });
    installMovingContact(world);
    installApproachOrders(world);
    world.solids.contactGeometry.events.on('preparing', () => {
      const phase = l4Of(world.systems.missions) && world.systems.missions!.state.l4?.phase;
      world.solids.contactGeometry.courierDetourRadiusM = phase === 'war' || phase === 'collapse' ? 2.5 : 0;
    });
  },
  mission: resolve => levelFourMission(resolve),
  createController: (mission: Mission) => new L4Controller(new LevelFourWar(mission), mission),
  /** The alarm runs once per page in a scratch world behind the loading card (JIT warm-up, see l4AlarmWarmup.ts). */
  shell: { warmup: warmL4Alarm },
  campaign: {
    rackSize: 3,
    startRack: { LEFT: ['weapon.fire-axe'], RIGHT: ['weapon.handgun'] },
    rackPickups: ['weapon.army-mg'],
    unlocks: ['weapon.army-mg', 'weapon.rocket-launcher', 'weapon.pipe-bomb'],
    preset: level4Preset,
    /** The safe-space doorway actually used, with the outward heading for the L5 return. */
    recordCompletion: (save, _result, world) => {
      save.shelterEntry = structuredClone(world.systems.progression?.campaign?.shelterEntry);
    },
    exactRacks: true,
  },
};
