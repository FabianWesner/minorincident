import { expect, test } from 'vitest';
import { l9Of } from '../../../src/levels/L9/access';
import { emptySetPieces, type L9ScriptedAlpha } from '../../../src/levels/L9/LevelNineSetPieces';
import { cut } from '../../../src/sim/body/bodyState';
import { preset } from '../../../src/sim/progression/Campaign';
import { loadLevel } from '../../../tools/sim-runner/load';

test('injured crossing Alphas abandon their scripted attacks without displacing another boarder', async () => {
  const w = await loadLevel('L9', 1, preset('L9-default'));
  try {
    w.systems.missions!.begin();
    const l9 = l9Of(w.systems.missions!)!,
      car = w.systems.vehicles!.cars.get(l9.state.carId)!;
    const state = emptySetPieces(),
      vehicle = car.entity.vehicle!,
      post = { x: car.entity.transform.x + 12, z: car.entity.transform.z };
    const actor = (role: 'leaper' | 'thrower', phase: L9ScriptedAlpha['phase']) => {
      const id = w.requireInfected().spawn('infected.alpha', post, { alphaType: role, state: 'chase' });
      const e = w.entities.get(id)!;
      const script: L9ScriptedAlpha = { id, role, phase, piece: 'test', at: w.tick, post, uses: 0 };
      state.alphas.push(script);
      return { e, script };
    };
    const thrower = actor('thrower', 'throw'),
      leaper = actor('leaper', 'windup'),
      rail = actor('leaper', 'hull');
    thrower.script.throwPropId = w.systems.vehicles!.obstacles.spawn('barricade', post);
    cut(thrower.e, 'armR');
    cut(leaper.e, 'shinL');
    cut(rail.e, 'handL');
    const other = w.requireInfected().spawn('infected.runner', post);
    vehicle.attached.push(rail.e.id, other);
    rail.e.attachedTo = car.entity.id;
    w.entities.get(other)!.attachedTo = car.entity.id;
    (vehicle.apcBoarders ??= {})[rail.e.id] = { side: 1, startedAt: w.tick, nextHit: w.tick + 180 };
    for (const script of state.alphas) l9.driving.setPieces['alpha'](state, script);
    expect(state.alphas.map(a => a.phase)).toEqual(['free', 'free', 'free']);
    expect(thrower.script.throwPropId).toBeUndefined();
    expect(state.flights).toHaveLength(0);
    expect(rail.e.attachedTo).toBeUndefined();
    expect(vehicle.attached).toContain(other);
    expect(vehicle.apcBoarders[rail.e.id]).toBeUndefined();
  } finally {
    w.dispose();
  }
});
