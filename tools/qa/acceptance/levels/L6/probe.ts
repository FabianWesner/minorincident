import { countFollowerAlarms } from '../probe';
/** L6 sim-observer probe: damage taken in the retreat, straggler prompts, shelter residents outside the escort, the
 * escort route and the admission/hatch ledgers. */
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import type { EntitySnapshot, GameEvent } from '../../../../../src/sim/world/types';
import type { L6State } from '../../../../../src/levels/L6/state';
import { type LevelProbe, type ProbeContext } from '../probe';

export class L6Probe implements LevelProbe {
  readonly escortPath = [
    { x: 0, z: 4 },
    { x: 6, z: 15 },
    { x: 25, z: 15 },
    { x: 246, z: 15 },
    { x: 273, z: 15 },
  ];
  private retreatDamage = 0;

  storyPhase(world: SimWorld): string | undefined {
    return world.systems.missions!.state.l6?.phase;
  }
  controllerPhase(world: SimWorld): string | undefined {
    return world.systems.missions!.state.l6?.phase;
  }
  onEvent(world: SimWorld, event: GameEvent): void {
    if (event.type === 'player.damaged' && world.systems.missions?.state.l6?.phase === 'retreat') this.retreatDamage += event.amount;
  }
  acceptance() {
    return { l6RetreatDamage: this.retreatDamage };
  }
  installThreat(ctx: ProbeContext): void {
    countFollowerAlarms(ctx);
    ctx.world.events.on('l6.straggler', () => {
      ctx.prompts.wait++;
    });
  }
  /** A shelter resident that is not following is outside the escort. */
  followerExcluded(world: SimWorld, e: EntitySnapshot): boolean {
    const shelterResident = world.systems.missions!.state.l6?.survivors.find(r => r.id === e.id);
    return !!shelterResident && shelterResident.status !== 'following';
  }
  /** Somebody still walking out through a doorway is measured from its outer side, as in L8: he counts, by the way he is about to take. */
  authoredRoute(world: SimWorld, e: EntitySnapshot): { authored: never[]; entrance?: { ox: number; oz: number } } {
    const doorways = Object.values(world.systems.missions!.state.l6?.doorways ?? {});
    return { authored: [], entrance: e.emerging ? doorways.find(way => way.walking?.some(q => q.id === e.id)) : undefined };
  }
  threatReceipt(world: SimWorld): { l6Admissions?: { spawns: L6State['spawnLog']; hatches: NonNullable<L6State['entries']> } } {
    const l6 = world.systems.missions!.state.l6;
    return l6 ? { l6Admissions: { spawns: structuredClone(l6.spawnLog), hatches: structuredClone(l6.entries ?? []) } } : {};
  }
}
