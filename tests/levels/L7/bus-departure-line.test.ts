/** QA 12-18 (L7): at the bus the objective line showed two distances and "Get everyone aboard" after everyone was aboard, and the
 * shot only started once the courier walked back to the door. One state per line, the departure within a generous radius. */
import { afterAll, expect, test } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { emptyInput } from '../../../src/core/InputFrame';
import { missionControls } from '../../../src/sim/missions/controls';
import { objectiveView } from '../../../src/presentation/objectiveView';
import { l7Departure } from '../../../src/levels/L7/data';
import { l7DepartureOf, l7EncountersOf } from '../../../src/levels/L7/services';
import type { SimWorld } from '../../../src/sim/root/SimWorld';

let world: SimWorld | undefined;
afterAll(() => world?.dispose());

test('L7 departure: one line per state, the shot starts with everyone aboard while she stands 15 m from the bus', async () => {
  const loaded = await loadMission('L7', 1);
  world = loaded.world;
  const mission = loaded.mission;
  mission.loadCheckpoint('corridor');
  // She stands at the bus without a move or a shot, and they come for her there since 2027-01-01: this is about the lines.
  world.systems.combat!.damage.god = true;
  const step = () => {
    world!.applyInput(emptyInput(), 'keyboard');
    world!.update();
  };
  for (let i = 0; i < 5; i++) step();
  const bus = mission.anchor('l7-bus-boarding');
  const dep = l7DepartureOf(world)!;
  // Bring the group to the bus and finish the corridor step so the departure step is active.
  for (const r of l7EncountersOf(world)!.state.roster) {
    const e = world.entities.get(r.id);
    if (e && r.status === 'following') Object.assign(e.transform, { x: bus.x + 2, z: bus.z + 1 });
  }
  missionControls(world).teleport('player', { x: bus.x - 1, z: bus.z });
  const lines: string[] = [];
  let leftAt = -1;
  for (let i = 0; i < 240 * 60 && dep.state.phase !== 'departing' && dep.state.phase !== 'done'; i++) {
    step();
    const view = objectiveView(mission, world.entities.get(1)!.transform);
    if (view.active?.id !== 'departure') continue;
    if (lines.at(-1) !== view.text) lines.push(view.text);
    if (dep.allAboard() && leftAt < 0) {
      leftAt = i;
      missionControls(world).teleport('player', { x: bus.x + 15, z: bus.z });
      expect(view.anchor).toMatchObject(l7Departure.door);
    }
  }
  console.log('[l7-departure-line]', JSON.stringify(lines));
  expect(lines.some(l => /^Wait for the group: \d+\/\d+$/.test(l))).toBe(true);
  expect(lines.at(-1)).toMatch(/aboard .* get on the bus|^Get on the bus/i);
  expect(lines.every(l => !/ m\b/.test(l))).toBe(true);
  expect(['departing', 'done']).toContain(dep.state.phase);
}, 300_000);
