import { countFollowerAlarms } from '../../followerAlarms';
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

import assert from 'node:assert/strict';
import { loadLevel } from '../../../../sim-runner/load';
import { SimObserver } from '../../../accept/observer';

/** Regression for stale requested velocity and paused-story escort accounting. */
export async function verifyFixtures(): Promise<void> {
const world = await loadLevel('L7', 1, undefined, 0, { quality: 'low' });
  try {
    // A blocked courier retains an old movement request. Only real position
    // changes can qualify escort walking or suppress stationary-wait time.
    world.update = () => {
      world.tick++;
  };
    const player = world.entities.get(1)!,
      follower = world.entities.get(new L7Probe().fixtureActorId(world, 0)!)!;
    player.survivor!.velocity.x = 4.5;
    follower.transform.x = player.transform.x - 12;
    follower.civilian!.state = 'calm';
    follower.motion = { velocity: { x: 4.4, z: 0 }, speed: 4.4, moving: true, distance: 0 };
    const observer = new SimObserver(world, 'L7', { acceptance: false, quality: 'low' });
    for (let i = 0; i < 60; i++) world.update();
    const first = observer.finishThreat();
    assert(
      first.phases.every(p => p.followerSpeeds.length === 0),
      'stale requested velocity is not walking',
    );
    assert.equal(first.followerWait.stationaryFarTicks, 60, 'physically stationary waiting is measured');
    world.storyLock = { scripted: null, skip: false };
    for (let i = 0; i < 60; i++) world.update();
    assert.equal(
      observer.finishThreat().followerWait.escortTicks,
      first.followerWait.escortTicks,
      'cinematics are outside the escort clock',
    );
  } finally {
    world.dispose();
  }
}
