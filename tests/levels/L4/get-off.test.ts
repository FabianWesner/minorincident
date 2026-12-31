import { expect, test } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { l4Of } from '../../../src/levels/L4/access';
import { finishRide } from '../../../src/levels/L4/war/convoy';

test('the people of the convoy get off through the doors of their coaches one after another', async () => {
  const { world, mission } = await loadMission('L4', 1);
  try {
    const war = l4Of(mission)!,
      group = war.s.evacueeIds.map(id => world.entities.get(id)!);
    for (let i = 0; i < 30; i++) world.update();
    finishRide(war);
    const coaches = war.s.convoyIds.map(id => world.entities.get(id)!).filter(e => e.archetype === 'veh.evac-bus'),
      past = new Map<number, { x: number; z: number }>(),
      first: number[] = [],
      leaps: string[] = [],
      outside: string[] = [];
    for (let i = 0; i < 60 * 12; i++) {
      world.update();
      for (const e of group) {
        if (e.hidden) continue;
        const { x, z } = e.transform,
          p = past.get(e.id);
        if (p && Math.hypot(x - p.x, z - p.z) > 0.35) leaps.push(`${e.id} ${Math.hypot(x - p.x, z - p.z).toFixed(1)} m`);
        if (!p) {
          first.push(i);
          // Shown for the first time inside, behind the door in the side of the coach.
          const inside = coaches.some(({ transform: t }) => {
            const dx = x - t.x,
              dz = z - t.z,
              along = Math.cos(t.yaw) * dx - Math.sin(t.yaw) * dz,
              across = Math.sin(t.yaw) * dx + Math.cos(t.yaw) * dz;
            return Math.abs(along - 3.61) < 0.3 && Math.abs(across) < 1.2;
          });
          if (!inside || e.transform.y < 1.5) outside.push(`${e.id} at ${x.toFixed(1)} ${e.transform.y.toFixed(1)} ${z.toFixed(1)}`);
        }
        past.set(e.id, { x, z });
      }
    }
    expect(outside).toEqual([]);
    expect(leaps).toEqual([]);
    expect(past.size).toBe(group.length);
    expect(new Set(first).size).toBeGreaterThan(group.length / coaches.length - 2);
    expect(group.filter(e => e.passengerOf !== undefined || e.civilian!.walkOut)).toEqual([]);
  } finally {
    world.dispose();
  }
}, 120_000);

test('she is set down beside the front door of her bus, first of all, and nobody comes down on her', async () => {
  const { world, mission } = await loadMission('L4', 1);
  try {
    const war = l4Of(mission)!,
      player = world.entities.get(1)!,
      group = war.s.evacueeIds.map(id => world.entities.get(id)!);
    for (let i = 0; i < 30; i++) world.update();
    finishRide(war);
    while (player.hidden) world.update();
    const bus = world.entities.get(group.find(e => e.doorLane)!.passengerOf!)!,
      mine = [...new Set(group.map(e => e.passengerOf!))].map(id => world.entities.get(id)!).sort((a, b) => far(a) - far(b))[0] ?? bus;
    function far(e: { transform: { x: number; z: number } }) { return Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z); }
    const t = mine.transform,
      door = { x: t.x + Math.cos(t.yaw) * 3.61 - Math.sin(t.yaw) * 1.65, z: t.z - Math.sin(t.yaw) * 3.61 - Math.cos(t.yaw) * 1.65 };
    expect(Math.hypot(player.transform.x - door.x, player.transform.z - door.z)).toBeLessThan(3.5);
    let near = Infinity;
    for (let i = 0; i < 60 * 8; i++) {
      world.update();
      if (i < 60) expect(group.filter(e => e.passengerOf === mine.id && e.transform.y < 1.5 && !e.hidden)).toEqual([]);
      for (const e of group) if (!e.hidden) near = Math.min(near, far(e));
    }
    expect(near).toBeGreaterThan(0.3);
  } finally {
    world.dispose();
  }
}, 120_000);

test('whoever gets off where somebody stands walks round him instead of being thrown aside', async () => {
  const { world, mission } = await loadMission('L4', 1);
  try {
    const war = l4Of(mission)!,
      group = war.s.evacueeIds.map(id => world.entities.get(id)!);
    for (let i = 0; i < 30; i++) world.update();
    finishRide(war);
    // Somebody stands in front of each coach's door, where they would step down, and stays.
    for (const door of [...new Map(group.filter(e => e.doorLane).map(e => [e.passengerOf, e.doorLane!])).values()])
      for (const side of [-0.45, 0, 0.45]) {
        const at = { x: door.x + door.ox * 1.35 - door.oz * side, z: door.z + door.oz * 1.35 + door.ox * side };
        const id = war.outbreak().spawnPedestrian(at, { schedule: [{ anchor: 'test', target: at, ticks: 9999, activity: 'look' }] });
        world.entities.get(id)!.civilian!.ambient = false;
      }
    const past = new Map<number, { x: number; z: number }>(),
      leaps: string[] = [];
    for (let i = 0; i < 60 * 14; i++) {
      world.update();
      for (const e of group) {
        if (e.hidden) continue;
        const { x, z } = e.transform,
          p = past.get(e.id);
        if (p && Math.hypot(x - p.x, z - p.z) > 0.35) leaps.push(`${e.id} ${Math.hypot(x - p.x, z - p.z).toFixed(1)} m at ${i}`);
        past.set(e.id, { x, z });
      }
    }
    expect(leaps).toEqual([]);
    expect(group.filter(e => e.passengerOf !== undefined || e.civilian!.walkOut)).toEqual([]);
  } finally {
    world.dispose();
  }
}, 120_000);
