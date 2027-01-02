import { expect, test } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { l4Of } from '../../../src/levels/L4/access';
import { runLevel } from '../../../tools/sim-runner/levels';
import { inSight, watchArrivals } from '../../helpers/arrivals';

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

test.each([2, 9])(
  'in the whole battle nobody comes into being or is gone before her eyes, and it stays as full (seed %i)',
  async seed => {
    const arrivals = watchArrivals(),
      near = { ticks: 0, sum: 0 };
    let firstHit = 0,
      sheltered = 0;
    const { outcome } = await runLevel('L4', 'complete', seed, 900, 'auto', undefined, undefined, 0, {
      onTick: w => {
        if (!near.ticks++) w.events.on('combat.hit', hit => {
          if ('targetId' in hit && hit.targetId === 1) firstHit ||= w.tick / 60;
        });
        arrivals.look(w);
        const her = w.entities.get(1)!.transform;
        for (const e of w.systems.infected!.active)
          if (e.health.current > 0 && Math.hypot(e.transform.x - her.x, e.transform.z - her.z) < 25) near.sum++;
        sheltered = Math.max(sheltered, [...w.entities.iterate()].filter(e => e.civilian?.schedule?.[1]?.anchor === 'refuge/inside' && e.hidden).length);
      },
    });
    console.log('[l4-unseen]', { seed, within25m: near.sum / near.ticks, firstHit, sheltered });
    expect(outcome).toBe('complete');
    expect(inSight(arrivals.come)).toEqual([]);
    expect(inSight(arrivals.gone)).toEqual([]);
    expect(arrivals.come.filter(a => a.infected).length, 'infected who came').toBeGreaterThanOrEqual(190);
    expect(near.sum / near.ticks, 'within 25 m of her, on average').toBeGreaterThan(9);
    expect(firstHit, 's').toBeLessThan(60);
    expect(sheltered, 'people who got in somewhere').toBeGreaterThanOrEqual(8);
  },
  400_000,
);
