/** Owns the level's threat audit counterexamples and policy contract checks. */
import { proofWorld } from '../../../threat/proof-world';
import { installKitingPolicy } from '../../../threat/kiting';

import { emptyInput } from '../../../../../src/core/InputFrame';

import assert from 'node:assert/strict';

import type { EntitySnapshot, GameEvent } from '../../../../../src/sim/world/types';

import { WaveObserver } from '../../../threat/waves';

import { EventBus } from '../../../../../src/core/EventBus';

import { focusedCriteria } from '../../../threat/criteria';
import type { LevelReceipt } from '../../../threat-audit';

export function proveThreat(): void {
  {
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

    for (const [i, e] of active.entries()) {
      e.transform.x = 5 + i;
      e.infected.state = 'chase';
      e.infected.heardTargetId = i === 0 ? 1 : 99;
    }
    const policeReceipt = { kitingSeconds: 0, attacks: 0, attacksPerMinute: 0, samples: 0 };
    const policeWorld = proofWorld({
      ...world,
      events: new EventBus<GameEvent>(),
      applyInput: () => {},
      missions: {
        def: { steps: [{ id: 'defend', text: 'Police hold' }] },
        state: { steps: { defend: { status: 'active' } }, l3: { phase: 'attack' } },
      },
    });
    installKitingPolicy(policeWorld, policeReceipt, 'L3', 'retreat', 0);
    policeWorld.applyInput(emptyInput(), 'mouse-keyboard');
    assert.equal(policeReceipt.samples, 0, 'police-focused attackers in the protected L3 hold cannot fill the courier horde');
    for (const e of active) e.infected.heardTargetId = 1;
    policeWorld.applyInput(emptyInput(), 'mouse-keyboard');
    assert.equal(policeReceipt.samples, 1, 'a courier-directed L3 horde starts the same complete encounter window');
  }
  const stationWaves = [15, 30, 50].map((n, i) => ({
    key: `station-${i}`,
    expected: n,
    spawned: n,
    scheduledStreamSeconds: 17,
    spawnedWithinEighteenSeconds: n,
    visibleWithinTwoSeconds: Math.ceil(n / 4),
  }));
  const station = (waves: object[]) =>
    focusedCriteria([
      {
        level: 'L3',
        observation: { phases: [], waves: stationWaves },
        passiveObservation: { phases: [], waves },
      } as unknown as LevelReceipt,
    ]).filter(r => r.id.startsWith('L3-02'));
  assert(station(stationWaves).every(r => r.verdict === 'PASS'));
  assert(station(stationWaves.map((w, i) => (i === 2 ? { ...w, spawned: 49 } : w))).some(r => r.verdict === 'FAIL'));
  assert(station(stationWaves.map((w, i) => (i === 2 ? { ...w, spawnedWithinEighteenSeconds: 49 } : w))).some(r => r.verdict === 'FAIL'));

  {
    const member = { ...entityForWave(), id: 2 },
      player = { ...member, id: 1, transform: { ...member.transform, x: 1 } };
    const events = new EventBus<{ tick: number; type: string; sourceId?: number; targetId?: number }>();
    const waveWorld = proofWorld({
      tick: 120,
      events,
      entities: { get: (id: number) => (id === 1 ? player : member) },
      infected: { active: [member], director: { inFrame: () => true } },
      missions: { state: { phase: 'playing', l3: { phase: 'attack', waves: [{ wave: 0, at: 60, id: 2 }] } } },
    });
    const waves = new WaveObserver(waveWorld, 'L3', e => String(e.id));
    waves.afterTick();
    assert.equal(waves.finish()[0].firstAttackSeconds, null, 'proximity alone is not an attack');
    events.emit({
      type: 'telegraph',
      tick: 120,
      sourceId: 2,
      attackId: 1,
      special: 'lunge',
      duration: 0.35,
      target: { id: 1, x: 1, z: 0 },
    } as never);
    waves.afterTick();
    assert.equal(waves.finish()[0].firstAttackSeconds, 1, 'a real cohort attack starts the contact clock');
  }
}

function entityForWave(): EntitySnapshot {
  return { id: 2, transform: { x: 0, y: 0.7, z: 0, yaw: 0 }, health: { current: 60, max: 60 }, infected: {} } as EntitySnapshot;
}
