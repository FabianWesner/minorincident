/** PO 12-14 on the QA build (L8 escape step, 54 infected alive): "Zombies don't show up on the map". The L8 HUD widget
 * presented an empty map region whenever no arena fight was live, and the HUD shows only the region's threats, so every
 * infected vanished from the minimap outside the six arena fights (breach, plaza, escape, the path between pens).
 * Isolated: the widget's prepare() against a stub HUD host, outside any arena and inside the armed zebra paddock. */
import { afterEach, beforeEach, expect, test } from 'vitest';
import { l8Of } from '../../../src/levels/L8/access';
import { vehicleWidget } from '../../../src/levels/L8/views/vehicleWidget';
import type { LevelHudHost, LevelMapRegion } from '../../../src/render/levelView';
import { loadL8, stageArena, step } from '../../../tools/qa/acceptance/levels/L8/uat-stage';

const g = globalThis as { document?: unknown };
let saved: unknown;
beforeEach(() => {
  saved = g.document;
  g.document = { createElement: () => ({ remove() {} }) };
});
afterEach(() => {
  g.document = saved;
});

function regions(): { host: LevelHudHost; presented: LevelMapRegion[] } {
  const presented: LevelMapRegion[] = [];
  const host = {
    presentMapRegion: (region: LevelMapRegion) => presented.push(region),
    presentObjectiveDistance() {},
    presentObjectiveText() {},
  } as unknown as LevelHudHost;
  return { host, presented };
}

test('outside an arena fight the L8 widget leaves the minimap threats unfiltered; inside it narrows them to the pen', async () => {
  const w = await loadL8(1);
  const outside = regions();
  vehicleWidget(w, outside.host).prepare!();
  expect(l8Of(w.systems.missions!)!.state.arenas.some(a => a.phase > 0 && a.phase < 3)).toBe(false);
  expect(outside.presented, 'no arena live: no map region, so every nearby infected keeps its pin').toEqual([]);

  stageArena(w, 'zebra');
  const p = w.entities.get(1)!;
  w.solids.relocate(p, { x: 54, z: 32, y: p.transform.y }, 'test.minimap', 3, false);
  const zebra = () => l8Of(w.systems.missions!)!.state.arenas.find(a => a.id === 'zebra')!;
  step(w, 600, () => zebra().phase > 0 && zebra().phase < 3);
  const inside = regions();
  vehicleWidget(w, inside.host).prepare!();
  expect(inside.presented).toHaveLength(1);
  expect(inside.presented[0].bounds, 'the live pen bounds the map').toBeDefined();
  expect([...inside.presented[0].threatIds].some(id => zebra().ids.includes(id)), 'the pen animals keep their pins').toBe(true);
  w.dispose();
}, 120_000);
