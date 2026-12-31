import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { loadLevel } from '../../../tools/sim-runner/load';
import { cure } from '../../../src/levels/L10/district';
import { cureEncounters, cureEncounterSlots } from '../../../src/levels/L10/encounters';
import { signalMill as mill } from '../../../src/levels/L10/signalMill';
import { cureLineDistance } from '../../../src/levels/L10/vignettes';
import { MillOutlook } from '../../../src/levels/L10/views/MillOutlook';
import { roadSights, sightTick, type RoadSight } from '../../../src/levels/L10/views/roadSights';
import { View } from '../../../src/render/View';
import type { LevelViewHost } from '../../../src/render/levelView';

const road = cure.regions[0].route;
const laneHalfM = 3;

test('the burning mill stands beside the first bend without narrowing the road or a fight', async () => {
  const world = await loadLevel('L10', 1);
  try {
    expect(cureLineDistance([mill.x, mill.z], road)).toBeLessThan(12);
    expect(cureLineDistance([mill.x, mill.z], road)).toBeGreaterThan(laneHalfM + mill.halfM * Math.SQRT2);
    for (const group of cureEncounters)
      for (const slot of cureEncounterSlots(group)) expect(Math.hypot(slot.x - mill.x, slot.z - mill.z), slot.key).toBeGreaterThan(mill.halfM + 2);
    const nav = world.systems.infected!.nav;
    expect(nav.clear(mill.x, mill.z, 0.4)).toBe(false);
    // The yard stays open on every side, for the courier and for whatever follows her.
    for (let a = 0; a < 8; a++) {
      const r = mill.halfM * Math.SQRT2 + 1.2;
      expect(nav.nearestCell(mill.x + Math.cos((a * Math.PI) / 4) * r, mill.z + Math.sin((a * Math.PI) / 4) * r, 0.4)).toBeGreaterThanOrEqual(0);
    }
  } finally {
    world.dispose();
  }
});

test('every sight along the crash road begins once, from the road itself', async () => {
  const world = await loadLevel('L10', 1), player = world.entities.get(1)!;
  try {
    for (const id of Object.keys(roadSights) as RoadSight[]) {
      const sight = roadSights[id];
      expect(cureLineDistance([sight.x, sight.z], road), id).toBeLessThan(sight.withinM);
      expect(sightTick(world, id), id).toBeUndefined();
      Object.assign(player.transform, { x: sight.x, z: sight.z });
      const from = sightTick(world, id);
      expect(from).toBe(world.tick);
      Object.assign(player.transform, { x: 900, z: 0 });
      expect(sightTick(world, id)).toBe(from);
    }
    expect(cureLineDistance([roadSights.board.x, roadSights.board.z], road)).toBeGreaterThan(laneHalfM + 1);
  } finally {
    world.dispose();
  }
});

test('the view from above opens for the mill once, in calm, and leaves the director and the zoom alone', async () => {
  const world = await loadLevel('L10', 1), player = world.entities.get(1)!;
  try {
    for (const e of [...world.entities.iterate()]) if (e.infected) world.entities.remove(e.id);
    Object.assign(player.transform, { x: 618, z: -3 });
    const view = new View(), plain = new View();
    for (const v of [view, plain]) {
      v.resize(1280, 720);
      v.reset(player.transform);
    }
    const outlook = new MillOutlook({ view, world } as unknown as LevelViewHost);
    const run = (seconds: number): void => {
      for (let t = 0; t < seconds; t += 1 / 60) {
        outlook.camera({ player, seconds: 1 / 60, steering: false, companionId: -1, zoomFloor: 0 });
        for (const v of [view, plain]) v.update(player.transform, 1 / 60);
      }
    };
    const seen = (x: number, y: number, z: number) => new Vector3(x, y, z).project(view.camera);
    view.heroLevel = true;
    run(1);
    expect(view.outlook).toBeUndefined();
    view.heroLevel = false;
    run(2);
    for (const [x, y, z] of [[mill.x, mill.tipM, mill.z], [mill.x, 0, mill.z], [player.transform.x, 1, player.transform.z]] as const) {
      const at = seen(x, y, z);
      expect(Math.max(Math.abs(at.x), Math.abs(at.y))).toBeLessThan(0.95);
    }
    expect(Math.abs(seen(player.transform.x, 1, player.transform.z).y)).toBeLessThan(0.4);
    expect(view.simCamera.position.distanceTo(plain.simCamera.position)).toBe(0);
    expect(view.simCamera.fov).toBe(plain.simCamera.fov);
    view.zoom(0.2);
    expect(view.getState().targetZoom).toBeGreaterThan(1);
    view.zoom(-0.2);
    run(7);
    expect(view.outlook).toBeUndefined();
    expect(view.camera.position.distanceTo(plain.camera.position)).toBeLessThan(0.01);
    run(3);
    expect(view.outlook).toBeUndefined();
  } finally {
    world.dispose();
  }
});
