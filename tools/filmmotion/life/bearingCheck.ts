// Exercise the attack handoff with the same Puppet contact signal as check.ts.
import assert from 'node:assert/strict';
import { calm } from '../core/gait';
import { Puppet } from '../core/puppet';
import { World } from '../core/world';
import { make } from '../load';
import { moodOf, size, Words, write } from '../crowd/street/letter';
import { Scene, register } from './scene';

let hits = 0;
for (const ill of [true, false]) {
  const name = ill ? 'clerk-infected' : 'clerk';
  register(name);
  for (const look of ill ? [38, 12, 18, 3, 54] : [20, 12, 17, 21, 95]) {
    const scene = new Scene(name), e = scene.me;
    e.agent = { key: 40, rng: 123, look };
    e.feelings = { fear: 0.32, anger: 0.24, resolve: 0.18, at: 0 };
    if (ill) Object.assign(e.infected!, { state: 'chase' });
    else scene.add(100, 'infected', 0, 3.2, { infected: { state: 'chase' } });
    for (let k = 0; k < 60; k++) scene.tick({});
    const m = scene.body.shown.life.mood!, data = new Float64Array(size);
    write(e, data, 0, new Words(), m);
    assert.deepEqual(moodOf(data, 0), m);
    if (ill && look === 54) {
      const mate = scene.add(41, 'infected', 1.5, 0.4, { infected: { state: 'chase' } });
      mate.transform.yaw = -Math.PI;
      // Tick 90 is inside the glance. At 140 the neighbour is still on the
      // right but its heading points left.
      while (scene.world.tick < 90) scene.tick({});
      assert(m.watch![0] > 1);
      while (scene.world.tick < 140) scene.tick({});
      assert(m.watch![0] < -2);
      assert.equal(scene.me.transform.yaw, -Math.PI / 2);
    }
    for (const far of [1.15, 1.6]) {
      const world = new World(), a = new Puppet(make(name, world)), b = new Puppet(make(ill ? 'resident' : 'zombie', world, calm(0, far, Math.PI)));
      a.rival = b;
      b.rival = a;
      Object.assign(a.f.intent, { bearing: m.bearing, scared: m.cower, slow: m.slow, tension: m.anger });
      const step = () => { a.tick(1/60); b.tick(1/60); };
      for (let k = 0; k < 60; k++) step();
      a.strike(ill ? 'claw' : 'shove');
      let k = 0;
      while (k++ < 240 && b.f.feel.pain <= 0.05 && b.f.mode === 'up') step();
      assert(b.f.feel.pain > 0.05 || b.f.mode !== 'up', name + ' ' + look + ' from ' + far);
      hits++;
    }
  }
}
console.log(hits, 'contacts');
