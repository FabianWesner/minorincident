import { afterEach, expect, test, vi } from 'vitest';
import { l10PursuitOf } from '../../../src/levels/L10/services';
import { MegaView } from '../../../src/levels/L10/views/MegaView';
import type { Shots } from '../../../src/render/shots';
import { loadLevel } from '../../../tools/sim-runner/load';
import { filmHost } from '../../helpers/filmScene';

afterEach(() => vi.unstubAllGlobals());

test('the Mega is shown past no mast: one is solid only to the height of a walker, and the lens stands above that', async () => {
  const w = await loadLevel('L10', 1),
    { state } = w.systems.missions!,
    hero = w.entities.get(1)!,
    pursuit = l10PursuitOf(w)!;
  expect(w.solids.relocate(hero, { x: 724.8875, y: 0.7, z: 13.4404 }, 'fixture.mega-shot', 3, false)).toBe(true);
  const mega = w.entities.get(pursuit.introduce({ x: 698.69, z: 13.07 }))!;
  const masts = w.systems.districts!.districts.flatMap(d => d.layout.placements).filter(p => p.assetId === 'prop.utility-pole');
  expect(masts.some(p => Math.hypot(p.position[0] - 696.8, p.position[2] - 14.5) < 0.2)).toBe(true);
  const { host, view } = filmHost(w),
    scene = new MegaView(host);
  state.states['mega-reveal-active'] = true;
  const nearest: number[] = [];
  for (let ticks = 0; ticks < 290; ticks += 5) {
    state.counters['mega-reveal-ticks'] = ticks;
    w.tick += 5;
    scene.camera();
    const shot = view.filmShot as unknown as Shots | undefined;
    expect(shot, `a picture after ${ticks} ticks`).toBeTruthy();
    const { x, z } = shot!.position;
    for (const to of [mega.transform, hero.transform]) {
      const length = Math.hypot(to.x - x, to.z - z),
        dx = (to.x - x) / length,
        dz = (to.z - z) / length;
      for (const { position } of masts) {
        const along = (position[0] - x) * dx + (position[2] - z) * dz;
        if (along > 0 && along < Math.min(6, length)) nearest.push(Math.abs((position[0] - x) * dz - (position[2] - z) * dx));
      }
    }
  }
  expect(Math.min(...nearest)).toBeGreaterThan(0.4);
  scene.dispose();
  w.dispose();
});
