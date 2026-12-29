import { expect, test, vi } from 'vitest';
import { ThrownBodyTrail } from '../../src/levels/L3/views/ThrownBodyTrail';
import type { LevelViewHost } from '../../src/render/levelView';

test('thrown body trails follow the effects clock and reset after restore', () => {
  const attack = { attackId: 7, stage: 'active', move: 'alpha.living-missile',
    projectile: { objectId: 4, living: true, dx: 1, dz: 0 } };
  const active = [{ health: { current: 1 }, infected: { specialAttack: attack } }];
  const entities = { restoreEpoch: 0, get: (id: number) => id === 4 ? { transform: { x: 8, y: 1, z: 2 } } : undefined };
  let listener = () => {};
  const stop = vi.fn(), spawn = vi.fn();
  const vfx = { time: 1, enabled: true, particles: { spawn }, onSpecialState: (fn: () => void) => { listener = fn; return stop; } };
  const host = { world: { entities, systems: { infected: { active } } }, vfx: () => vfx } as unknown as LevelViewHost;
  const trail = new ThrownBodyTrail(host);
  trail.prewarm(); listener(); listener();
  expect(spawn).toHaveBeenCalledTimes(1);
  expect(spawn.mock.calls[0].slice(0, 8)).toEqual([0.96, 0.12, 6.4, 1.2, 2, 24, 0, 0]);
  vfx.time += 0.06; listener();
  expect(spawn).toHaveBeenCalledTimes(2);
  entities.restoreEpoch++; listener();
  expect(spawn).toHaveBeenCalledTimes(3);
  vfx.enabled = false; vfx.time++; listener();
  expect(spawn).toHaveBeenCalledTimes(3);
  trail.dispose(); expect(stop).toHaveBeenCalledOnce();
});
