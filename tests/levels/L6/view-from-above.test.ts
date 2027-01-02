import { expect, test } from 'vitest';
import { emptyInput } from '../../../src/core/InputFrame';
import { dHypot } from '../../../src/core/deterministicMath';
import { viewConfigOf } from '../../../src/presentation/levelPresentation';
import { HeroCamera } from '../../../src/render/game/HeroCamera';
import type { PerspectiveMode } from '../../../src/render/game/heroPose';
import { sectionHeight } from '../../../src/render/SectionCut';
import { feetOffset, View } from '../../../src/render/View';
import { stateHash } from '../../../src/sim/world/stateHash';
import { loadMission } from '../../../tools/sim-runner/load';

// PO 2027-01-01: "The two levels that had fixed 1st person view, now should behave like any other level, since switching to 1st
// person isn't surprise anymore."
const choice = (mode: PerspectiveMode) => ({
  mode,
  choose(next: PerspectiveMode) {
    this.mode = next;
  },
});

test('from above nothing the cut leaves standing hides her for longer than a glance, from the shelter to the street', async () => {
  const { world } = await loadMission('L6' as never, 1);
  const plan = viewConfigOf(world).district.section!;
  for (const x of [255.869, 256.329]) expect(sectionHeight(plan, x, 15.9)).toBeLessThan(5.87);
  for (const x of [255.8, 256.1, 256.43]) expect(sectionHeight(plan, x, 18.35)).toBeCloseTo(3.9 + plan.nearOver);
  expect(sectionHeight(plan, 252.4, 15.741)).toBeCloseTo(0.6 + 3.3 / 2 + plan.nearOver);
  const view = new View();
  const route = [[2, -13], [2, 0], [6, 9], [20, 13], [34, 15], [60, 17.3], [240, 17.3], [247, 15], [257, 15], [268, 15]] as const;
  let hidden = 0,
    longest = 0,
    where = '';
  const at = { x: route[0][0] as number, y: 0, z: route[0][1] as number, yaw: 0 };
  view.reset(at);
  for (const [i, to] of route.slice(1).entries()) {
    const from = route[i],
      far = dHypot(to[0] - from[0], to[1] - from[1]);
    for (let m = 0; m < far; m += 0.3) {
      at.x = from[0] + ((to[0] - from[0]) * m) / far;
      at.z = from[1] + ((to[1] - from[1]) * m) / far;
      const floor = world.systems.districts!.supportBelow(at.x, at.z, at.x > 249 ? 6 : 1.5);
      at.y = floor + feetOffset;
      view.update(at, 0.1);
      const { position: p } = view.camera;
      const chest = floor + 1;
      let free = true;
      for (let k = 0.03; free && k < 1; k += 0.01) {
        const x = at.x + (p.x - at.x) * k,
          y = chest + (p.y - chest) * k,
          z = at.z + (p.z - at.z) * k;
        free = y > sectionHeight(plan, x, z) || world.solids.clear({ x, y, z }, 0.05, 1, false);
      }
      hidden = free ? 0 : hidden + 0.3;
      if (hidden > longest) [longest, where] = [hidden, `${at.x.toFixed(1)},${at.z.toFixed(1)}`];
    }
  }
  expect(longest, where).toBeLessThan(1.5);
}, 120_000);

test('the view she is played in changes nothing in the world, and the key goes game, behind, eyes', async () => {
  const run = async (mode: PerspectiveMode) => {
    const { world, mission } = await loadMission('L6' as never, 3);
    mission.loadCheckpoint('defence');
    const view = new View(),
      transform = () => world.entities.get(1)!.transform;
    view.reset(transform());
    view.streetPreview = true;
    view.setStreet(2.3);
    view.perspective = choice(mode);
    const lens = new HeroCamera(world, view);
    for (let t = 0; t < 900; t++) {
      world.applyInput({ ...emptyInput(), move: { x: t % 200 < 100 ? 1 : 0, z: t % 200 < 100 ? 0 : 1 }, fire: t % 40 < 4 } as never, 'keyboard');
      world.update();
      lens.advance(world.entities.get(1)!, transform(), 1 / 60);
      view.update(transform(), 1 / 60, lens.cut);
    }
    expect(view.behind ? 'behind' : view.eye ? 'eyes' : 'game').toBe(mode);
    return stateHash(world.getState());
  };
  const above = await run('game');
  expect(await run('behind')).toBe(above);
  expect(await run('eyes')).toBe(above);

  const { world } = await loadMission('L6' as never, 1);
  const view = new View(),
    { transform } = world.entities.get(1)!;
  view.reset(transform);
  view.streetPreview = true;
  view.perspective = choice('game');
  const lens = new HeroCamera(world, view),
    seen: string[] = [];
  for (let i = 0; i < 4; i++) {
    for (let t = 0; t < 120; t++) lens.advance(world.entities.get(1)!, transform, 1 / 60);
    seen.push(view.behind ? 'behind' : view.eye ? 'eyes' : 'game');
    view.cycleCamera!();
  }
  expect(seen).toEqual(['game', 'behind', 'eyes', 'game']);
}, 240_000);
