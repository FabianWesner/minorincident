import { installAlphaAcquisition } from './alphaAcquisition';
import { levelToolingEnabled } from '../../sim/level/levelTools';
import { labTools, labLayout } from './labApi';
/**
 * Level 5 "Aftermath" package: mission graph, layout preparation, campaign policy and the Mission adapter around the
 * L5 controller (LevelFiveAftermath).
 */
import { levelFiveLayouts, l5Dressing, l5ShellAssets, retiresAftermathPlacement } from './aftermathLayout';
import { level5Preset } from './preset';
import type { LevelController, LevelPackage } from '../../sim/level/level';
import { l5Ticks } from './state';
import type { Mission } from '../../sim/missions/Mission';
import { level5Rules } from './rules';
import { level5Hooks } from './hooks';
import { LevelFiveAftermath } from './LevelFiveAftermath';
import { levelFiveMission } from './mission';
import { levelFivePresentation } from './presentation';
import { levelFiveDialogue } from './dialogue';
import { l5Of } from './access';
import { l5 } from './data';
import { migrateL5SaveRecord, validL5Handover, validL5Save } from './saveRecord';

export class L5Controller implements LevelController {
  readonly stateTicks = { l5: { obj: l5Ticks } } as const;
  readonly id = 'L5';
  readonly autoContinue = true;
  constructor(
    readonly level: LevelFiveAftermath,
    private readonly mission: Mission,
  ) {}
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
  onRestored(): void {
    this.level.restore();
  }
  story() {
    return this.level.story();
  }
  worldFlags() {
    return this.level.worldFlags();
  }
}

export const levelFive: LevelPackage<'L5'> = {
  aftermathLayout: { prepare: levelFiveLayouts, retires: retiresAftermathPlacement, shellAssets: l5ShellAssets },
  tools: levelToolingEnabled ? labTools : undefined,
  lab: levelToolingEnabled ? { layout: labLayout } : undefined,
  dialogue: levelFiveDialogue,
  presentation: levelFivePresentation,
  id: 'L5',
  title: 'Aftermath',
  prefetch: () => ({
    assets: [...l5Dressing, { assetId: 'decay.collapsed-facade' }, { assetId: 'decay.broken-glass' }],
    placementDecay: Object.fromEntries(l5ShellAssets.map(id => [id, 'w5'])),
  }),
  rules: level5Rules,
  hooks: level5Hooks,
  installWorld(world) {
    installAlphaAcquisition(world);
    world.systems.npcs!.events.on('civilian.sheltered', event => {
      if (event.type !== 'civilian.sheltered') return;
      if (l5Of(world.systems.missions) && world.systems.missions?.state.l5?.stationIds.includes(event.actorId))
        world.systems.npcs!.civilians.outbreak!.steps.followRoutine(event.actorId);
    });
    const contact = world.solids.contactGeometry;
    const contacts = new Set<number>();
    const queueMode = {
      radiusM: 0,
      spineHalfM: 0.4,
      waitingShiftMs: Infinity,
      waitingTurnRadS: 0,
      courierYield: { belowMs: 0.1, inputMax: Infinity },
      contacts,
    };
    contact.events.on('preparing', () => {
      const queue = !!world.systems.missions?.state.l5?.metroAt;
      contacts.clear();
      if (queue) for (const actor of world.entities.iterate()) if (actor.companion) contacts.add(actor.id);
      contact.setCompanionQueue(queue ? queueMode : null);
    });
  },
  mission: resolve => levelFiveMission(resolve),
  createController: (mission: Mission) => new L5Controller(new LevelFiveAftermath(mission), mission),
  shell: {
    /** The cellar exit dips to black (slow fade out) and clears on the street (slow fade in). */
    fade: world => ({ dark: l5Of(world.systems.missions)?.fading ?? false, outS: l5.emerge.fadeOutS, inS: l5.emerge.fadeInS }),
  },
  campaign: {
    saveRecord: { migrate: migrateL5SaveRecord, valid: validL5Save },
    validSave: validL5Handover,
    rackSize: 3,
    startRack: { LEFT: ['weapon.fire-axe'], RIGHT: ['weapon.handgun', 'weapon.army-mg'] },
    rackPickups: ['weapon.shotgun'],
    preset: level5Preset,
    /** The survivors who reached the Metro station, the station's occupants and the rescued people, handed over to L6. */
    recordCompletion: (save, result) => {
      save.survivors = [...(result.survivors ?? [])];
      save.stationOccupants = structuredClone(result.stationOccupants);
      save.rescuedSurvivors = structuredClone(result.rescuedSurvivors);
    },
    exactRacks: true,
  },
};
