import { levelTwoPhotoSpots } from './photoSpots';
import { levelToolingEnabled } from '../../sim/level/levelTools';
import { labTools, labLayout } from './labApi';
/**
 * Level 2 "The Failed Rescue" package: mission graph, layout preparation (with the L1 aftermath), campaign policy and
 * the Mission adapter around the L2 set-piece controller (LevelTwoRescue).
 */
import { l2Dressing } from './layout';
import { l1AftermathDressing, l2BikeAnchor } from './continuity';
import { level2Preset } from './preset';
import type { LevelController, LevelPackage } from '../../sim/level/level';
import { l2Ticks } from './state';
import type { Mission } from '../../sim/missions/Mission';
import { level2Rules } from './rules';
import { level2Hooks } from './hooks';
import { LevelTwoRescue } from './LevelTwoRescue';
import { levelTwoMission } from './mission';
import { levelTwoPresentation } from './presentation';
import { levelTwoDialogue } from './dialogue';
import { l2Of } from './access';

export class L2Controller implements LevelController {
  readonly stateTicks = { l2: { obj: l2Ticks } } as const;
  readonly id = 'L2';
  readonly autoContinue = true;
  constructor(
    readonly level: LevelTwoRescue,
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
  onRestored(): void {
    this.level.restore();
  }
  worldFlags() {
    return this.level.worldFlags();
  }
  story() {
    return this.level.story();
  }
  dispose(): void {
    this.level.dispose();
  }
}

export const levelTwo: LevelPackage<'L2'> = {
  districtOverrides: { 'D-GROVE': { photoSpots: levelTwoPhotoSpots } },
  tools: levelToolingEnabled ? labTools : undefined,
  lab: levelToolingEnabled ? { layout: labLayout } : undefined,
  dialogue: levelTwoDialogue,
  presentation: levelTwoPresentation,
  id: 'L2',
  title: 'The Failed Rescue',
  prefetch: () => ({ assets: [...l2Dressing, ...l1AftermathDressing, { assetId: 'bld.clinic-annex', decay: 'burned' }] }),
  rules: level2Rules,
  /** The courier's cargo bike, left where L1 ended (or at the depot rack): rideable as in L1, optional, no parcel stop. */
  installToys: { bicycleAnchor: l2BikeAnchor },
  hooks: level2Hooks,
  installWorld(world) {
    world.systems.npcs!.events.on('civilian.noticing', event => {
      for (const witness of world.entities.iterate()) {
        if (
          witness.id === event.actorId ||
          witness.health.current <= 0 ||
          witness.hidden ||
          witness.civilian?.state !== 'flee' ||
          (witness.motion?.speed ?? 0) < 2
        )
          continue;
        world.systems.npcs!.civilians.outbreak!.offerThreat(event.actorId, witness.id);
      }
    });
    const companion = world.systems.npcs!.companion;
    companion.events.on('actor.preparing', event => {
      const actor = world.entities.get(event.actorId);
      if (actor && l2Of(world.systems.missions)?.boardCompanion(actor)) companion.hold(actor.id);
    });
  },
  mission: resolve => levelTwoMission(resolve),
  createController: (mission: Mission) => new L2Controller(new LevelTwoRescue(mission), mission),
  /** L3's assets start warming during the truck ride, ten seconds into play. */
  shell: { prefetchNextEarly: world => world.systems.missions?.state.phase === 'playing' && world.tick >= 300 },
  campaign: {
    rackSize: 2,
    /** A weapon found in an earlier level stays in every later rack (PO 2026-11-25). */
    startRack: { LEFT: ['weapon.bat'], RIGHT: [] },
    rackPickups: ['weapon.fire-axe'],
    optionalPickup: 'weapon.fire-axe',
    unlocks: ['weapon.molotov'],
    preset: level2Preset,
    carryIn: campaign => ({ aftermath: campaign?.world?.L1 ?? null }),
  },
};
