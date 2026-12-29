/** Owns the level's threat audit counterexamples and policy contract checks. */
import { proofWorld } from '../../../threat/proof-world';

import assert from 'node:assert/strict';

import type { EntitySnapshot, GameEvent } from '../../../../../src/sim/world/types';

import { WaveObserver } from '../../../threat/waves';

import { EventBus } from '../../../../../src/core/EventBus';

export function proveThreat(): void {
  {
    const events = new EventBus<GameEvent>();
    const player = { id: 1, transform: { x: 0, y: 0.7, z: 0 } } as EntitySnapshot;
    const nearby = [2, 3, 4].map(
      id => ({ id, transform: { x: 1, y: 0.7, z: 0 }, health: { current: 100, max: 100 }, infected: {} }) as EntitySnapshot,
    );
    const waveWorld = proofWorld({
      tick: 0,
      events,
      entities: new Map([player, ...nearby].map(e => [e.id, e])),
      infected: { active: nearby, director: { inFrame: () => true } },
      missions: { state: { phase: 'playing', l6: { entries: [], spawnLog: nearby.map(e => ({ id: e.id, door: 0, tick: 0, wave: 1 })) } } },
    });
    const observedWave = new WaveObserver(waveWorld, 'L6', e => String(e.id));
    events.emit({ type: 'l6.breach1', tick: 0 });
    observedWave.afterTick();
    waveWorld.tick = 1261;
    observedWave.afterTick();
    assert.equal(observedWave.finish()[0].firstAttackSeconds, null, 'standing nearby without attacking must not satisfy a breach');
    assert(observedWave.finish()[0].flags.includes('WAVE_NO_ATTACK_WITHIN_20_SECONDS'));
    events.emit({
      type: 'telegraph',
      tick: 1261,
      sourceId: 2,
      attackId: 1,
      special: 'lunge',
      duration: 0.35,
      target: { id: 1, x: 0, z: 0 },
    });
    observedWave.afterTick();
    assert.equal(observedWave.finish()[0].firstAttackSeconds, 1261 / 60);
    assert(observedWave.finish()[0].flags.includes('WAVE_FIRST_ATTACK_OVER_20_SECONDS'));
  }
}
