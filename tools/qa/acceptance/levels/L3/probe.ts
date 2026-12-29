/** L3 sim-observer probe: the squad at the fallback and at the army line, and its losses. */
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import { l3 } from '../../../../../src/levels/L3/data';
import type { LevelProbe, ProbeContext } from '../probe';

export class L3Probe implements LevelProbe {
  private initialSquad: number | null = null;
  private armySquad: number | null = null;

  storyPhase(world: SimWorld): string | undefined {
    return world.systems.missions!.state.l3?.phase;
  }
  controllerPhase(world: SimWorld): string | undefined {
    return world.systems.missions!.state.l3?.phase;
  }
  installThreat({ world }: ProbeContext): void {
    world.events.on('l3.fallback', e => {
      if (e.type === 'l3.fallback') this.initialSquad = e.squad.length;
    });
  }
  observeThreat(world: SimWorld): void {
    if (this.armySquad === null && world.entities.get(1)!.transform.x >= l3.map.zoneX)
      this.armySquad = world.systems.missions!.state.l3!.squad.length;
  }
  threatReceipt(world: SimWorld) {
    return {
      l3Squad: {
        initial: this.initialSquad,
        army: this.armySquad,
        losses: world.systems.missions!.state.l3!.lost.map(q => ({ ...q })),
      } as {
        initial: number | null;
        army: number | null;
        losses: { id: number; cause: string; tick: number }[];
      },
    };
  }
}
