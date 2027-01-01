import { expect, test } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { l4Of } from '../../../src/levels/L4/access';

test('an exposed street mouth still supplies an unseen runner and Alpha', async () => {
  const { world, mission } = await loadMission('L4', 1);
  try {
    mission.loadCheckpoint('turn');
    const war = l4Of(mission)!,
      ai = world.systems.infected!,
      player = world.entities.get(1)!;
    for (const kind of ['infected.runner', 'infected.alpha']) {
      const at = war.arrival({ x: -39, z: 1 }, kind);
      expect(at).toBeDefined();
      expect(ai.director.unseen(kind, at!)).toBe(true);
      expect(Math.hypot(at!.x - player.transform.x, at!.z - player.transform.z)).toBeLessThan(80);
    }
  } finally {
    world.dispose();
  }
}, 180_000);

test('the turn admits the alarm behind cover and the church runner walks through the door', async () => {
  const { world, mission } = await loadMission('L4', 1);
  try {
    mission.loadCheckpoint('turn');
    const war = l4Of(mission)!;
    world.update();
    expect(war.s.emergedIds).toHaveLength(32);
    for (const id of war.s.emergedIds) {
      const body = world.entities.get(id)!;
      expect(war.infected.director.hiddenFromHer(body.transform)).toBe(true);
    }
    const door = war.s.churchDoor!;
    const line = door.ids.map(id => world.entities.get(id)!);
    expect(line.length).toBeGreaterThan(1);
    let previous = door.x;
    for (const body of line) {
      expect(body.emerging).toBe(true);
      expect(previous - body.transform.x).toBeGreaterThan(1);
      expect(body.transform.z).toBeCloseTo(door.z);
      previous = body.transform.x;
    }
    const runner = line[0];
    expect(runner.emerging).toBe(true);
    expect(runner.transform.x).toBeLessThan(door.x);
    for (let i = 0; i < 120 && runner.emerging; i++) world.update();
    expect(runner.emerging).toBeFalsy();
    expect(runner.transform.x).toBeGreaterThan(door.x);
  } finally {
    world.dispose();
  }
}, 180_000);

test('after the courier leaves the quartermaster, street reinforcements flank from cover across the plaza', async () => {
  const { world, mission } = await loadMission('L4', 1);
  try {
    mission.loadCheckpoint('turn');
    const war = l4Of(mission)!,
      player = world.entities.get(1)!;
    world.update();
    Object.assign(player.transform, { x: -20, z: 0 });
    player.survivor!.velocity.x = 2;
    const id = war.emerge({ x: -76, z: 55 }, true, 0);
    expect(id).toBeGreaterThan(0);
    const first = world.entities.get(id)!;
    expect(first.transform.x).toBeGreaterThan(0);
    expect(war.infected.director.hiddenFromHer(first.transform)).toBe(true);
  } finally {
    world.dispose();
  }
}, 180_000);
