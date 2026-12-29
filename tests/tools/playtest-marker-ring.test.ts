import { afterEach, expect, test } from 'vitest';
import type { Page } from 'playwright';
import { createNavigationView } from '../../tools/playtest/navigation-view';
import type { NavigationPolicy } from '../../tools/playtest/navigation-policy';

/** g-l8-playtest (pre-deploy P2-4): the driver read the authored 'l8-route' anchor (the plaza, 0, 0) and stood there for
 * 120 s ('Enter the lion habitat · 59 m') while the game's ring had moved along the escape route. It now reads the live
 * anchor the ring is drawn at (Mission.anchor: runtime placement first). */
const page = { evaluate: async <A, R>(fn: (arg: A) => R, arg: A) => fn(arg) } as unknown as Page;
const policies = (() => ({})) as unknown as (level: string | null) => NavigationPolicy;
const g = globalThis as { window?: unknown };

afterEach(() => {
  delete g.window;
});

function missionWith(runtime: Record<string, { x: number; z: number }>) {
  const def = { id: 'L8', anchors: { 'l8-route': { x: 0, z: 0, radius: 6 } } };
  return {
    def,
    state: { marker: 'l8-route' },
    anchor: (name: string) => runtime[name] ?? def.anchors[name as 'l8-route'],
  };
}

test('playtest marker ring follows a runtime-moved mission anchor', async () => {
  g.window = { __SCENE__: { game: { world: { systems: { missions: missionWith({ 'l8-route': { x: -58, z: -20 } }) } } } } };
  expect(await createNavigationView(page, false, policies).markerRing()).toEqual({ x: -58, y: 0, z: -20 });
});

test('playtest marker ring falls back to the authored anchor', async () => {
  g.window = { __SCENE__: { game: { world: { systems: { missions: missionWith({}) } } } } };
  expect(await createNavigationView(page, false, policies).markerRing()).toEqual({ x: 0, y: 0, z: 0 });
});
