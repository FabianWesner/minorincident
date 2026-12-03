import { gameplay as districtGameplay } from './districtGameplay';
import { levelToolingEnabled } from '../../sim/level/levelTools';
import { labTools, labLayout } from './labApi';
/**
 * Level 6 "Subway" package: mission graph, campaign policy and the Mission adapter around the L6 controller
 * (LevelSixSubway).
 */
import { l6Of } from './access';
import { level6Preset } from './preset';
import type { LevelController, LevelPackage } from '../../sim/level/level';
import { l6Ticks } from './state';
import type { Mission } from '../../sim/missions/Mission';
import { level6Rules } from './rules';
import { level6Hooks } from './hooks';
import { LevelSixSubway } from './LevelSixSubway';
import { levelSixMission } from './mission';
import { isCurrentOpenGate } from './gates';
import { levelSixPresentation } from './presentation';
import { levelSixDialogue } from './dialogue';

export class L6Controller implements LevelController {
  readonly stateTicks = { l6: { obj: l6Ticks } } as const;
  readonly id = 'L6';
  constructor(
    readonly level: LevelSixSubway,
    private readonly mission: Mission,
  ) {}
  gateIsCurrent(id: number): boolean {
    const { state } = this.mission,
      l6 = state.l6;
    return isCurrentOpenGate(l6 && state.marker ? { ...l6, marker: state.marker } : undefined, id);
  }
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
  result() {
    return this.level.result();
  }
  onRestored(): void {
    this.level.restore();
  }
  worldFlags() {
    return this.level.worldFlags();
  }
}

export const levelSix: LevelPackage = {
  districtGameplay,
  tools: levelToolingEnabled ? labTools : undefined,
  lab: levelToolingEnabled ? { layout: labLayout } : undefined,
  dialogue: levelSixDialogue,
  presentation: levelSixPresentation,
  id: 'L6',
  title: 'The Subway',
  rules: level6Rules,
  hooks: level6Hooks,
  installWorld(world) {
    world.systems.infected!.events.on('human.perceiving', event => {
      if (event.type !== 'human.perceiving') return;
      const brain = world.entities.get(event.actorId)?.infected?.human;
      if (brain?.mode === 'attracted' && brain.search.completeApproach) world.systems.infected!.holdHumanSight(event.actorId);
    });
    world.systems.infected!.events.on('focus.released', event => {
      if (event.type !== 'focus.released') return;
      const brain = world.entities.get(event.actorId)?.infected?.human;
      if (!brain) return;
      brain.focusId = event.focus.id;
      if (Object.hasOwn(event.focus, 'until')) brain.focusUntil = event.focus.until;
      else delete brain.focusUntil;
    });
    world.systems.infected!.events.on('brains.ready', () => {
      const state = l6Of(world.systems.missions) ? world.systems.missions!.state.l6 : undefined;
      const npcs = world.systems.npcs!;
      npcs.civilians.residentCoverage = state?.survivors.map(row => row.id) ?? [];
      npcs.companion.followPhase = state?.phase === 'exit' ? { leadS: 0.65, paceMs: 2.2, paceWithinM: 10 } : undefined;
    });
  },
  mission: resolve => levelSixMission(resolve),
  createController: (mission: Mission) => new L6Controller(new LevelSixSubway(mission), mission),
  campaign: {
    rackSize: 3,
    /** L5's dropped rifles are survivor-only pickups, so the courier first carries the assault rifle in L7 (PO 2026-11-26). */
    startRack: { LEFT: ['weapon.fire-axe'], RIGHT: ['weapon.handgun', 'weapon.army-mg', 'weapon.shotgun'] },
    /** A deliberately unarmed save (the fists-only challenge) stays unarmed at the level boundary. */
    keepsUnarmed: true,
    preset: level6Preset,
    directHandover: true,
  },
};
