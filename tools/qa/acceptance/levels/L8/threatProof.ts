/** Owns the level's threat audit counterexamples and policy contract checks. */
import { proofWorld } from '../../../threat/proof-world';
import { installKitingPolicy } from '../../../threat/kiting';

import { emptyInput } from '../../../../../src/core/InputFrame';

import assert from 'node:assert/strict';

import type { GameEvent } from '../../../../../src/sim/world/types';

import { EventBus } from '../../../../../src/core/EventBus';

export function proveThreat(): void {
  {
    const receipt = { kitingSeconds: 0, attacks: 0, attacksPerMinute: 0, samples: 0 };
    const active = [25, 26, 27].map(x => ({
      health: { current: 100 },
      infected: { state: 'wander', heardTargetId: 1 },
      transform: { x, y: 0.7, z: 0 },
    }));
    const world = proofWorld({
      tick: 0,
      events: new EventBus<GameEvent>(),
      entities: new Map([
        [
          1,
          {
            transform: { x: 0, y: 0.7, z: 0 },
            survivor: { velocity: { x: -2, z: 0 } },
            health: { current: 100 },
            weapons: { selectedSide: 'RIGHT' },
          },
        ],
      ]),
      infected: { active },
      combat: { query: { visible: () => true }, runner: { loadout: { current: () => ({ id: 'weapon.handgun' }) } } },
      applyInput: () => {},
    });
    installKitingPolicy(world, receipt, 'L8', 'retreat', 0);
    world.applyInput(emptyInput(), 'mouse-keyboard');
    assert.equal(receipt.samples, 0, 'wandering L8 residents are not a pursuing horde');
    for (const e of active) e.infected.state = 'chase';
    world.applyInput(emptyInput(), 'mouse-keyboard');
    assert.equal(receipt.samples, 0, 'a distant L8 horde must approach before the moving encounter starts');
    for (const [i, e] of active.entries()) {
      e.transform.x = 5 + i;
      e.infected.heardTargetId = 99;
    }
    world.applyInput(emptyInput(), 'mouse-keyboard');
    assert.equal(receipt.samples, 0, 'infected pursuing another human cannot fill the courier horde denominator');
    active[0].infected.heardTargetId = 1;
    world.applyInput(emptyInput(), 'mouse-keyboard');
    assert.equal(receipt.samples, 1, 'one courier pursuer among a nearby mixed-target horde starts the same moving sample');
  }
}
