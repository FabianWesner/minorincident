import { afterEach, expect, test } from 'vitest';
import { emptyInput } from '../../../src/core/InputFrame';
import { l7DepartureOf, l7EncountersOf } from '../../../src/levels/L7/services';
import { missionControls } from '../../../src/sim/missions/controls';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { loadMission } from '../../../tools/sim-runner/load';

let world: SimWorld | undefined;
afterEach(() => world?.dispose());

/** The entry of the coach at its stop: the opening in its side, x and z in the world. */
const entry = { x: -78.5 + 3.61, z: 47 - 1.25 };

test('the group gets into the coach through its door one behind the other, and the soldiers walk out of its way', async () => {
  const { world: w, mission } = await loadMission('L7', 1);
  world = w;
  mission.loadCheckpoint('corridor');
  w.systems.combat!.damage.god = true;
  // Nobody hostile, all the time: a blow throws a soldier further than any step.
  const step = () => {
    for (const e of [...w.systems.infected!.active]) w.systems.infected!.release(e);
    w.applyInput(emptyInput(), 'keyboard');
    w.update();
  };
  for (let i = 0; i < 5; i++) step();
  const bus = mission.anchor('l7-bus-boarding'),
    dep = l7DepartureOf(w)!,
    roster = l7EncountersOf(w)!
      .state.roster.filter(r => r.status === 'following')
      .map(r => r.id);
  roster.forEach((id, i) =>
    w.solids.relocate(w.entities.get(id)!, { x: bus.x + 4 + (i % 6) * 0.9, y: 0.7, z: 45 + Math.floor(i / 6) * 0.9 }, 'test', 4),
  );
  const soldiers = [...w.entities.iterate()].filter(e => e.civilian?.ally?.role === 'soldier' && !e.hidden && e.health.current > 0);
  soldiers.forEach((e, i) => w.solids.relocate(e, { x: -60 + i * 1.6, y: 0.7, z: 46.5 + (i % 2) }, 'test', 4));
  expect(soldiers.length).toBeGreaterThan(3);
  missionControls(w).teleport('player', { x: bus.x + 3, z: bus.z + 3 });
  const past = new Map<number, { x: number; z: number; hidden: boolean }>(),
    leaps: string[] = [],
    outside: string[] = [],
    close = new Set<string>();
  let boarded = 0,
    from = 0,
    up = 0;
  for (let i = 0; i < 100 * 60 && dep.state.phase !== 'done'; i++) {
    step();
    if (!from && dep.boarded.length) from = w.tick;
    if (!boarded && dep.allAboard()) boarded = w.tick - from;
    const onStep = roster
      .map(id => w.entities.get(id)!)
      .filter(e => e.passengerOf !== undefined && !e.hidden && Math.hypot(e.transform.x - entry.x, e.transform.z - entry.z) < 1.2);
    for (const a of onStep)
      for (const b of onStep)
        if (a.id < b.id && Math.hypot(a.transform.x - b.transform.x, a.transform.z - b.transform.z) < 0.3) close.add(`${a.id} ${b.id}`);
    for (const e of [...roster.map(id => w.entities.get(id)!), ...soldiers]) {
      const { x, z } = e.transform,
        p = past.get(e.id);
      if (p && !p.hidden && !e.hidden && i > 5 && Math.hypot(x - p.x, z - p.z) > 0.2)
        leaps.push(`${e.id} ${Math.hypot(x - p.x, z - p.z).toFixed(1)} m, ${dep.state.phase}`);
      if (p && !p.hidden && e.hidden && (z - entry.z < 0.35 || Math.abs(x - entry.x) > 0.4))
        outside.push(`${e.id} gone at ${x.toFixed(1)} ${z.toFixed(1)}`);
      if (e.passengerOf !== undefined && !e.hidden && z > entry.z + 0.2 && Math.abs(x - entry.x) < 0.4) up = Math.max(up, e.transform.y);
      past.set(e.id, { x, z, hidden: !!e.hidden });
    }
  }
  expect(dep.state.phase).toBe('done');
  expect(outside).toEqual([]);
  // Up the steps, not through them.
  expect(up).toBeGreaterThan(1.6);
  expect(leaps).toEqual([]);
  expect([...close]).toEqual([]);
  expect(dep.boarded.length).toBe(roster.length);
  // As long as before: one every quarter of a second, and the last few steps.
  expect(boarded).toBeLessThan(12 * 60);
}, 200_000);

test('a casualty on the steps stays on the street when the coach leaves', async () => {
  const { world: w, mission } = await loadMission('L7', 1);
  world = w;
  mission.loadCheckpoint('corridor');
  const dep = l7DepartureOf(w)!;
  const row = l7EncountersOf(w)!.state.roster.find(r => r.status === 'following')!;
  const body = w.entities.get(row.id)!;
  body.health.current = 0;
  body.passengerOf = dep.state.busId;
  body.civilian!.floorY = 0.75;
  Object.assign(body.transform, entry, { y: 1.45 });
  dep.state.phase = 'departing';
  const sweep = () => (dep as unknown as { clearGuards(x: number): void }).clearGuards(w.entities.get(dep.state.busId)!.transform.x);
  body.hidden = true;
  sweep();
  expect(body.passengerOf).toBe(dep.state.busId);
  body.hidden = false;
  sweep();
  expect(w.entities.get(row.id)).toBe(body);
  expect(body.hidden).toBeFalsy();
  expect(body.passengerOf).toBeUndefined();
  expect(body.civilian!.floorY).toBeUndefined();
  expect(body.transform.z).toBeLessThan(entry.z - 1);
  expect(body.transform.y).toBeCloseTo(w.systems.districts!.groundHeight(body.transform.x, body.transform.z) + 0.7);
  expect(body.health.current).toBe(0);
});
