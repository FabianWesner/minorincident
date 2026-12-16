import { continueAllyStep } from '../../sim/outbreak/Allies';
import { levelToolingEnabled } from '../../sim/level/levelTools';
import { labTools, labLayout } from './labApi';
/**
 * Level 3 "The Police Collapse" package: mission graph, layout preparation, campaign policy and the Mission adapter
 * around the L3 controller (LevelThreeCollapse).
 */
import { l3 } from './data';
import { allyTactics } from '../../data/allyCombat';
import { l3Of } from './access';
import { infectedHumanBite } from '../../data/infected';
import { l3Dressing } from './layout';
import { level3Preset } from './preset';
import type { LevelController, LevelPackage } from '../../sim/level/level';
import { l3Ticks } from './state';
import type { Mission } from '../../sim/missions/Mission';
import { level3Rules } from './rules';
import { level3Hooks } from './hooks';
import { LevelThreeCollapse } from './LevelThreeCollapse';
import { levelThreeMission } from './mission';
import { levelThreePresentation } from './presentation';
import { levelThreeDialogue } from './dialogue';

export class L3Controller implements LevelController {
  readonly stateTicks = { l3: { obj: l3Ticks } } as const;
  readonly id = 'L3';
  readonly autoContinue = true;
  constructor(
    readonly level: LevelThreeCollapse,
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
    return { population: { levelCap: l3.density.caps, strict: true } };
  }
  dispose(): void {
    this.level.dispose();
  }
}

export const levelThree: LevelPackage<'L3'> = {
  staticBakeDistricts: ['D-CORRIDOR'],
  tools: levelToolingEnabled ? labTools : undefined,
  lab: levelToolingEnabled ? { layout: labLayout } : undefined,
  dialogue: levelThreeDialogue,
  presentation: levelThreePresentation,
  id: 'L3',
  title: 'The Police Collapse',
  prefetch: () => ({ assets: [...l3Dressing, { assetId: 'decay.broken-glass' }] }),
  rules: level3Rules,
  hooks: level3Hooks,
  installWorld: world => {
    const npcs = world.systems.npcs!;
    const aimWhileFollowing = (actorId: number) => {
      if (world.entities.get(actorId)?.civilian?.ally?.follow) npcs.holdFacing(actorId);
    };
    npcs.events.on('ally.preparing', event => aimWhileFollowing(event.actorId));
    npcs.events.on('ally.aiming', event => aimWhileFollowing(event.actorId));
    world.systems.npcs!.events.on('civilian.ready', event => {
      if (event.type !== 'civilian.ready') return;
      if (l3Of(world.systems.missions)?.s.waitingIds?.includes(event.actorId))
        world.systems.npcs!.civilians.outbreak!.steps.followRoutine(event.actorId);
    });
    installRetreatContact(world);
    const ai = world.systems.infected!;
    ai.setFarBrainCadence(6);
    world.systems.npcs!.civilians.heldFightTicks.officer = 0;
    let officerStepMs = 0;
    npcs.orderEvents.on('ally.orders.preparing', event => {
      const actor = world.entities.get(event.actorId);
      if (
        actor?.civilian?.ally?.role === 'officer' &&
        continueAllyStep(world, actor, officerStepMs, event.inFormation, event.shooter)
      )
        npcs.completeAllyOrders(event.actorId);
    });
    const coveredRuns = [{ leaderAfterX: l3.finale.passX, actorBeforeX: l3.map.zoneX, stopM: 0.5 }];
    const profile = { biteDamage: infectedHumanBite.damage, shoveTicks: infectedHumanBite.shoveTicks, meleeScale: 1 };
    ai.events.on('brains.ready', () => {
      ai.configureContactDamage(world.systems.missions?.state.l3?.squad.map(member => member.id) ?? [], profile);
      const state = l3Of(world.systems.missions)?.s;
      officerStepMs = state && state.phase !== 'corridor' ? allyTactics.officer.stepMs : 0;
      world.systems.npcs!.civilians.coveredRuns = state ? coveredRuns : [];
    });
  },
  mission: resolve => levelThreeMission(resolve),
  createController: (mission: Mission) => new L3Controller(new LevelThreeCollapse(mission), mission),
  campaign: {
    rackSize: 2,
    /** One weapon per type: the L2 fire axe replaced the bat (Engine 3's axe, named in the briefing). */
    startRack: { LEFT: ['weapon.fire-axe'], RIGHT: [] },
    rackPickups: ['weapon.handgun'],
    /** The handgun from the armory is carried on (the next level starts with it). */
    unlocks: ['weapon.handgun'],
    unlocksUpgradeFamilies: ['vehicle'],
    preset: level3Preset,
  },
};
import { installRetreatContact } from './retreatContact';
