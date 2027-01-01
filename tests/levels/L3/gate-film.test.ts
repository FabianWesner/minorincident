import { afterEach, expect, test, vi } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { GateFilm } from '../../../src/levels/L3/views/gateFilm';
import { l3Of } from '../../../src/levels/L3/access';
import { filmHost, watch } from '../../helpers/filmWatch';

afterEach(() => vi.unstubAllGlobals());

/** The courier and those of her squad who are left stand in the compound; the arm comes down. */
async function gate(left: number, skipAt?: number) {
  const { world, mission } = await loadMission('L3', 1);
  try {
    const l3 = l3Of(mission)!,
      { s } = l3,
      put = (id: number, x: number, z: number) => {
        Object.assign(world.entities.get(id)!.transform, { x, z });
        world.spatial.set(id, x, z);
      };
    l3.advance();
    l3.advance();
    expect(s.phase).toBe('fallback');
    const ring = l3.anchor('l3-zone');
    put(1, ring.x, ring.z);
    for (const e of world.entities.iterate()) if (e.companion) put(e.id, ring.x - 1.4, ring.z + 0.9);
    for (const m of s.squad.slice(left)) world.entities.get(m.id)!.health.current = 0;
    for (const [i, m] of s.squad.slice(0, left).entries()) put(m.id, ring.x - 6.5 + (i % 2) * 1.6, i * 1.5 - 2.5);
    const host = filmHost(world),
      scene = new GateFilm(host);
    for (let i = 0; !s.barrierClosedAt; i++) {
      if (i > 600) throw new Error('The arm stays open');
      world.update();
    }
    const result = watch(host, scene, () => !!s.doneAt, skipAt);
    scene.dispose();
    return { ...result, hurry: !!host.view.hurry };
  } finally {
    world.dispose();
  }
}

test('the film at the army checkpoint leaves the game as it is, watched, skipped, and without a squad', async () => {
  const watched = await gate(3),
    skipped = await gate(3, 120),
    alone = await gate(0);
  expect(watched.filmed).toBeGreaterThan(60 * 7.5);
  expect(watched.filmed).toBeLessThan(60 * 9.5);
  expect(skipped.filmed).toBeLessThan(122);
  expect(skipped.unseen).toBe(0);
  expect(skipped.hash).toBe(watched.hash);
  // Without a squad: the gate, her face and the buses, without the picture of the officers.
  expect(alone.filmed).toBeGreaterThan(60 * 6);
  expect(alone.filmed).toBeLessThan(watched.filmed - 60 * 2);
}, 180_000);
