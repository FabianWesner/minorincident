import { countFollowerAlarms } from './alarms';
/** L7 sim-observer probe: the departure/encounter controller phase, follower alarm prompts, the escort route and the
 * evacuees whose pace is reported. */
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import { l7DepartureOf, l7EncountersOf } from '../../../../../src/levels/L7/services';
import { type LevelProbe, type ProbeContext } from '../probe';

export class L7Probe implements LevelProbe {
  fixtureActorId(world: SimWorld, index: number): number | undefined {
    return l7EncountersOf(world)?.state.roster[index]?.id;
  }
  readonly escortPath = [
    { x: 259, z: 15 },
    { x: 88, z: 15 },
    { x: 88, z: 46 },
    { x: -30, z: 47 },
    { x: -36, z: 47 },
    { x: -36, z: 41.7 },
    { x: -50, z: 41.7 },
    { x: -50, z: 47 },
    { x: -74, z: 47 },
  ];
  readonly followerPace = { phase: 'phase/encounters', ids: [60, 63] };

  /** Encounter and departure controller state (null on other levels). */
  capture(world: SimWorld) {
    return {
      l7: structuredClone(l7EncountersOf(world)?.state ?? null),
      departure: l7DepartureOf(world)
        ? { ...structuredClone(l7DepartureOf(world)!.state), boarded: [...l7DepartureOf(world)!.boarded] }
        : null,
    };
  }

  controllerPhase(world: SimWorld): string | undefined {
    return l7DepartureOf(world)!.state.phase === 'waiting'
      ? l7EncountersOf(world)!.state.started
        ? 'encounters'
        : 'pickup'
      : l7DepartureOf(world)!.state.phase;
  }
  installThreat(ctx: ProbeContext): void {
    countFollowerAlarms(ctx);
  }
}
