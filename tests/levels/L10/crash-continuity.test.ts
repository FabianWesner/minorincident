import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { crossingCrash } from '../../../src/content/districts/crossingCrash';
import { levelTenLayouts } from '../../../src/levels/L10/layout';
import type { DistrictLayout } from '../../../src/content/districts/types';
import { loadLevel } from '../../../tools/sim-runner/load';
import { preset } from '../../../src/sim/progression/Campaign';
import { l9Of } from '../../../src/levels/L9/access';
import { isCrashWreck } from '../../../src/levels/L10/crashWreck';

/** PO 2026-12-17: "The start of level 10 doesn't match the end of level 9 at all, even though the car is there too. It isn't on the
 * same side of the road." One crash-site definition (`crossingCrash`) for L9's ending and L10's opening. */
const layout = (id: string) => JSON.parse(readFileSync(`public/assets/layouts/${id}.layout.json`, 'utf8')) as DistrictLayout;

test('L9 authors its crash site with the shared numbers', () => {
  const l9 = layout('D-CROSSING');
  const at = (name: string) => [l9.anchors[name].position[0], l9.anchors[name].position[2]];
  expect(at('crash-wreck')).toEqual([crossingCrash.wreck.x, crossingCrash.wreck.z]);
  expect(at('crawl-start')).toEqual([crossingCrash.courier.x, crossingCrash.courier.z]);
  const kit = l9.placements.find(p => p.assetId === crossingCrash.kit.assetId)!;
  expect([kit.position[0], kit.position[2]]).toEqual([crossingCrash.kit.x, crossingCrash.kit.z]);
});

test('L10 opens on the same crash site: kit in place, no second APC, the far lip open, the courier where L9 left her', () => {
  const [cure] = levelTenLayouts([layout('D-CURE')]);
  const kit = cure.placements.find(p => p.assetId === crossingCrash.kit.assetId)!;
  expect([kit.position[0], kit.position[2]]).toEqual([crossingCrash.kit.x, crossingCrash.kit.z]);
  expect(cure.placements.filter(p => p.assetId === 'veh.military-apc')).toEqual([]);
  const { x, z } = crossingCrash.courier;
  for (const name of ['player-start', 'cure-crash'])
    expect([cure.anchors[name].position[0], cure.anchors[name].position[2]]).toEqual([x, z]);
  const blocks = (px: number, pz: number, r: number) =>
    cure.colliders.filter(c => c.aabb.min[0] - r < px && c.aabb.max[0] + r > px && c.aabb.min[2] - r < pz && c.aabb.max[2] + r > pz);
  expect(
    blocks(x, z, 0.5).map(c => c.id),
    'nothing solid where she stands up',
  ).toEqual([]);
  // The wreck's own footprint (about 7.4 x 2.9 m) is free of static solids.
  expect(
    blocks(crossingCrash.wreck.x, crossingCrash.wreck.z, 2).map(c => c.id),
    'L9 has nothing on the wreck shoulder',
  ).toEqual([]);
  // The gully (the river) stays boxed in.
  expect(blocks(crossingCrash.gully.x, 0, 0).length).toBeGreaterThan(0);
});

test('L9 lands the wreck on the shared pose; L10 stages that wreck burning, once, and starts the courier beside it', async () => {
  const nine = await loadLevel('L9', 1, preset('L9-default'), 0, { quality: 'low' });
  try {
    const m = nine.systems.missions!,
      l9 = l9Of(m)!;
    m.begin();
    for (let i = 0; i < 5; i++) nine.update();
    nine.systems.combat!.damage.god = true;
    m.loadCheckpoint('outskirts-approach');
    for (let i = 0; i < 1600 && l9.state.phase !== 'done'; i++) nine.update();
    const car = nine.entities.get(l9.state.carId)!.transform;
    expect([car.x, car.z, car.yaw]).toEqual([crossingCrash.wreck.x, crossingCrash.wreck.z, crossingCrash.wreck.yaw]);
  } finally {
    nine.dispose?.();
  }
  const ten = await loadLevel('L10', 1, preset('L10-default'), 0, { quality: 'low' });
  try {
    ten.systems.missions!.begin();
    for (let i = 0; i < 5; i++) ten.update();
    const wrecks = [...ten.entities.iterate()].filter(isCrashWreck);
    expect(wrecks).toHaveLength(1);
    const w = wrecks[0].transform;
    expect(Math.hypot(w.x - crossingCrash.wreck.x, w.z - crossingCrash.wreck.z)).toBeLessThan(0.3);
    expect(Math.abs(w.yaw - crossingCrash.wreck.yaw)).toBeLessThan(0.05);
    const p = ten.entities.get(1)!.transform;
    expect(Math.hypot(p.x - crossingCrash.courier.x, p.z - crossingCrash.courier.z)).toBeLessThan(1);
  } finally {
    ten.dispose?.();
  }
}, 240000);

test("L10's light starts at L9's moonlit crash site and day breaks over the crash outskirts", async () => {
  const { crashNight } = await import('../../../src/levels/L10/views/cureLighting');
  const { cure } = await import('../../../src/levels/L10/district');
  expect(crashNight(crossingCrash.courier.x, false)).toBe(1);
  expect(crashNight(cure.start[0], false)).toBe(1);
  expect(crashNight(cure.regions[0].envelope[1][0], false)).toBe(0);
  expect(crashNight(crossingCrash.courier.x, true), 'the released ending stays at dusk').toBe(0);
});

test('both crash sites cut the same gully, open the backdrop over it and draw the same far-bank lights', async () => {
  const { crossingArt } = await import('../../../src/levels/L9/views/accents');
  const { cureArt } = await import('../../../src/levels/L10/views/accents');
  const { farBankAccents } = await import('../../../src/render/district/crossingSite/accents');
  const { sections } = await import('../../../src/levels/L10/streets');
  expect(cureArt.backdropHole).toEqual(crossingArt.backdropHole);
  const site = farBankAccents(() => true);
  const l9 = crossingArt.accents!(null as never, { decay: { placements: [], removed: [] }, origin: [0, 0] } as never);
  for (const p of site.points) expect(l9!.points.some(q => q.kind === p.kind && q.x === p.x && q.z === p.z)).toBe(true);
  // Every terrain piece of D-CURE stays out of the gully (the river bed is the shared gully mesh).
  const [cure] = levelTenLayouts([layout('D-CURE')]);
  const lip = crossingCrash.gully.x + crossingCrash.gully.half;
  for (const s of sections(cure)) expect(Math.min(s.a[0], s.b[0]) - s.width / 2).toBeGreaterThanOrEqual(lip);
});
