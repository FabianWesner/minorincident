import { expect, test } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { l3Of } from '../../../src/levels/L3/access';
import { evacuation } from '../../../src/levels/L3/collapse/finale';
import { l3Dressing } from '../../../src/levels/L3/layout';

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
      leaps: string[] = [];
    for (let i = 0; i < 60 * 15; i++) {
      const before = new Map(group.map(e => [e.id, { ...e.transform, hidden: !!e.hidden }]));
      world.update();
      evacuation(l3, world.tick);
      for (const e of group) {
        const { x, y, z } = e.transform,
          p = before.get(e.id)!;
        if (p.hidden) continue;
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
    expect(gone.length).toBe(group.length);
    expect(new Set(gone).size).toBe(group.length);
  } finally {
    world.dispose();
  }
}, 120_000);
