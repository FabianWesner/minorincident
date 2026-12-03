import { gameplay as districtGameplay } from './districtGameplay';
import { levelToolingEnabled } from '../../sim/level/levelTools';
import { labTools, labLayout } from './labApi';
/**
 * Level 1 "Stop the Outbreak" package: mission graph, layout preparation, campaign policy and the Mission adapter
 * around the L1 story controller (LevelOneOutbreak).
 */
import type { LevelController, LevelPackage } from '../../sim/level/level';
import { prepareForecourt, forecourtHumanBrain } from './forecourt';
import { l1Ticks } from './state';
import type { Mission } from '../../sim/missions/Mission';
import { level1Rules } from './rules';
import { level1Hooks } from './hooks';
import { LevelOneOutbreak } from './LevelOneOutbreak';
import { levelOneMission } from './mission';
import { levelOnePresentation } from './presentation';
import { captureL1Aftermath, l1AftermathRecord } from './aftermath';
import { levelOneDialogue } from './dialogue';

export class L1Controller implements LevelController {
  readonly stateTicks = { l1: { obj: l1Ticks } } as const;
  readonly id = 'L1';
  constructor(readonly level: LevelOneOutbreak) {}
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
  /** The scripted gap before the infected exit has no objective; a checkpoint walk fast-forwards it. */
  fastForwardGap(): boolean {
    return this.level.advance();
  }
  radioTicks(): number {
    return 240;
  }
  noteCivilian(kind: 'turned' | 'escaped', id: number): void {
    if (kind === 'turned') this.level.noteTurned(id);
    else this.level.noteEscaped(id);
  }
  result() {
    return this.level.result();
  }
  worldFlags() {
    return this.level.worldFlags();
  }
  story() {
    return this.level.storyShot();
  }
  /** E19 PO 10-07: a death in L1 keeps the live world. */
  keepsWorldOnDeath(): boolean {
    return true;
  }
  onEntitiesRestored(): void {
    this.level.restore();
  }
}

export const levelOne: LevelPackage = {
  districtGameplay,
  tools: levelToolingEnabled ? labTools : undefined,
  lab: levelToolingEnabled ? { layout: labLayout } : undefined,
  dialogue: levelOneDialogue,
  presentation: levelOnePresentation,
  id: 'L1',
  title: 'Special Delivery',
  /** The courier starts with the bat at most: only the early melee view models are warmed. */
  prefetch: () => ({ assets: [], actions: ['weapon.bat', 'weapon.crowbar', 'weapon.machete'] }),
  rules: level1Rules,
  populationLandmarks: { garage: 'garage-door', lab: 'lab-door', fireStation: 'fire-bay-door' },
  populationRoutineAnchors: { walk: 'l1/walk', look: 'l1/look' },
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
  installToys: { bicycleAnchor: 'bike-start', bicycleParkingAnchor: 'parcel-door' },
  hooks: level1Hooks,
  installWorld(world) {
    const ai = world.systems.infected!;
    ai.events.on('brains.ready', () => prepareForecourt(ai, world.entities.get(1)!.transform));
    ai.events.on('human.ready', event => {
      if (event.type !== 'human.ready') return;
      const actor = world.entities.get(event.actorId);
      if (actor && forecourtHumanBrain(world, actor)) ai.holdBrain(actor.id);
    });
  },
  mission: resolve => levelOneMission(resolve),
  createController: (mission: Mission) => new L1Controller(new LevelOneOutbreak(mission)),
  campaign: {
    rackSize: 1,
    startRack: { LEFT: [], RIGHT: [] },
    rackPickups: ['weapon.bat'],
    /** The baseball bat found in the garage is the permanent unlock, not a choice. */
    unlocks: ['weapon.bat'],
    startsUnarmed: true,
    /** What the run left behind in the town, for L2. */
    recordCompletion: (save, _result, world) => {
      save.world = { ...save.world, L1: captureL1Aftermath(world) };
    },
    saveRecord: l1AftermathRecord,
  },
};
