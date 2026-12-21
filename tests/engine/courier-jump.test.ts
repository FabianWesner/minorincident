import { afterEach, expect, test } from 'vitest';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { installCourierJumpProbe } from '../../tools/qa/courier-jump-probe';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});

test('a courier surrounded by eight infected for 10 s never jumps more than 0.15 m beyond expected motion in one tick', async () => {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('horde-arena', 1);
  for (const enemy of [...w.systems.infected!.active]) w.systems.infected!.release(enemy);
  const player = w.entities.get(1)!;
  Object.assign(player.transform, { x: 12, y: 0.705, z: 12 });
  player.health.max = 100_000;
  player.health.current = 100_000;
  w.physics.playerBody!.setTranslation(player.transform, true);
  w.spatial.set(1, 12, 12);
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4,
      archetype = i % 2 === 0 ? 'infected.brute' : 'infected.runner',
      id = w.systems.infected!.spawn(archetype, { x: 12 + Math.cos(angle) * 1.1, z: 12 + Math.sin(angle) * 1.1 }, { state: 'chase' });
    w.entities.get(id)!.infected!.targetId = 1;
  }
  const probe = installCourierJumpProbe(w, { singleTickM: 0.5, beyondExpectedM: 0.15 });
  try {
    for (let tick = 0; tick < 600; tick++) {
      // Stand and fight for 5 s, then press into the crowd for 5 s.
      w.setInput(tick < 300 ? { move: { x: 0, z: 0 } } : { move: { x: Math.cos(tick / 45), z: Math.sin(tick / 45) } });
      w.update();
    }
    expect(probe.jumps.some(jump => jump.causes.some(cause => cause.kind === 'knockback-slide')), 'the crowd actually knocks her').toBe(true);
    expect(probe.jumps.filter(jump => jump.beyondExpected > 0.15)).toEqual([]);
    expect(probe.jumps.every(jump => !jump.flags.beyondExpected)).toBe(true);
    expect(w.trapRescue?.rescues ?? 0, 'being surrounded is not an unstuck rescue').toBe(0);
    expect(w.solids.snapshot().failures).toBe(0);
  } finally {
    probe.dispose();
  }
}, 60_000);
