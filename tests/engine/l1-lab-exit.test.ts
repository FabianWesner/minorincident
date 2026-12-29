import { expect, test } from 'vitest';
import { runLevel } from '../../tools/sim-runner/levels';

test('L1 lab accident: the turned technician leaves the annex first and nobody stays stuck in the doorway', async () => {
  const out = new Map<number, number>();
  let technician = 0,
    staff: number[] = [];
  await runLevel('L1', 'complete', 1, 78, undefined, undefined, undefined, 0, {
    quality: 'high',
    onTick(world) {
      const l1 = world.systems.missions?.state.l1,
        door = l1?.labExit;
      if (!l1 || !door || !l1.exitIds?.length) return;
      technician = l1.techId;
      staff = l1.exitIds;
      for (const id of staff) {
        const p = world.entities.get(id)?.transform;
        if (p && !out.has(id) && (p.x - door.x) * door.nx + (p.z - door.z) * door.nz >= 1) out.set(id, world.tick);
      }
    },
  });
  expect(staff).toHaveLength(5);
  expect([...out.keys()][0], 'the technician crosses the front door first').toBe(technician);
  expect([...out.keys()].sort(), 'all five get out').toEqual([...staff].sort());
}, 60_000);
