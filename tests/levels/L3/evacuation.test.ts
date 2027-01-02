import { expect, test } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { l3Of } from '../../../src/levels/L3/access';
import { evacuation, zone } from '../../../src/levels/L3/collapse/finale';
import { l3Dressing } from '../../../src/levels/L3/layout';
import { doorPlane } from '../../../src/sim/vehicles/climbIn';

test('at the evacuation everybody climbs into the bus one after another and is gone only inside', async () => {
  const { world, mission } = await loadMission('L3', 1);
  try {
    const l3 = l3Of(mission)!,
      ring = l3.anchor('l3-zone'),
      group = l3.s.officerIds.map(id => world.entities.get(id)!);
    for (const [i, e] of group.entries()) {
      const t = e.transform;
      [t.x, t.z] = [ring.x - 3 + (i % 4) * 0.9, -2 + Math.floor(i / 4) * 0.9];
      e.hidden = false;
      world.spatial.set(e.id, t.x, t.z);
    }
    l3.s.barrierClosedAt = world.tick;
    const buses = l3Dressing.filter(d => d.assetId === 'veh.evac-bus'),
      gone: number[] = [],
      outside: string[] = [],
      leaps: string[] = [],
      pushed = new Set<number>();
    for (let i = 0; i < 60 * 15; i++) {
      const before = new Map(group.map(e => [e.id, { ...e.transform, hidden: !!e.hidden }]));
      world.update();
      evacuation(l3, world.tick);
      for (const e of group) {
        const { x, y, z } = e.transform,
          p = before.get(e.id)!;
        if (p.hidden) continue;
        // On the steps he belongs to the bus: otherwise its hull and those behind him throw him back (1.4 m in one tick).
        if (l3.s.evacFrom?.[e.id] && e.passengerOf === undefined) pushed.add(e.id);
        // The first ticks clear up how this test has put them there.
        if (i > 5 && Math.hypot(x - p.x, z - p.z) > 0.3) leaps.push(`${e.id} ${Math.hypot(x - p.x, z - p.z).toFixed(1)} m`);
        if (!e.hidden) continue;
        gone.push(i);
        if (y < 1.6 || !buses.some(b => Math.abs(x - b.x) < 4.75 && Math.abs(z - b.z) < 0.9))
          outside.push(`${e.id} at ${x.toFixed(1)} ${y.toFixed(1)} ${z.toFixed(1)}`);
      }
    }
    expect(outside).toEqual([]);
    expect(leaps).toEqual([]);
    expect([...pushed]).toEqual([]);
    expect(gone.length).toBe(group.length);
    expect(new Set(gone).size).toBe(group.length);
  } finally {
    world.dispose();
  }
}, 120_000);

test('nothing stands between the checkpoint and the open door of the bus', async () => {
  const { world } = await loadMission('L3', 1);
  try {
    const bus = l3Dressing.filter(d => d.assetId === 'veh.evac-bus').reduce((a, b) => (a.z > b.z ? a : b)),
      t = { x: bus.x, z: bus.z, yaw: bus.yaw ?? 0 },
      door = doorPlane(bus.assetId, t),
      shut: string[] = [];
    // From where its leaves end three metres out, as wide as two people.
    for (let out = 1.2; out <= 4; out += 0.2)
      for (const aside of [-0.5, 0, 0.5]) {
        const at = { x: door.x + door.nx * out + door.nz * aside, y: 0.75, z: door.z + door.nz * out - door.nx * aside };
        if (!world.solids.clear(at, 0.35, undefined, false)) shut.push(`${at.x.toFixed(1)} ${at.z.toFixed(1)}`);
      }
    expect(shut).toEqual([]);
  } finally {
    world.dispose();
  }
}, 120_000);

test('walking up to the ring after the boom has closed leaves the army call audible', async () => {
  const { world, mission } = await loadMission('L3', 1);
  try {
    const l3 = l3Of(mission)!,
      player = world.entities.get(1)!,
      ring = l3.anchor('l3-zone');
    Object.assign(player.transform, { x: ring.x, z: ring.z });
    l3.s.barrierClosedAt = 1;
    zone(l3, 121, player);
    expect(mission.state.subtitle?.id).toBe('L3.army');
    zone(l3, 181, player);
    expect(mission.state.subtitle?.id).toBe('L3.evac1');
  } finally {
    world.dispose();
  }
}, 120_000);
